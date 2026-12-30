"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { EMPTY_MARKET_SNAPSHOT } from "@/lib/market-data-view";
import {
  createMarketDataStore,
  type MarketDataStore,
  type MarketTickerSnapshot,
} from "@/lib/market-data-store";
import type { LiveMarketSnapshot } from "@/lib/market/market-data-session";
import type { ExchangeId, MarketPair } from "@/lib/market/types";
import type { Timeframe } from "@/lib/market-data";

export type { ConnectionStatus } from "@/lib/market/market-data-session";
export type { MarketDataStore, MarketTickerSnapshot } from "@/lib/market-data-store";

export type LiveMarketState = LiveMarketSnapshot & {
  loadOlderHistory: () => Promise<void>;
  ensureHistoryFrom: (fromTime: number) => Promise<void>;
};

const EMPTY_TICKER: MarketTickerSnapshot = {
  price: null,
  change: null,
  status: "Connecting",
  loading: true,
  error: null,
  historyKey: "idle",
};

export function useMarketDataStore(
  exchangeId: ExchangeId,
  pair: MarketPair | null,
  timeframe: Timeframe,
): MarketDataStore {
  const [store] = useState(createMarketDataStore);

  useEffect(() => {
    store.setTarget(exchangeId, pair, timeframe);
  }, [exchangeId, pair, store, timeframe]);

  useEffect(() => {
    return () => {
      store.dispose();
    };
  }, [store]);

  return store;
}

export function useMarketSnapshot(store: MarketDataStore): LiveMarketSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, () => EMPTY_MARKET_SNAPSHOT);
}

export function useMarketTicker(store: MarketDataStore): MarketTickerSnapshot {
  return useSyncExternalStore(store.subscribe, store.getTickerSnapshot, () => EMPTY_TICKER);
}

export function useMarketHistoryActions(store: MarketDataStore) {
  const loadOlderHistory = useCallback(() => store.loadOlderHistory(), [store]);
  const ensureHistoryFrom = useCallback((fromTime: number) => store.ensureHistoryFrom(fromTime), [store]);
  return { loadOlderHistory, ensureHistoryFrom };
}

export function useMarketData(
  exchangeId: ExchangeId,
  pair: MarketPair | null,
  timeframe: Timeframe,
): LiveMarketState {
  const store = useMarketDataStore(exchangeId, pair, timeframe);
  const snapshot = useMarketSnapshot(store);
  const { loadOlderHistory, ensureHistoryFrom } = useMarketHistoryActions(store);
  return {
    ...snapshot,
    loadOlderHistory,
    ensureHistoryFrom,
  };
}
