"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { getExchange } from "@/lib/market/registry";
import {
  watchlistKey,
  type LiveConnection,
  type WatchlistExchangeId,
  type WatchlistItem,
} from "@/lib/market/types";
import {
  hasStoredWatchlist,
  parseWatchlist,
  serializeWatchlist,
  WATCHLIST_STORAGE_KEY,
} from "@/lib/watchlist";
import {
  getWatchlistLiveServerSnapshot,
  getWatchlistLiveSnapshot,
  publishWatchlistQuote,
  setWatchlistLiveError,
  setWatchlistLiveStatus,
  subscribeWatchlistLive,
  type WatchlistLiveState,
} from "@/lib/watchlist-live-store";

type WatchlistStore = {
  items: WatchlistItem[];
};

const listeners = new Set<() => void>();
const EMPTY_STORE: WatchlistStore = { items: [] };
let memory: WatchlistStore = EMPTY_STORE;
let hydrated = false;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function readStorage(): WatchlistItem[] {
  if (typeof window === "undefined") {
    return [];
  }
  return parseWatchlist(window.localStorage.getItem(WATCHLIST_STORAGE_KEY));
}

export function watchlistWasStored(): boolean {
  if (typeof window === "undefined") {
    return true;
  }
  return hasStoredWatchlist(window.localStorage.getItem(WATCHLIST_STORAGE_KEY));
}

function hydrate() {
  if (hydrated || typeof window === "undefined") {
    return;
  }
  memory = { items: readStorage() };
  hydrated = true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): WatchlistStore {
  hydrate();
  return memory;
}

function getServerSnapshot(): WatchlistStore {
  return EMPTY_STORE;
}

function writeItems(items: WatchlistItem[]) {
  memory = { items };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(WATCHLIST_STORAGE_KEY, serializeWatchlist(items));
  }
  emit();
}

export function useWatchlistFavorites() {
  const store = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return useMemo(
    () => ({
      items: store.items,
      has(exchangeId: string, pairId: string) {
        return getSnapshot().items.some((item) => item.exchangeId === exchangeId && item.pairId === pairId);
      },
      add(item: WatchlistItem) {
        const items = getSnapshot().items;
        if (items.some((current) => current.exchangeId === item.exchangeId && current.pairId === item.pairId)) {
          return;
        }
        writeItems([...items, item]);
      },
      remove(exchangeId: WatchlistExchangeId, pairId: string) {
        writeItems(getSnapshot().items.filter((item) => !(item.exchangeId === exchangeId && item.pairId === pairId)));
      },
      replace(items: WatchlistItem[]) {
        writeItems(items);
      },
    }),
    [store.items],
  );
}

export type { WatchlistLiveState };

export function useWatchlistLiveSnapshot(): WatchlistLiveState {
  return useSyncExternalStore(
    subscribeWatchlistLive,
    getWatchlistLiveSnapshot,
    getWatchlistLiveServerSnapshot,
  );
}

export function useWatchlistLiveConnection(items: WatchlistItem[]): void {
  const itemKey = items.map((item) => `${item.exchangeId}:${item.nativeSymbol}`).join("|");

  const grouped = useMemo(() => {
    const next: Record<WatchlistExchangeId, WatchlistItem[]> = { binance: [], kraken: [] };
    for (const item of items) {
      next[item.exchangeId].push(item);
    }
    return next;
  }, [items]);

  useEffect(() => {
    let cancelled = false;
    const connections: LiveConnection[] = [];
    const abort = new AbortController();
    const timers: number[] = [];

    const publish = (item: WatchlistItem, ticker: { lastPrice: number; changePercent: number; volume: number; quoteVolume: number }) => {
      publishWatchlistQuote(watchlistKey(item.exchangeId, item.pairId), {
        lastPrice: ticker.lastPrice,
        changePercent: ticker.changePercent,
        volume: ticker.volume,
        quoteVolume: ticker.quoteVolume,
        updatedAt: Date.now(),
      });
    };

    const startExchange = async (exchangeId: WatchlistExchangeId) => {
      const exchangeItems = grouped[exchangeId];
      if (exchangeItems.length === 0) {
        setWatchlistLiveStatus(exchangeId, "Disconnected");
        return;
      }

      const exchange = getExchange(exchangeId);
      setWatchlistLiveStatus(exchangeId, "Connecting");

      try {
        const tickers = await exchange.fetchTickers(
          exchangeItems.map((item) => ({
            id: item.pairId,
            base: item.base,
            quote: item.quote,
            nativeSymbol: item.nativeSymbol,
            streamSymbol: item.streamSymbol,
          })),
          abort.signal,
        );
        if (cancelled) {
          return;
        }
        for (const item of exchangeItems) {
          const ticker = tickers[item.nativeSymbol];
          if (ticker) {
            publish(item, ticker);
          }
        }
        setWatchlistLiveError(null);
      } catch (caught) {
        if (cancelled || abort.signal.aborted) {
          return;
        }
        setWatchlistLiveError(caught instanceof Error ? caught.message : `Unable to load ${exchangeId} watchlist tickers.`);
      }

      if (cancelled) {
        return;
      }

      const connect = () => {
        if (cancelled) {
          return;
        }
        const live = exchange.connectTickers(
          exchangeItems.map((item) => ({
            id: item.pairId,
            base: item.base,
            quote: item.quote,
            nativeSymbol: item.nativeSymbol,
            streamSymbol: item.streamSymbol,
          })),
          {
            onTicker: (nativeSymbol, ticker) => {
              const item = exchangeItems.find((entry) => entry.nativeSymbol === nativeSymbol);
              if (item) {
                publish(item, ticker);
              }
            },
            onOpen: () => {
              if (!cancelled) {
                setWatchlistLiveStatus(exchangeId, "Live");
                setWatchlistLiveError(null);
              }
            },
            onClose: () => {
              if (cancelled) {
                return;
              }
              setWatchlistLiveStatus(exchangeId, "Disconnected");
              const timer = window.setTimeout(() => {
                connect();
              }, 2000);
              timers.push(timer);
            },
            onError: () => {
              if (!cancelled) {
                setWatchlistLiveStatus(exchangeId, "Disconnected");
              }
            },
          },
        );
        connections.push(live);
      };

      connect();
    };

    void startExchange("binance");
    void startExchange("kraken");

    return () => {
      cancelled = true;
      abort.abort();
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
      for (const connection of connections) {
        connection.close();
      }
    };
  }, [grouped, itemKey]);
}

export function useWatchlistLive(items: WatchlistItem[]): WatchlistLiveState {
  useWatchlistLiveConnection(items);
  return useWatchlistLiveSnapshot();
}
