import type { WatchlistExchangeId } from "./market/types";
import type { WatchlistQuote } from "./watchlist";

export type WatchlistLiveStatus = "Connecting" | "Live" | "Disconnected";

export type WatchlistLiveState = {
  quotes: Record<string, WatchlistQuote>;
  status: Record<WatchlistExchangeId, WatchlistLiveStatus>;
  error: string | null;
};

const EMPTY_WATCHLIST_LIVE: WatchlistLiveState = {
  quotes: {},
  status: {
    binance: "Disconnected",
    kraken: "Disconnected",
  },
  error: null,
};

const listeners = new Set<() => void>();
let snapshot: WatchlistLiveState = EMPTY_WATCHLIST_LIVE;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeWatchlistLive(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getWatchlistLiveSnapshot(): WatchlistLiveState {
  return snapshot;
}

export function getWatchlistLiveServerSnapshot(): WatchlistLiveState {
  return EMPTY_WATCHLIST_LIVE;
}

export function publishWatchlistQuote(key: string, quote: WatchlistQuote): void {
  snapshot = {
    ...snapshot,
    quotes: {
      ...snapshot.quotes,
      [key]: quote,
    },
  };
  emit();
}

export function setWatchlistLiveStatus(
  exchangeId: WatchlistExchangeId,
  status: WatchlistLiveStatus,
): void {
  if (snapshot.status[exchangeId] === status) {
    return;
  }
  snapshot = {
    ...snapshot,
    status: {
      ...snapshot.status,
      [exchangeId]: status,
    },
  };
  emit();
}

export function setWatchlistLiveError(error: string | null): void {
  if (snapshot.error === error) {
    return;
  }
  snapshot = {
    ...snapshot,
    error,
  };
  emit();
}

export function resetWatchlistLiveStore(): void {
  snapshot = EMPTY_WATCHLIST_LIVE;
  listeners.clear();
}
