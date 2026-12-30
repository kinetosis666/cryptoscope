import type { ScreenerMarket } from "./market/match-top-coins";
import type { Ticker24h } from "./market/types";

export const SCREENER_STORAGE_KEY = "cryptoscope.screener.collapsed.v1";
export const SCREENER_REFRESH_MS = 30_000;

export type ScreenerMode = "gainers" | "losers" | "active";

export function parseScreenerCollapsed(raw: string | null): boolean {
  return raw === "1";
}

export function serializeScreenerCollapsed(collapsed: boolean): string {
  return collapsed ? "1" : "0";
}

export function rankScreenerMarkets(
  pairs: ScreenerMarket[],
  quotes: Record<string, Ticker24h>,
  mode: ScreenerMode,
): ScreenerMarket[] {
  return [...pairs].sort((left, right) => {
    const leftQuote = quotes[left.id];
    const rightQuote = quotes[right.id];
    if (mode === "active") {
      return (rightQuote?.quoteVolume ?? -1) - (leftQuote?.quoteVolume ?? -1);
    }
    const leftChange = leftQuote?.changePercent ?? (mode === "gainers" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY);
    const rightChange = rightQuote?.changePercent ?? (mode === "gainers" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY);
    return mode === "gainers" ? rightChange - leftChange : leftChange - rightChange;
  });
}
