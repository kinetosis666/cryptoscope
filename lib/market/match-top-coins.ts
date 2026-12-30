import type { MarketPair } from "./types";
import type { RankedCoin } from "./top-coins";

export type ScreenerMarket = MarketPair & {
  coinId: string;
  coinName: string;
  rank: number;
};

export type TopCoinMatch = {
  markets: ScreenerMarket[];
  unmatched: RankedCoin[];
};

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function coinsBySymbol(coins: RankedCoin[]): Map<string, RankedCoin[]> {
  const grouped = new Map<string, RankedCoin[]>();
  for (const coin of coins) {
    const list = grouped.get(coin.symbol) ?? [];
    list.push(coin);
    grouped.set(coin.symbol, list);
  }
  return grouped;
}

const PAIR_BASE_COIN_IDS: Record<string, string> = {
  XDG: "doge-dogecoin",
  XXDG: "doge-dogecoin",
  TON: "toncoin-the-open-network",
  APENFT: "nft-apenft",
};

function resolveCoin(
  pair: MarketPair,
  grouped: Map<string, RankedCoin[]>,
  coinsById: Map<string, RankedCoin>,
): RankedCoin | null {
  const base = pair.base.toUpperCase();
  const candidates = grouped.get(base) ?? [];
  if (candidates.length === 1) {
    return candidates[0] ?? null;
  }
  if (candidates.length > 1) {
    const pairName = normalizeName(pair.baseName ?? "");
    if (!pairName || pairName === normalizeName(pair.base)) {
      return null;
    }
    const named = candidates.filter((coin) => normalizeName(coin.name) === pairName);
    return named.length === 1 ? (named[0] ?? null) : null;
  }

  const aliasId = PAIR_BASE_COIN_IDS[base];
  return aliasId ? (coinsById.get(aliasId) ?? null) : null;
}

export function matchTopCoinsToPairs(coins: RankedCoin[], pairs: MarketPair[]): TopCoinMatch {
  const grouped = coinsBySymbol(coins);
  const coinsById = new Map(coins.map((coin) => [coin.id, coin]));
  const markets: ScreenerMarket[] = [];
  const matchedIds = new Set<string>();

  for (const pair of pairs) {
    const coin = resolveCoin(pair, grouped, coinsById);
    if (!coin) {
      continue;
    }
    matchedIds.add(coin.id);
    markets.push({
      ...pair,
      coinId: coin.id,
      coinName: coin.name,
      rank: coin.rank,
    });
  }

  return {
    markets,
    unmatched: coins.filter((coin) => !matchedIds.has(coin.id)),
  };
}

export function filterScreenerMarkets(
  markets: ScreenerMarket[],
  query: string,
  quoteFilter: string,
): ScreenerMarket[] {
  const normalized = query.trim().toLowerCase();
  return markets.filter((market) => {
    if (quoteFilter !== "ALL" && market.quote !== quoteFilter) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    return (
      market.id.toLowerCase().includes(normalized) ||
      market.base.toLowerCase().includes(normalized) ||
      market.quote.toLowerCase().includes(normalized) ||
      market.nativeSymbol.toLowerCase().includes(normalized) ||
      market.coinName.toLowerCase().includes(normalized) ||
      market.coinId.toLowerCase().includes(normalized) ||
      String(market.rank) === normalized.replace(/^#/, "")
    );
  });
}
