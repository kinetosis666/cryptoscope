import { getExchange } from "./market/registry";
import type { ExchangeAdapter, ExchangeId, LiveConnection, MarketPair, Ticker24h } from "./market/types";
import { SCREENER_REFRESH_MS } from "./screener";
import {
  applyScreenerTickers,
  isUsableScreenerTicker,
  mergeScreenerQuote,
  emptyScreenerQuoteState,
  screenerPairKey,
  screenerQuoteStateOnError,
  screenerQuoteStateOnSuccess,
  type ScreenerQuoteState,
} from "./screener-quotes";

export const SCREENER_RECONNECT_MS = 2000;
export const SCREENER_LIVE_FLUSH_MS = 250;

export type ScreenerQuoteSession = {
  dispose: () => void;
};

type TimerHandle = ReturnType<typeof setTimeout>;

export function createScreenerQuoteSession(options: {
  exchangeId: ExchangeId;
  pairs: MarketPair[];
  onState: (state: ScreenerQuoteState) => void;
  exchange?: ExchangeAdapter;
  refreshMs?: number;
  reconnectMs?: number;
  flushMs?: number;
}): ScreenerQuoteSession {
  const exchange = options.exchange ?? getExchange(options.exchangeId);
  const pairKey = screenerPairKey(options.exchangeId, options.pairs);
  const refreshMs = options.refreshMs ?? SCREENER_REFRESH_MS;
  const reconnectMs = options.reconnectMs ?? SCREENER_RECONNECT_MS;
  const flushMs = options.flushMs ?? SCREENER_LIVE_FLUSH_MS;
  const pairsByNative = new Map(options.pairs.map((pair) => [pair.nativeSymbol, pair]));

  let disposed = false;
  let live = false;
  let quotes: Record<string, Ticker24h> = {};
  const pendingTickers = new Map<string, Ticker24h>();
  let connection: LiveConnection | null = null;
  let reconnectTimer: TimerHandle | null = null;
  let refreshTimer: TimerHandle | null = null;
  let flushTimer: TimerHandle | null = null;
  const abort = new AbortController();

  const emit = (state: ScreenerQuoteState) => {
    if (!disposed) {
      options.onState(state);
    }
  };

  const clearTimer = (timer: TimerHandle | null) => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    return null;
  };

  const stopRefresh = () => {
    refreshTimer = clearTimer(refreshTimer);
  };

  const stopReconnect = () => {
    reconnectTimer = clearTimer(reconnectTimer);
  };

  const stopFlush = () => {
    flushTimer = clearTimer(flushTimer);
  };

  const closeConnection = () => {
    const current = connection;
    connection = null;
    current?.close();
  };

  const applyPendingTickers = () => {
    if (pendingTickers.size === 0) {
      return;
    }
    quotes = applyScreenerTickers(quotes, pendingTickers);
    pendingTickers.clear();
  };

  const flushQuotes = () => {
    flushTimer = null;
    applyPendingTickers();
    emit(screenerQuoteStateOnSuccess(pairKey, quotes));
  };

  const scheduleFlush = () => {
    if (disposed) {
      return;
    }
    if (flushMs <= 0) {
      flushQuotes();
      return;
    }
    if (flushTimer !== null) {
      return;
    }
    flushTimer = setTimeout(flushQuotes, flushMs);
  };

  const loadRest = async () => {
    try {
      const tickers = await exchange.fetchMarketTickers(options.pairs, abort.signal);
      if (disposed) {
        return;
      }
      const next: Record<string, Ticker24h> = { ...quotes };
      for (const pair of options.pairs) {
        const ticker = tickers[pair.nativeSymbol];
        if (!ticker) {
          continue;
        }
        const current = quotes[pair.id];
        next[pair.id] = live && current ? mergeScreenerQuote(ticker, current) : ticker;
      }
      quotes = next;
      applyPendingTickers();
      emit(screenerQuoteStateOnSuccess(pairKey, quotes));
    } catch (caught) {
      if (disposed || abort.signal.aborted) {
        return;
      }
      const message = caught instanceof Error ? caught.message : "Unable to load screener markets.";
      emit(
        screenerQuoteStateOnError(
          {
            pairKey,
            quotes,
            loading: Object.keys(quotes).length === 0,
            error: null,
          },
          pairKey,
          message,
        ),
      );
    }
  };

  const startRefresh = () => {
    if (disposed || live || refreshTimer !== null) {
      return;
    }
    refreshTimer = setTimeout(() => {
      refreshTimer = null;
      void loadRest().finally(() => {
        if (!disposed && !live) {
          startRefresh();
        }
      });
    }, refreshMs);
  };

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer !== null) {
      return;
    }
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectLive();
    }, reconnectMs);
  };

  const connectLive = () => {
    if (disposed) {
      return;
    }
    closeConnection();
    live = false;
    pendingTickers.clear();
    connection = exchange.connectTickers(options.pairs, {
      onTicker: (nativeSymbol, ticker) => {
        if (disposed) {
          return;
        }
        const pair = pairsByNative.get(nativeSymbol);
        if (!pair || !isUsableScreenerTicker(ticker)) {
          return;
        }
        pendingTickers.set(
          pair.id,
          mergeScreenerQuote(pendingTickers.get(pair.id) ?? quotes[pair.id], ticker),
        );
        scheduleFlush();
      },
      onOpen: () => {
        if (disposed) {
          return;
        }
        live = true;
        stopRefresh();
      },
      onClose: () => {
        if (disposed) {
          return;
        }
        live = false;
        connection = null;
        startRefresh();
        scheduleReconnect();
      },
      onError: () => {
        if (disposed) {
          return;
        }
        live = false;
        startRefresh();
      },
    });
  };

  emit(emptyScreenerQuoteState(pairKey, options.pairs.length > 0));
  if (options.pairs.length > 0) {
    void loadRest();
    connectLive();
    startRefresh();
  }

  return {
    dispose() {
      disposed = true;
      live = false;
      pendingTickers.clear();
      abort.abort();
      stopRefresh();
      stopReconnect();
      stopFlush();
      closeConnection();
    },
  };
}
