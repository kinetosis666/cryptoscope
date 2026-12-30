import { applyCandleUpdate, applyTradeToCandles, changeFromOpen, sortCandles } from "./candles";
import { formatMarketDataError } from "./errors";
import {
  HISTORY_PAGE_GAP_MS,
  MAX_HISTORY_PAGES,
  historyPageSize,
  chartHistoryKey,
  composeHistoryNote,
  inspectCandleSeries,
  mergeCandleHistory,
  mergeHistoryTarget,
  needsOlderHistory,
  olderBarsBefore,
} from "./history";
import type { ExchangeAdapter, ExchangeId, LiveConnection, MarketPair } from "./types";
import { normalizeTimeframe, type OhlcvBar, type Timeframe } from "../market-data";

export type ConnectionStatus = "Connecting" | "Live" | "Disconnected";

export type LiveMarketSnapshot = {
  bars: OhlcvBar[];
  price: number | null;
  change: number | null;
  loading: boolean;
  error: string | null;
  status: ConnectionStatus;
  historyKey: string;
  historyRevision: number;
  historyLoading: boolean;
  historyError: string | null;
  historyExhausted: boolean;
  historyNote: string | null;
};

export type MarketDataSession = {
  setTarget: (exchangeId: ExchangeId, pair: MarketPair | null, timeframe: Timeframe) => void;
  loadOlderHistory: () => Promise<void>;
  ensureHistoryFrom: (fromTime: number) => Promise<void>;
  getSnapshot: () => LiveMarketSnapshot;
  dispose: () => void;
};

const INITIAL_SNAPSHOT: LiveMarketSnapshot = {
  bars: [],
  price: null,
  change: null,
  loading: true,
  error: null,
  status: "Connecting",
  historyKey: "idle",
  historyRevision: 0,
  historyLoading: false,
  historyError: null,
  historyExhausted: false,
  historyNote: null,
};

