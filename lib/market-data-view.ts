import { chartHistoryKey } from "./market/history";
import type { LiveMarketSnapshot } from "./market/market-data-session";
import type { ExchangeId, MarketPair } from "./market/types";
import type { Timeframe } from "./market-data";

export const EMPTY_MARKET_SNAPSHOT: LiveMarketSnapshot = {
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

export function pendingMarketHistoryKey(
  exchangeId: ExchangeId,
  timeframe: Timeframe,
): string {
  return `${exchangeId}:pending:${timeframe}`;
}

export function snapshotMatchesMarketTarget(
  snapshot: LiveMarketSnapshot,
  exchangeId: ExchangeId,
  pair: MarketPair | null,
  timeframe: Timeframe,
): boolean {
  if (!pair) {
    return snapshot.historyKey === pendingMarketHistoryKey(exchangeId, timeframe);
  }

  return (
    snapshot.historyKey === chartHistoryKey(exchangeId, pair.id, timeframe, true) ||
    snapshot.historyKey === chartHistoryKey(exchangeId, pair.id, timeframe) ||
    snapshot.historyKey === chartHistoryKey(exchangeId, pair.nativeSymbol, timeframe)
  );
}

export function loadingMarketSnapshot(
  exchangeId: ExchangeId,
  pair: MarketPair | null,
  timeframe: Timeframe,
): LiveMarketSnapshot {
  return {
    ...EMPTY_MARKET_SNAPSHOT,
    loading: true,
    historyKey: pair
      ? chartHistoryKey(exchangeId, pair.id, timeframe, true)
      : pendingMarketHistoryKey(exchangeId, timeframe),
  };
}

export function visibleMarketSnapshot(
  snapshot: LiveMarketSnapshot,
  exchangeId: ExchangeId,
  pair: MarketPair | null,
  timeframe: Timeframe,
): LiveMarketSnapshot {
  if (snapshotMatchesMarketTarget(snapshot, exchangeId, pair, timeframe)) {
    return snapshot;
  }
  return loadingMarketSnapshot(exchangeId, pair, timeframe);
}
