import { getExchange } from "./market/registry";
import {
  watchlistKey,
  type ExchangeAdapter,
  type LiveConnection,
  type MarketPair,
  type Ticker24h,
  type WatchlistExchangeId,
  type WatchlistItem,
} from "./market/types";
import type { WatchlistQuote } from "./watchlist";
import {
  pruneWatchlistQuotes,
  publishWatchlistQuotes,
  setWatchlistLiveError,
  setWatchlistLiveStatus,
} from "./watchlist-live-store";

export const WATCHLIST_RECONNECT_MS = 2000;
export const WATCHLIST_LIVE_FLUSH_MS = 250;

export type WatchlistLiveSession = {
  dispose: () => void;
};

type TimerHandle = ReturnType<typeof setTimeout>;

type ExchangeSession = {
  connection: LiveConnection | null;
  reconnectTimer: TimerHandle | null;
  generation: number;
};

function toMarketPair(item: WatchlistItem): MarketPair {
  return {
    id: item.pairId,
    base: item.base,
    quote: item.quote,
    nativeSymbol: item.nativeSymbol,
    streamSymbol: item.streamSymbol,
  };
}

function toWatchlistQuote(ticker: Ticker24h): WatchlistQuote {
  return {
    lastPrice: ticker.lastPrice,
    changePercent: ticker.changePercent,
    volume: ticker.volume,
    quoteVolume: ticker.quoteVolume,
    updatedAt: Date.now(),
  };
}

function isUsableWatchlistTicker(ticker: Ticker24h): boolean {
  return Number.isFinite(ticker.lastPrice);
}

export function createWatchlistLiveSession(options: {
  items: WatchlistItem[];
  getExchange?: (exchangeId: WatchlistExchangeId) => ExchangeAdapter;
  reconnectMs?: number;
  flushMs?: number;
}): WatchlistLiveSession {
  const resolveExchange = options.getExchange ?? getExchange;
  const reconnectMs = options.reconnectMs ?? WATCHLIST_RECONNECT_MS;
  const flushMs = options.flushMs ?? WATCHLIST_LIVE_FLUSH_MS;
  const grouped: Record<WatchlistExchangeId, WatchlistItem[]> = { binance: [], kraken: [] };
  for (const item of options.items) {
    grouped[item.exchangeId].push(item);
  }
  const allowedKeys = new Set(options.items.map((item) => watchlistKey(item.exchangeId, item.pairId)));

  let disposed = false;
  const abort = new AbortController();
  const pendingQuotes = new Map<string, WatchlistQuote>();
  let flushTimer: TimerHandle | null = null;
  const exchanges: Record<WatchlistExchangeId, ExchangeSession> = {
    binance: { connection: null, reconnectTimer: null, generation: 0 },
    kraken: { connection: null, reconnectTimer: null, generation: 0 },
  };

  pruneWatchlistQuotes(allowedKeys);

  const clearTimer = (timer: TimerHandle | null) => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    return null;
  };

  const stopFlush = () => {
    flushTimer = clearTimer(flushTimer);
  };

  const flushQuotes = () => {
    flushTimer = null;
    if (disposed || pendingQuotes.size === 0) {
      pendingQuotes.clear();
      return;
    }
    publishWatchlistQuotes(pendingQuotes);
    pendingQuotes.clear();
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

  const queueQuote = (item: WatchlistItem, ticker: Ticker24h) => {
    if (disposed || !isUsableWatchlistTicker(ticker)) {
      return;
    }
    pendingQuotes.set(watchlistKey(item.exchangeId, item.pairId), toWatchlistQuote(ticker));
    scheduleFlush();
  };

  const closeExchange = (exchangeId: WatchlistExchangeId) => {
    const state = exchanges[exchangeId];
    state.generation += 1;
    state.reconnectTimer = clearTimer(state.reconnectTimer);
    const current = state.connection;
    state.connection = null;
    current?.close();
  };

  const scheduleReconnect = (exchangeId: WatchlistExchangeId) => {
    const state = exchanges[exchangeId];
    if (disposed || state.reconnectTimer !== null) {
      return;
    }
    state.reconnectTimer = setTimeout(() => {
      state.reconnectTimer = null;
      connectExchange(exchangeId);
    }, reconnectMs);
  };

  const handleDisconnect = (exchangeId: WatchlistExchangeId, generation: number) => {
    const state = exchanges[exchangeId];
    if (disposed || generation !== state.generation) {
      return;
    }
    setWatchlistLiveStatus(exchangeId, "Disconnected");
    closeExchange(exchangeId);
    scheduleReconnect(exchangeId);
  };

  const connectExchange = (exchangeId: WatchlistExchangeId) => {
    if (disposed) {
      return;
    }
    const exchangeItems = grouped[exchangeId];
    if (exchangeItems.length === 0) {
      setWatchlistLiveStatus(exchangeId, "Disconnected");
      return;
    }

    closeExchange(exchangeId);
    const generation = exchanges[exchangeId].generation;
    const exchange = resolveExchange(exchangeId);
    const byNative = new Map(exchangeItems.map((item) => [item.nativeSymbol, item]));
    exchanges[exchangeId].connection = exchange.connectTickers(exchangeItems.map(toMarketPair), {
      onTicker: (nativeSymbol, ticker) => {
        if (disposed || generation !== exchanges[exchangeId].generation) {
          return;
        }
        const item = byNative.get(nativeSymbol);
        if (item) {
          queueQuote(item, ticker);
        }
      },
      onOpen: () => {
        if (disposed || generation !== exchanges[exchangeId].generation) {
          return;
        }
        setWatchlistLiveStatus(exchangeId, "Live");
        setWatchlistLiveError(null);
      },
      onClose: () => {
        handleDisconnect(exchangeId, generation);
      },
      onError: () => {
        handleDisconnect(exchangeId, generation);
      },
    });
  };

  const startExchange = async (exchangeId: WatchlistExchangeId) => {
    const exchangeItems = grouped[exchangeId];
    if (exchangeItems.length === 0) {
      setWatchlistLiveStatus(exchangeId, "Disconnected");
      return;
    }

    const exchange = resolveExchange(exchangeId);
    setWatchlistLiveStatus(exchangeId, "Connecting");

    try {
      const tickers = await exchange.fetchTickers(exchangeItems.map(toMarketPair), abort.signal);
      if (disposed) {
        return;
      }
      const restQuotes = new Map<string, WatchlistQuote>();
      for (const item of exchangeItems) {
        const ticker = tickers[item.nativeSymbol];
        if (ticker && isUsableWatchlistTicker(ticker)) {
          restQuotes.set(watchlistKey(item.exchangeId, item.pairId), toWatchlistQuote(ticker));
        }
      }
      publishWatchlistQuotes(restQuotes);
      setWatchlistLiveError(null);
    } catch (caught) {
      if (disposed || abort.signal.aborted) {
        return;
      }
      setWatchlistLiveError(
        caught instanceof Error ? caught.message : `Unable to load ${exchangeId} watchlist tickers.`,
      );
    }

    if (!disposed) {
      connectExchange(exchangeId);
    }
  };

  void startExchange("binance");
  void startExchange("kraken");

  return {
    dispose() {
      disposed = true;
      abort.abort();
      stopFlush();
      pendingQuotes.clear();
      closeExchange("binance");
      closeExchange("kraken");
    },
  };
}
