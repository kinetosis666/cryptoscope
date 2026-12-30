import {
  WATCHLIST_EXCHANGES,
  watchlistKey,
  type WatchlistExchangeId,
  type WatchlistItem,
} from "./market/types";

export const WATCHLIST_STORAGE_KEY = "cryptoscope.watchlist.v1";
export const WATCHLIST_STALE_MS = 45_000;

export type WatchlistSortKey = "symbol" | "price" | "change" | "volume";
export type WatchlistSortDir = "asc" | "desc";

export type WatchlistQuote = {
  lastPrice: number;
  changePercent: number;
  volume: number;
  quoteVolume: number;
  updatedAt: number;
};

export function isWatchlistExchange(value: string): value is WatchlistExchangeId {
  return (WATCHLIST_EXCHANGES as readonly string[]).includes(value);
}

export function hasStoredWatchlist(raw: string | null): boolean {
  return raw !== null;
}

export function parseWatchlist(raw: string | null): WatchlistItem[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const unique = new Map<string, WatchlistItem>();
    for (const item of parsed) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const row = item as Record<string, unknown>;
      if (
        typeof row.exchangeId !== "string" ||
        !isWatchlistExchange(row.exchangeId) ||
        typeof row.pairId !== "string" ||
        typeof row.base !== "string" ||
        typeof row.quote !== "string" ||
        typeof row.nativeSymbol !== "string" ||
        typeof row.streamSymbol !== "string"
      ) {
        continue;
      }
      unique.set(watchlistKey(row.exchangeId, row.pairId), {
        exchangeId: row.exchangeId,
        pairId: row.pairId,
        base: row.base,
        quote: row.quote,
        nativeSymbol: row.nativeSymbol,
        streamSymbol: row.streamSymbol,
      });
    }
    return [...unique.values()];
  } catch {
    return [];
  }
}

export function serializeWatchlist(items: WatchlistItem[]): string {
  return JSON.stringify(items);
}

export function filterWatchlist(
  items: WatchlistItem[],
  query: string,
  exchangeFilter: "all" | WatchlistExchangeId,
): WatchlistItem[] {
  const normalized = query.trim().toLowerCase();
  return items.filter((item) => {
    if (exchangeFilter !== "all" && item.exchangeId !== exchangeFilter) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    return (
      item.pairId.toLowerCase().includes(normalized) ||
      item.base.toLowerCase().includes(normalized) ||
      item.nativeSymbol.toLowerCase().includes(normalized) ||
      item.exchangeId.includes(normalized)
    );
  });
}

export function watchlistSortUsesQuotes(key: WatchlistSortKey): boolean {
  return key !== "symbol";
}

export function sortWatchlist(
  items: WatchlistItem[],
  quotes: Record<string, WatchlistQuote>,
  key: WatchlistSortKey,
  direction: WatchlistSortDir,
): WatchlistItem[] {
  const factor = direction === "asc" ? 1 : -1;
  return [...items].sort((left, right) => {
    if (key === "symbol") {
      return left.pairId.localeCompare(right.pairId) * factor;
    }
    const leftQuote = quotes[watchlistKey(left.exchangeId, left.pairId)];
    const rightQuote = quotes[watchlistKey(right.exchangeId, right.pairId)];
    const leftValue =
      key === "price"
        ? (leftQuote?.lastPrice ?? Number.NEGATIVE_INFINITY)
        : key === "change"
          ? (leftQuote?.changePercent ?? Number.NEGATIVE_INFINITY)
          : (leftQuote?.quoteVolume ?? Number.NEGATIVE_INFINITY);
    const rightValue =
      key === "price"
        ? (rightQuote?.lastPrice ?? Number.NEGATIVE_INFINITY)
        : key === "change"
          ? (rightQuote?.changePercent ?? Number.NEGATIVE_INFINITY)
          : (rightQuote?.quoteVolume ?? Number.NEGATIVE_INFINITY);
    return (leftValue - rightValue) * factor;
  });
}
