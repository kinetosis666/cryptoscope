"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { WatchlistExchangeId, WatchlistItem } from "@/lib/market/types";
import {
  hasStoredWatchlist,
  parseWatchlist,
  serializeWatchlist,
  WATCHLIST_STORAGE_KEY,
} from "@/lib/watchlist";
import { createWatchlistLiveSession } from "@/lib/watchlist-live";
import {
  getWatchlistLiveServerSnapshot,
  getWatchlistLiveSnapshot,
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

  useEffect(() => {
    const session = createWatchlistLiveSession({ items });
    return () => session.dispose();
    // itemKey captures the current watchlist membership.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemKey]);
}

export function useWatchlistLive(items: WatchlistItem[]): WatchlistLiveState {
  useWatchlistLiveConnection(items);
  return useWatchlistLiveSnapshot();
}
