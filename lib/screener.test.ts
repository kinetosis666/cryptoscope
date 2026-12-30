import assert from "node:assert/strict";
import test from "node:test";
import { parseScreenerCollapsed, rankScreenerMarkets, serializeScreenerCollapsed } from "./screener.ts";
import type { ScreenerMarket } from "./market/match-top-coins.ts";
import type { Ticker24h } from "./market/types.ts";

const pairs: ScreenerMarket[] = [
  { id: "ETH/USDT", base: "ETH", quote: "USDT", nativeSymbol: "ETHUSDT", streamSymbol: "ethusdt", coinId: "eth-ethereum", coinName: "Ethereum", rank: 2 },
  { id: "BTC/USDT", base: "BTC", quote: "USDT", nativeSymbol: "BTCUSDT", streamSymbol: "btcusdt", coinId: "btc-bitcoin", coinName: "Bitcoin", rank: 1 },
  { id: "SOL/USDT", base: "SOL", quote: "USDT", nativeSymbol: "SOLUSDT", streamSymbol: "solusdt", coinId: "sol-solana", coinName: "Solana", rank: 5 },
];

const quotes: Record<string, Ticker24h> = {
  "ETH/USDT": { lastPrice: 1500, openPrice: 1400, changePercent: 7.1, volume: 10, quoteVolume: 15000 },
  "BTC/USDT": { lastPrice: 48000, openPrice: 50000, changePercent: -4, volume: 20, quoteVolume: 960000 },
  "SOL/USDT": { lastPrice: 60, openPrice: 58, changePercent: 3.4, volume: 30, quoteVolume: 1800 },
};

test("rankScreenerMarkets orders gainers, losers, and most active from live quotes", () => {
  assert.equal(rankScreenerMarkets(pairs, quotes, "gainers")[0]?.id, "ETH/USDT");
  assert.equal(rankScreenerMarkets(pairs, quotes, "losers")[0]?.id, "BTC/USDT");
  assert.equal(rankScreenerMarkets(pairs, quotes, "active")[0]?.id, "BTC/USDT");
  const updatedQuotes = {
    ...quotes,
    "SOL/USDT": { lastPrice: 60, openPrice: 58, changePercent: 12, volume: 30, quoteVolume: 1800 },
  };
  assert.equal(rankScreenerMarkets(pairs, updatedQuotes, "gainers")[0]?.id, "SOL/USDT");
});

test("screener collapse storage round-trips", () => {
  assert.equal(parseScreenerCollapsed(serializeScreenerCollapsed(true)), true);
  assert.equal(parseScreenerCollapsed(null), false);
});
