export const TOP_COIN_LIMIT = 200;
export const TOP_COINS_CACHE_MS = 15 * 60 * 1000;
export const TOP_COINS_SOURCE = "CoinPaprika";

export type RankedCoin = {
  id: string;
  symbol: string;
  name: string;
  rank: number;
  marketCapUsd: number;
};

export type TopCoinsSnapshot = {
  coins: RankedCoin[];
  updatedAt: number;
  source: string;
  stale: boolean;
  error: string | null;
};

type CacheEntry = {
  coins: RankedCoin[];
  updatedAt: number;
};

let cache: CacheEntry | null = null;

export function parseCoinPaprikaTickers(payload: unknown): RankedCoin[] {
  if (!Array.isArray(payload)) {
    throw new Error("Unexpected CoinPaprika ticker response.");
  }

  const coins: RankedCoin[] = [];
  for (const row of payload) {
    if (!row || typeof row !== "object") {
      continue;
    }
    const item = row as {
      id?: unknown;
      symbol?: unknown;
      name?: unknown;
      rank?: unknown;
      quotes?: { USD?: { market_cap?: unknown } };
    };
    const rank = Number(item.rank);
    const marketCapUsd = Number(item.quotes?.USD?.market_cap);
    if (
      typeof item.id !== "string" ||
      typeof item.symbol !== "string" ||
      typeof item.name !== "string" ||
      !Number.isInteger(rank) ||
      rank < 1 ||
      rank > TOP_COIN_LIMIT ||
      !Number.isFinite(marketCapUsd) ||
      marketCapUsd <= 0
    ) {
      continue;
    }
    coins.push({
      id: item.id,
      symbol: item.symbol.toUpperCase(),
      name: item.name,
      rank,
      marketCapUsd,
    });
  }

  coins.sort((left, right) => left.rank - right.rank);
  const unique = new Map<number, RankedCoin>();
  for (const coin of coins) {
    if (!unique.has(coin.rank)) {
      unique.set(coin.rank, coin);
    }
  }
  return [...unique.values()].slice(0, TOP_COIN_LIMIT);
}

export function readTopCoinsCache(now = Date.now()): CacheEntry | null {
  if (!cache) {
    return null;
  }
  if (now - cache.updatedAt > TOP_COINS_CACHE_MS) {
    return cache;
  }
  return cache;
}

export function isTopCoinsCacheFresh(now = Date.now()): boolean {
  return Boolean(cache && now - cache.updatedAt <= TOP_COINS_CACHE_MS);
}

async function fetchCoinPaprikaTopCoins(signal?: AbortSignal): Promise<RankedCoin[]> {
  const response = await fetch("https://api.coinpaprika.com/v1/tickers?quotes=USD", {
    signal,
    cache: "no-store",
  });
  if (response.status === 429) {
    throw new Error("CoinPaprika rate limit reached. Please wait and retry.");
  }
  if (!response.ok) {
    throw new Error(`CoinPaprika request failed (${response.status}).`);
  }
  const coins = parseCoinPaprikaTickers(await response.json());
  if (coins.length === 0) {
    throw new Error("CoinPaprika returned no ranked market-cap coins.");
  }
  return coins;
}

export async function loadTopCoins(signal?: AbortSignal): Promise<TopCoinsSnapshot> {
  const now = Date.now();
  if (cache && now - cache.updatedAt <= TOP_COINS_CACHE_MS) {
    return {
      coins: cache.coins,
      updatedAt: cache.updatedAt,
      source: TOP_COINS_SOURCE,
      stale: false,
      error: null,
    };
  }

  try {
    const coins = await fetchCoinPaprikaTopCoins(signal);
    cache = { coins, updatedAt: Date.now() };
    return {
      coins,
      updatedAt: cache.updatedAt,
      source: TOP_COINS_SOURCE,
      stale: false,
      error: null,
    };
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : "Unable to load market-cap rankings.";
    if (cache) {
      return {
        coins: cache.coins,
        updatedAt: cache.updatedAt,
        source: TOP_COINS_SOURCE,
        stale: true,
        error: message,
      };
    }
    return {
      coins: [],
      updatedAt: 0,
      source: TOP_COINS_SOURCE,
      stale: false,
      error: message,
    };
  }
}
