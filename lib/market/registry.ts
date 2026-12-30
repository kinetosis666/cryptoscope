import { binanceAdapter } from "./adapters/binance";
import { coinbaseAdapter } from "./adapters/coinbase";
import { krakenAdapter } from "./adapters/kraken";
import { DEFAULT_PAIR_IDS, type ExchangeAdapter, type ExchangeId, type MarketPair } from "./types";
import { readCatalogCache, writeCatalogCache } from "./catalog";

export const EXCHANGES: ExchangeAdapter[] = [binanceAdapter, coinbaseAdapter, krakenAdapter];

export function getExchange(id: ExchangeId): ExchangeAdapter {
  const exchange = EXCHANGES.find((item) => item.id === id);
  if (!exchange) {
    throw new Error(`Unknown exchange: ${id}`);
  }
  return exchange;
}

export function pickDefaultPair(pairs: MarketPair[], preferredId = "BTC/USDT"): MarketPair | null {
  return (
    pairs.find((pair) => pair.id === preferredId) ??
    pairs.find((pair) => DEFAULT_PAIR_IDS.includes(pair.id as (typeof DEFAULT_PAIR_IDS)[number])) ??
    pairs.find((pair) => pair.base === "BTC") ??
    pairs[0] ??
    null
  );
}

export async function loadExchangePairs(exchangeId: ExchangeId, signal?: AbortSignal): Promise<MarketPair[]> {
  const cached = readCatalogCache(exchangeId);
  if (cached) {
    return cached;
  }
  const pairs = await getExchange(exchangeId).listPairs(signal);
  if (!signal?.aborted) {
    writeCatalogCache(exchangeId, pairs);
  }
  return pairs;
}
