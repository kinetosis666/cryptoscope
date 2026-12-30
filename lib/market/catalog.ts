import { CATALOG_CACHE_MS, PREFERRED_QUOTES, type ExchangeId, type MarketPair } from "./types";

type CatalogCacheEntry = {
  pairs: MarketPair[];
  loadedAt: number;
};

const catalogCache = new Map<ExchangeId, CatalogCacheEntry>();

export function readCatalogCache(exchangeId: ExchangeId, now = Date.now()): MarketPair[] | null {
  const entry = catalogCache.get(exchangeId);
  if (!entry) {
    return null;
  }
  if (now - entry.loadedAt > CATALOG_CACHE_MS) {
    return null;
  }
  return entry.pairs;
}

export function writeCatalogCache(exchangeId: ExchangeId, pairs: MarketPair[], now = Date.now()): void {
  catalogCache.set(exchangeId, { pairs, loadedAt: now });
}

export function clearCatalogCache(exchangeId?: ExchangeId): void {
  if (exchangeId) {
    catalogCache.delete(exchangeId);
    return;
  }
  catalogCache.clear();
}

export function availableQuotes(pairs: MarketPair[]): string[] {
  const quotes = [...new Set(pairs.map((pair) => pair.quote))];
  const preferred = PREFERRED_QUOTES.filter((quote) => quotes.includes(quote));
  const rest = quotes.filter((quote) => !PREFERRED_QUOTES.includes(quote as (typeof PREFERRED_QUOTES)[number])).sort();
  return [...preferred, ...rest];
}

export function defaultQuoteFilter(pairs: MarketPair[]): string {
  const quotes = availableQuotes(pairs);
  return quotes.includes("USDT") ? "USDT" : (quotes[0] ?? "ALL");
}

export type MarketSortKey = "symbol" | "price" | "change" | "volume";
export type MarketSortDir = "asc" | "desc";

export function sortMarkets(
  pairs: MarketPair[],
  quotes: Record<string, { lastPrice: number; changePercent: number; quoteVolume: number }>,
  key: MarketSortKey,
  dir: MarketSortDir,
): MarketPair[] {
  const direction = dir === "asc" ? 1 : -1;
  return [...pairs].sort((left, right) => {
    if (key === "symbol") {
      return left.id.localeCompare(right.id) * direction;
    }
    const leftQuote = quotes[left.id];
    const rightQuote = quotes[right.id];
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
    if (leftValue === rightValue) {
      return left.id.localeCompare(right.id);
    }
    return (leftValue - rightValue) * direction;
  });
}

export function filterMarkets(
  pairs: MarketPair[],
  query: string,
  quoteFilter: string,
): MarketPair[] {
  const normalizedQuery = query.trim().toLowerCase();
  return pairs.filter((pair) => {
    if (quoteFilter !== "ALL" && pair.quote !== quoteFilter) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }
    return (
      pair.id.toLowerCase().includes(normalizedQuery) ||
      pair.base.toLowerCase().includes(normalizedQuery) ||
      pair.quote.toLowerCase().includes(normalizedQuery) ||
      pair.nativeSymbol.toLowerCase().includes(normalizedQuery) ||
      pair.streamSymbol.toLowerCase().includes(normalizedQuery) ||
      (pair.baseName ?? "").toLowerCase().includes(normalizedQuery)
    );
  });
}
