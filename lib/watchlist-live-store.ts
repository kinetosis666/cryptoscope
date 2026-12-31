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
  publishWatchlistQuotes(new Map([[key, quote]]));
}

export function publishWatchlistQuotes(updates: ReadonlyMap<string, WatchlistQuote>): void {
  if (updates.size === 0) {
    return;
  }
  const quotes = { ...snapshot.quotes };
  for (const [key, quote] of updates) {
    quotes[key] = quote;
  }
  snapshot = {
    ...snapshot,
    quotes,
  };
  emit();
}

export function pruneWatchlistQuotes(allowedKeys: Iterable<string>): void {
  const allowed = allowedKeys instanceof Set ? allowedKeys : new Set(allowedKeys);
  const currentKeys = Object.keys(snapshot.quotes);
  if (currentKeys.every((key) => allowed.has(key))) {
    return;
  }
  const quotes: Record<string, WatchlistQuote> = {};
  for (const key of currentKeys) {
    if (allowed.has(key)) {
      quotes[key] = snapshot.quotes[key]!;
    }
  }
  snapshot = {
    ...snapshot,
    quotes,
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
