import { EMPTY_MARKET_SNAPSHOT, visibleMarketSnapshot } from "./market-data-view";
import {
  createMarketDataSession,
  type LiveMarketSnapshot,
  type MarketDataSession,
} from "./market/market-data-session";
import { getExchange } from "./market/registry";
import type { ExchangeId, MarketPair } from "./market/types";
import { normalizeTimeframe, type Timeframe } from "./market-data";

export type MarketTickerSnapshot = {
  price: number | null;
  change: number | null;
  status: LiveMarketSnapshot["status"];
  loading: boolean;
  error: string | null;
  historyKey: string;
};

export type MarketDataStore = {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => LiveMarketSnapshot;
  getTickerSnapshot: () => MarketTickerSnapshot;
  setTarget: (exchangeId: ExchangeId, pair: MarketPair | null, timeframe: Timeframe) => void;
  loadOlderHistory: () => Promise<void>;
  ensureHistoryFrom: (fromTime: number) => Promise<void>;
  dispose: () => void;
};

function tickerFromSnapshot(snapshot: LiveMarketSnapshot): MarketTickerSnapshot {
  return {
    price: snapshot.price,
    change: snapshot.change,
    status: snapshot.status,
    loading: snapshot.loading,
    error: snapshot.error,
    historyKey: snapshot.historyKey,
  };
}

function tickersEqual(left: MarketTickerSnapshot, right: MarketTickerSnapshot): boolean {
  return (
    left.price === right.price &&
    left.change === right.change &&
    left.status === right.status &&
    left.loading === right.loading &&
    left.error === right.error &&
    left.historyKey === right.historyKey
  );
}

function visibleSnapshotsEqual(left: LiveMarketSnapshot, right: LiveMarketSnapshot): boolean {
  return (
    left.bars === right.bars &&
    left.price === right.price &&
    left.change === right.change &&
    left.loading === right.loading &&
    left.error === right.error &&
    left.status === right.status &&
    left.historyKey === right.historyKey &&
    left.historyRevision === right.historyRevision &&
    left.historyLoading === right.historyLoading &&
    left.historyError === right.historyError &&
    left.historyExhausted === right.historyExhausted &&
    left.historyNote === right.historyNote
  );
}

export function createMarketDataStore(): MarketDataStore {
  const listeners = new Set<() => void>();
  let exchangeId: ExchangeId = "binance";
  let pair: MarketPair | null = null;
  let timeframe: Timeframe = "1h";
  let snapshot = EMPTY_MARKET_SNAPSHOT;
  let visible = visibleMarketSnapshot(snapshot, exchangeId, pair, timeframe);
  let ticker = tickerFromSnapshot(visible);
  let session: MarketDataSession | null = null;

  const notify = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const refreshVisible = () => {
    const nextVisible = visibleMarketSnapshot(snapshot, exchangeId, pair, timeframe);
    if (!visibleSnapshotsEqual(visible, nextVisible)) {
      visible = nextVisible;
    }
    const nextTicker = tickerFromSnapshot(visible);
    if (!tickersEqual(ticker, nextTicker)) {
      ticker = nextTicker;
    }
  };

  const bindSession = () => {
    session = createMarketDataSession({
      getExchange,
      onChange: (next) => {
        snapshot = next;
        refreshVisible();
        notify();
      },
    });
  };

  bindSession();
  refreshVisible();

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return visible;
    },
    getTickerSnapshot() {
      return ticker;
    },
    setTarget(nextExchangeId, nextPair, nextTimeframe) {
      exchangeId = nextExchangeId;
      pair = nextPair;
      timeframe = normalizeTimeframe(nextTimeframe) ?? nextTimeframe;
      if (!session) {
        snapshot = EMPTY_MARKET_SNAPSHOT;
        bindSession();
      }
      session?.setTarget(nextExchangeId, nextPair, timeframe);
      refreshVisible();
    },
    loadOlderHistory() {
      return session?.loadOlderHistory() ?? Promise.resolve();
    },
    ensureHistoryFrom(fromTime) {
      return session?.ensureHistoryFrom(fromTime) ?? Promise.resolve();
    },
    dispose() {
      listeners.clear();
      session?.dispose();
      session = null;
    },
  };
}
