import assert from "node:assert/strict";
import test from "node:test";
import { availableQuotes, defaultQuoteFilter, filterMarkets, sortMarkets } from "./catalog.ts";
import type { MarketPair } from "./types.ts";

const pairs: MarketPair[] = [
  {
    id: "BTC/USDT",
    base: "BTC",
    quote: "USDT",
    nativeSymbol: "BTCUSDT",
    streamSymbol: "btcusdt",
    baseName: "Bitcoin",
  },
  {
    id: "ETH/USDC",
    base: "ETH",
    quote: "USDC",
    nativeSymbol: "ETHUSDC",
    streamSymbol: "ethusdc",
    baseName: "Ethereum",
  },
  {
    id: "SOL/USD",
    base: "SOL",
    quote: "USD",
    nativeSymbol: "SOL-USD",
    streamSymbol: "SOL-USD",
    baseName: "Solana",
  },
];

test("filterMarkets matches symbol, native id, and coin name", () => {
  assert.equal(filterMarkets(pairs, "btc", "ALL").length, 1);
  assert.equal(filterMarkets(pairs, "sol-usd", "ALL")[0]?.id, "SOL/USD");
  assert.equal(filterMarkets(pairs, "ethereum", "ALL")[0]?.base, "ETH");
});

test("filterMarkets applies the quote filter without dropping other loaded pairs from the catalog", () => {
  const usdt = filterMarkets(pairs, "", "USDT");
  assert.deepEqual(
    usdt.map((pair) => pair.id),
    ["BTC/USDT"],
  );
  assert.equal(filterMarkets(pairs, "", "ALL").length, 3);
});

test("sortMarkets orders by quote volume and keeps pairs outside any market-cap subset", () => {
  const quotes = {
    "BTC/USDT": { lastPrice: 48000, changePercent: 1.2, quoteVolume: 900 },
    "ETH/USDC": { lastPrice: 1500, changePercent: -2, quoteVolume: 400 },
    "SOL/USD": { lastPrice: 60, changePercent: 3, quoteVolume: 1200 },
  };
  assert.deepEqual(
    sortMarkets(pairs, quotes, "volume", "desc").map((pair) => pair.id),
    ["SOL/USD", "BTC/USDT", "ETH/USDC"],
  );
  assert.equal(sortMarkets(pairs, quotes, "change", "asc")[0]?.id, "ETH/USDC");
  const resorted = sortMarkets(
    pairs,
    {
      ...quotes,
      "ETH/USDC": { lastPrice: 1500, changePercent: -2, quoteVolume: 5000 },
    },
    "volume",
    "desc",
  );
  assert.equal(resorted[0]?.id, "ETH/USDC");
});

test("availableQuotes prefers USDT, USDC, USD, EUR and defaultQuoteFilter uses USDT when present", () => {
  assert.deepEqual(availableQuotes(pairs), ["USDT", "USDC", "USD"]);
  assert.equal(defaultQuoteFilter(pairs), "USDT");
});
