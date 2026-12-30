import assert from "node:assert/strict";
import test from "node:test";
import { matchTopCoinsToPairs } from "./match-top-coins.ts";
import { parseCoinPaprikaTickers } from "./top-coins.ts";
import type { MarketPair } from "./types.ts";

test("parseCoinPaprikaTickers keeps ranks 1-200 with global market cap", () => {
  const coins = parseCoinPaprikaTickers([
    { id: "btc-bitcoin", name: "Bitcoin", symbol: "BTC", rank: 1, quotes: { USD: { market_cap: 100 } } },
    { id: "late-coin", name: "Late", symbol: "LATE", rank: 201, quotes: { USD: { market_cap: 1 } } },
    { id: "eth-ethereum", name: "Ethereum", symbol: "ETH", rank: 2, quotes: { USD: { market_cap: 50 } } },
  ]);
  assert.equal(coins.length, 2);
  assert.equal(coins[0]?.id, "btc-bitcoin");
  assert.equal(coins[1]?.rank, 2);
});

test("matchTopCoinsToPairs uses unique symbols and skips ambiguous tickers", () => {
  const pairs: MarketPair[] = [
    { id: "BTC/USDT", base: "BTC", quote: "USDT", nativeSymbol: "BTCUSDT", streamSymbol: "btcusdt", baseName: "BTC" },
    { id: "CC/USDT", base: "CC", quote: "USDT", nativeSymbol: "CCUSDT", streamSymbol: "ccusdt", baseName: "CC" },
    {
      id: "CANTON/USDT",
      base: "CC",
      quote: "USDT",
      nativeSymbol: "CANTONUSDT",
      streamSymbol: "cantonusdt",
      baseName: "Canton Network",
    },
  ];
  const matched = matchTopCoinsToPairs(
    [
      { id: "btc-bitcoin", symbol: "BTC", name: "Bitcoin", rank: 1, marketCapUsd: 100 },
      { id: "cc-canton-network", symbol: "CC", name: "Canton Network", rank: 40, marketCapUsd: 10 },
      { id: "cc-cloudchat", symbol: "CC", name: "CloudChat", rank: 180, marketCapUsd: 2 },
      { id: "sol-solana", symbol: "SOL", name: "Solana", rank: 5, marketCapUsd: 20 },
    ],
    pairs,
  );

  assert.deepEqual(
    matched.markets.map((market) => market.id),
    ["BTC/USDT", "CANTON/USDT"],
  );
  assert.equal(matched.markets[1]?.coinId, "cc-canton-network");
  assert.equal(matched.unmatched.some((coin) => coin.id === "sol-solana"), true);
  assert.equal(matched.unmatched.some((coin) => coin.id === "cc-cloudchat"), true);
});

test("matchTopCoinsToPairs maps verified exchange aliases to coin IDs", () => {
  const matched = matchTopCoinsToPairs(
    [
      { id: "doge-dogecoin", symbol: "DOGE", name: "Dogecoin", rank: 15, marketCapUsd: 20 },
      { id: "toncoin-the-open-network", symbol: "GRAM", name: "Gram (prev. Toncoin)", rank: 40, marketCapUsd: 10 },
      { id: "nft-apenft", symbol: "NFT", name: "AINFT", rank: 172, marketCapUsd: 2 },
    ],
    [
      { id: "XDG/USD", base: "XDG", quote: "USD", nativeSymbol: "XDGUSD", streamSymbol: "XDG/USD", baseName: "XDG" },
      { id: "TON/USD", base: "TON", quote: "USD", nativeSymbol: "TONUSD", streamSymbol: "TON/USD", baseName: "TON" },
      { id: "APENFT/USD", base: "APENFT", quote: "USD", nativeSymbol: "APENFTUSD", streamSymbol: "APENFT/USD", baseName: "APENFT" },
      { id: "LUNA/USD", base: "LUNA", quote: "USD", nativeSymbol: "LUNAUSD", streamSymbol: "LUNA/USD", baseName: "LUNA" },
    ],
  );

  assert.deepEqual(
    matched.markets.map((market) => [market.id, market.coinId, market.rank]),
    [
      ["XDG/USD", "doge-dogecoin", 15],
      ["TON/USD", "toncoin-the-open-network", 40],
      ["APENFT/USD", "nft-apenft", 172],
    ],
  );
});
