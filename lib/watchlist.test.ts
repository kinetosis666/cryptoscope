import assert from "node:assert/strict";
import test from "node:test";
import {
  filterWatchlist,
  hasStoredWatchlist,
  parseWatchlist,
  sortWatchlist,
  watchlistSortUsesQuotes,
} from "./watchlist.ts";
import type { WatchlistItem } from "./market/types.ts";

const items: WatchlistItem[] = [
  {
    exchangeId: "binance",
    pairId: "ETH/USDT",
    base: "ETH",
    quote: "USDT",
    nativeSymbol: "ETHUSDT",
    streamSymbol: "ethusdt",
  },
  {
    exchangeId: "kraken",
    pairId: "BTC/USD",
    base: "BTC",
    quote: "USD",
    nativeSymbol: "XXBTZUSD",
    streamSymbol: "BTC/USD",
  },
];

test("hasStoredWatchlist treats a missing key as unrestored and an empty list as stored", () => {
  assert.equal(hasStoredWatchlist(null), false);
  assert.equal(hasStoredWatchlist("[]"), true);
});

test("parseWatchlist keeps valid Binance and Kraken favorites and drops invalid rows", () => {
  const parsed = parseWatchlist(
    JSON.stringify([
      items[0],
      { exchangeId: "coinbase", pairId: "BTC/USD" },
      items[1],
      items[0],
    ]),
  );
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]?.pairId, "ETH/USDT");
});

test("filterWatchlist searches symbol and exchange", () => {
  assert.equal(filterWatchlist(items, "btc", "all").length, 1);
  assert.equal(filterWatchlist(items, "", "kraken")[0]?.nativeSymbol, "XXBTZUSD");
});

test("watchlist symbol sort does not depend on live quotes", () => {
  assert.equal(watchlistSortUsesQuotes("symbol"), false);
  assert.equal(watchlistSortUsesQuotes("price"), true);
  assert.equal(watchlistSortUsesQuotes("change"), true);
  assert.equal(watchlistSortUsesQuotes("volume"), true);
});

test("sortWatchlist orders by 24h change", () => {
  const sorted = sortWatchlist(
    items,
    {
      "binance:ETH/USDT": {
        lastPrice: 1500,
        changePercent: 1.2,
        volume: 10,
        quoteVolume: 15000,
        updatedAt: 1,
      },
      "kraken:BTC/USD": {
        lastPrice: 48000,
        changePercent: -0.4,
        volume: 20,
        quoteVolume: 960000,
        updatedAt: 1,
      },
    },
    "change",
    "desc",
  );
  assert.equal(sorted[0]?.pairId, "ETH/USDT");
});