function backoffMs(attempt: number): number {
  const base = Math.min(30_000, 1000 * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 250);
  return base + jitter;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function sanitizeBars(bars: OhlcvBar[], timeframe: Timeframe): OhlcvBar[] {
  const cleaned = sortCandles(bars);
  const issues = inspectCandleSeries(cleaned, timeframe);
  if (!issues.sorted || issues.duplicateTimes > 0) {
    return sortCandles(cleaned);
  }
  return cleaned;
}

function historyNoteFor(
  exchangeId: ExchangeId,
  pairId: string,
  timeframe: Timeframe,
  bars: OhlcvBar[],
  exhausted: boolean,
): string | null {
  return composeHistoryNote({
    exchangeId,
    pairId,
    timeframe,
    exhausted,
    gapCount: inspectCandleSeries(bars, timeframe).gapCount,
    barCount: bars.length,
  });
}

export function createMarketDataSession(options: {
  getExchange: (exchangeId: ExchangeId) => ExchangeAdapter;
  onChange?: (snapshot: LiveMarketSnapshot) => void;
}): MarketDataSession {
  let snapshot: LiveMarketSnapshot = { ...INITIAL_SNAPSHOT };
  let sessionId = 0;
  let bars: OhlcvBar[] = [];
  let loadingOlder = false;
  let loadingOldestTime: number | null = null;
  let exhausted = false;
  let historyAbort: AbortController | null = null;
  let ensureInFlight: Promise<void> | null = null;
  let ensureTarget: number | null = null;
  let pair: MarketPair | null = null;
  let timeframe: Timeframe = "1h";
  let exchangeId: ExchangeId = "binance";
  let disposed = false;

  let cancelled = false;
  let live: LiveConnection | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let abort: AbortController | null = null;
  let attempt = 0;
  let historyReady = false;
  let pendingCandles: OhlcvBar[] = [];
  let openPrice: number | null = null;
  let socketOpen = false;

  const emit = (next: LiveMarketSnapshot) => {
    snapshot = next;
    options.onChange?.(snapshot);
  };

  const publishBars = (nextBars: OhlcvBar[], patch: Partial<LiveMarketSnapshot> = {}) => {
    bars = nextBars;
    emit({
      ...snapshot,
      ...patch,
      bars: nextBars,
    });
  };

  const loadOlderHistory = async () => {
    if (!pair || loadingOlder || exhausted || snapshot.historyError) {
      return;
    }

    const exchange = options.getExchange(exchangeId);
    if (!exchange.fetchOlderCandles) {
      exhausted = true;
      emit({
        ...snapshot,
        historyExhausted: true,
        historyNote: historyNoteFor(exchangeId, pair.id, timeframe, bars, true),
        historyLoading: false,
      });
      return;
    }

    const oldest = bars[0];
    if (!oldest || loadingOldestTime === oldest.time) {
      return;
    }

    const session = sessionId;
    const requestAbort = historyAbort ?? new AbortController();
    historyAbort = requestAbort;
    loadingOlder = true;
    loadingOldestTime = oldest.time;
    emit({
      ...snapshot,
      historyLoading: true,
      historyError: null,
    });

    try {
      const page = await exchange.fetchOlderCandles(pair, timeframe, oldest.time, requestAbort.signal);
      if (sessionId !== session || requestAbort.signal.aborted) {
        return;
      }

      const older = olderBarsBefore(sanitizeBars(page.bars, timeframe), oldest.time);
      if (older.length === 0) {
        exhausted = true;
        emit({
          ...snapshot,
          historyLoading: false,
          historyExhausted: true,
          historyNote: historyNoteFor(exchangeId, pair.id, timeframe, bars, true),
        });
        return;
      }

      const merged = sanitizeBars(mergeCandleHistory(bars, older), timeframe);
      const nextExhausted = page.exhausted || merged[0]?.time === bars[0]?.time;
      exhausted = nextExhausted;
      publishBars(merged, {
        historyLoading: false,
        historyExhausted: nextExhausted,
        historyRevision: Date.now(),
        historyNote: historyNoteFor(exchangeId, pair.id, timeframe, merged, nextExhausted),
        historyError: null,
      });
    } catch (error) {
      if (sessionId !== session || requestAbort.signal.aborted) {
        return;
      }
      emit({
        ...snapshot,
        historyLoading: false,
        historyError: formatMarketDataError(error, "Unable to load older candles."),
      });
    } finally {
      if (sessionId === session) {
        loadingOlder = false;
        loadingOldestTime = null;
      }
    }
  };

  const ensureHistoryFrom = async (fromTime: number) => {
    ensureTarget = mergeHistoryTarget(ensureTarget, fromTime);

    if (ensureInFlight) {
      return ensureInFlight;
    }

    if (snapshot.historyError || !needsOlderHistory(bars[0]?.time, ensureTarget, exhausted)) {
      ensureTarget = null;
      return;
    }

    const session = sessionId;
    const run = (async () => {
      let servedTarget = ensureTarget;
      try {
        while (sessionId === session) {
          servedTarget = ensureTarget;
          const target = ensureTarget;
          if (target === null || !needsOlderHistory(bars[0]?.time, target, exhausted)) {
            return;
          }

          let progressed = false;
          for (let page = 0; page < MAX_HISTORY_PAGES; page += 1) {
            while (loadingOlder) {
              try {
                await wait(50, historyAbort?.signal);
              } catch {
                return;
              }
            }
            if (sessionId !== session) {
              return;
            }

            const currentTarget = ensureTarget;
            const oldest = bars[0];
            if (
              currentTarget === null ||
              !oldest ||
              !needsOlderHistory(oldest.time, currentTarget, exhausted)
            ) {
              break;
            }

            const previousOldest = oldest.time;
            await loadOlderHistory();
            const nextOldest = bars[0];
            if (!nextOldest || nextOldest.time >= previousOldest) {
              return;
            }
            progressed = true;
            if (
              page < MAX_HISTORY_PAGES - 1 &&
              needsOlderHistory(nextOldest.time, currentTarget, exhausted)
            ) {
              try {
                await wait(HISTORY_PAGE_GAP_MS, historyAbort?.signal);
              } catch {
                return;
              }
            }
          }

          const remainingTarget = ensureTarget;
          if (
            !progressed ||
            remainingTarget === null ||
            !needsOlderHistory(bars[0]?.time, remainingTarget, exhausted)
          ) {
            return;
          }
        }
      } finally {
        if (sessionId === session) {
          const remainingTarget = ensureTarget;
          ensureInFlight = null;
          ensureTarget = null;
          if (
            remainingTarget !== null &&
            servedTarget !== null &&
            remainingTarget < servedTarget &&
            needsOlderHistory(bars[0]?.time, remainingTarget, exhausted)
          ) {
            void ensureHistoryFrom(remainingTarget);
          }
        }
      }
    })();

    ensureInFlight = run;
    return run;
  };

  const stopSession = () => {
    cancelled = true;
    abort?.abort();
    historyAbort?.abort();
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    live?.close();
    live = null;
    socketOpen = false;
  };

  const startTarget = () => {
    stopSession();
    sessionId += 1;
    const session = sessionId;
    cancelled = false;
    live = null;
    reconnectTimer = null;
    abort = null;
    attempt = 0;
    historyReady = false;
    pendingCandles = [];
    openPrice = null;
    socketOpen = false;

    historyAbort = new AbortController();
    loadingOlder = false;
    loadingOldestTime = null;
    exhausted = false;
    ensureInFlight = null;
    ensureTarget = null;
    bars = [];

    const isCurrent = () => !cancelled && sessionId === session && !disposed;

    const publishCandle = (candle: OhlcvBar) => {
      const nextBars = applyCandleUpdate(snapshot.bars, candle);
      bars = nextBars;
      const price = candle.close;
      const change = openPrice === null ? snapshot.change : changeFromOpen(price, openPrice);
      emit({
        ...snapshot,
        bars: nextBars,
        price,
        change,
        loading: false,
        error: null,
      });
    };

    const publishTrade = (trade: { time: number; price: number; size: number }) => {
      const nextBars = applyTradeToCandles(snapshot.bars, trade, timeframe);
      bars = nextBars;
      const last = nextBars[nextBars.length - 1];
      const price = last?.close ?? trade.price;
      const change = openPrice === null ? snapshot.change : changeFromOpen(price, openPrice);
      emit({
        ...snapshot,
        bars: nextBars,
        price,
        change,
        loading: false,
        error: null,
      });
    };

    const scheduleReconnect = () => {
      if (!isCurrent() || reconnectTimer !== null) {
        return;
      }
      emit({
        ...snapshot,
        status: snapshot.bars.length > 0 ? "Disconnected" : "Connecting",
      });
      const delay = backoffMs(attempt);
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        void startSession(true);
      }, delay);
    };

    const connectLive = () => {
      if (!isCurrent() || !pair) {
        return;
      }
      if (live) {
        return;
      }

      const exchange = options.getExchange(exchangeId);
      live = exchange.connectLive(pair, timeframe, {
        onOpen: () => {
          if (!isCurrent()) {
            return;
          }
          socketOpen = true;
          attempt = 0;
          emit({
            ...snapshot,
            status: "Live",
            error: snapshot.bars.length > 0 ? null : snapshot.error,
          });
        },
        onCandle: (candle) => {
          if (!isCurrent()) {
            return;
          }
          if (!historyReady) {
            pendingCandles.push(candle);
            return;
          }
          publishCandle(candle);
        },
        onTrade: (trade) => {
          if (!isCurrent() || !historyReady) {
            return;
          }
          publishTrade(trade);
        },
        onError: () => {
          if (!isCurrent()) {
            return;
          }
          emit({
            ...snapshot,
            status: snapshot.bars.length > 0 ? "Disconnected" : "Connecting",
          });
        },
        onClose: () => {
          if (!isCurrent()) {
            return;
          }
          socketOpen = false;
          live = null;
          scheduleReconnect();
        },
      });
    };

    const startSession = async (isReconnect: boolean) => {
      if (!isCurrent() || !pair) {
        return;
      }

      abort?.abort();
      abort = new AbortController();
      if (isReconnect) {
        live?.close();
        live = null;
        socketOpen = false;
      }
      historyReady = false;
      pendingCandles = [];

      emit({
        ...snapshot,
        bars: isReconnect ? snapshot.bars : [],
        price: isReconnect ? snapshot.price : null,
        change: isReconnect ? snapshot.change : null,
        loading: isReconnect ? snapshot.bars.length === 0 : true,
        error: null,
        status: "Connecting",
        historyKey: isReconnect
          ? snapshot.historyKey
          : chartHistoryKey(exchangeId, pair.id, timeframe, true),
        historyLoading: false,
        historyError: null,
        historyExhausted: isReconnect ? snapshot.historyExhausted : false,
        historyNote: isReconnect
          ? snapshot.historyNote
          : historyNoteFor(exchangeId, pair.id, timeframe, [], false),
      });

      try {
        const exchange = options.getExchange(exchangeId);
        const [nextPage, ticker] = await Promise.all([
          exchange.fetchCandles(pair, timeframe, abort.signal),
          exchange.fetchTicker(pair, abort.signal).catch(() => null),
        ]);

        if (!isCurrent()) {
          return;
        }

        openPrice = ticker?.openPrice ?? null;
        let nextBars = sanitizeBars(nextPage, timeframe);
        if (isReconnect) {
          nextBars = sanitizeBars(mergeCandleHistory(bars, nextBars), timeframe);
        }
        for (const candle of pendingCandles) {
          nextBars = applyCandleUpdate(nextBars, candle);
        }
        pendingCandles = [];
        historyReady = true;
        bars = nextBars;

        const canLoadOlder = Boolean(exchange.fetchOlderCandles);
        const nextExhausted = !canLoadOlder
          ? true
          : isReconnect
            ? exhausted
            : exchangeId === "coinbase"
              ? nextBars.length === 0
              : nextBars.length < historyPageSize(exchangeId);
        exhausted = nextExhausted;

        const last = nextBars[nextBars.length - 1];
        const price = last?.close ?? ticker?.lastPrice ?? null;
        const change =
          price !== null && openPrice !== null
            ? changeFromOpen(price, openPrice)
            : (ticker?.changePercent ?? null);

        emit({
          bars: nextBars,
          price,
          change,
          loading: false,
          error: nextBars.length === 0 ? `${exchange.name} returned no ${pair.id} candles.` : null,
          status: socketOpen ? "Live" : "Connecting",
          historyKey: chartHistoryKey(exchangeId, pair.nativeSymbol, timeframe),
          historyRevision: isReconnect ? Date.now() : 0,
          historyLoading: false,
          historyError: null,
          historyExhausted: nextExhausted,
          historyNote: historyNoteFor(exchangeId, pair.id, timeframe, nextBars, nextExhausted),
        });

        if (!live) {
          connectLive();
        }
      } catch (error) {
        if (!isCurrent() || abort.signal.aborted) {
          return;
        }
        emit({
          ...snapshot,
          loading: false,
          error: formatMarketDataError(error, `Unable to load ${exchangeId} market data.`),
          status: "Disconnected",
        });
        scheduleReconnect();
      }
    };

    if (!pair) {
      emit({
        ...INITIAL_SNAPSHOT,
        loading: true,
        historyKey: `${exchangeId}:pending:${timeframe}`,
      });
      return;
    }

    void startSession(false);
    connectLive();
  };

  return {
    setTarget(nextExchangeId, nextPair, nextTimeframe) {
      if (disposed) {
        return;
      }
      exchangeId = nextExchangeId;
      pair = nextPair;
      timeframe = normalizeTimeframe(nextTimeframe) ?? nextTimeframe;
      startTarget();
    },
    loadOlderHistory,
    ensureHistoryFrom,
    getSnapshot() {
      return snapshot;
    },
    dispose() {
      disposed = true;
      stopSession();
    },
  };
}
