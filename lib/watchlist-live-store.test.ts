import assert from "node:assert/strict";
import test from "node:test";
import {
  getWatchlistLiveSnapshot,
  pruneWatchlistQuotes,
  publishWatchlistQuote,
  publishWatchlistQuotes,
  resetWatchlistLiveStore,
  setWatchlistLiveError,
  setWatchlistLiveStatus,
  subscribeWatchlistLive,
} from "./watchlist-live-store.ts";

test("watchlist live store notifies subscribers and keeps a stable snapshot between reads", () => {
  resetWatchlistLiveStore();
  const first = getWatchlistLiveSnapshot();
  const second = getWatchlistLiveSnapshot();
  assert.equal(first, second);

  let calls = 0;
  const unsubscribe = subscribeWatchlistLive(() => {
    calls += 1;
  });

  publishWatchlistQuote("binance:BTC/USDT", {
    lastPrice: 48000,
    changePercent: 1.2,
    volume: 10,
    quoteVolume: 480000,
    updatedAt: 1,
  });
  assert.equal(calls, 1);
  assert.equal(getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice, 48000);

  setWatchlistLiveStatus("binance", "Live");
  setWatchlistLiveStatus("binance", "Live");
  assert.equal(calls, 2);
  assert.equal(getWatchlistLiveSnapshot().status.binance, "Live");

  setWatchlistLiveError("ticker failed");
  setWatchlistLiveError("ticker failed");
  assert.equal(calls, 3);

  unsubscribe();
  publishWatchlistQuote("binance:ETH/USDT", {
    lastPrice: 1500,
    changePercent: -0.4,
    volume: 4,
    quoteVolume: 6000,
    updatedAt: 2,
  });
  assert.equal(calls, 3);
  resetWatchlistLiveStore();
});

test("publishWatchlistQuotes copies the quotes object once and keeps previous snapshots stable", () => {
  resetWatchlistLiveStore();
  publishWatchlistQuote("binance:BTC/USDT", {
    lastPrice: 48000,
    changePercent: 1,
    volume: 10,
    quoteVolume: 480000,
    updatedAt: 1,
  });
  const before = getWatchlistLiveSnapshot();
  let calls = 0;
  const unsubscribe = subscribeWatchlistLive(() => {
    calls += 1;
  });

  publishWatchlistQuotes(
    new Map([
      [
        "binance:BTC/USDT",
        { lastPrice: 48111, changePercent: 1.2, volume: 11, quoteVolume: 481110, updatedAt: 2 },
      ],
      [
        "binance:ETH/USDT",
        { lastPrice: 2500, changePercent: -0.4, volume: 4, quoteVolume: 10000, updatedAt: 2 },
      ],
    ]),
  );

  const after = getWatchlistLiveSnapshot();
  assert.equal(calls, 1);
  assert.equal(before.quotes["binance:BTC/USDT"]?.lastPrice, 48000);
  assert.equal(before.quotes["binance:ETH/USDT"], undefined);
  assert.equal(after.quotes["binance:BTC/USDT"]?.lastPrice, 48111);
  assert.equal(after.quotes["binance:ETH/USDT"]?.lastPrice, 2500);
  unsubscribe();
  resetWatchlistLiveStore();
});

test("pruneWatchlistQuotes removes quotes for symbols that left the watchlist", () => {
  resetWatchlistLiveStore();
  publishWatchlistQuotes(
    new Map([
      [
        "binance:BTC/USDT",
        { lastPrice: 48000, changePercent: 1, volume: 10, quoteVolume: 480000, updatedAt: 1 },
      ],
      [
        "kraken:BTC/USD",
        { lastPrice: 47900, changePercent: 0.8, volume: 3, quoteVolume: 143700, updatedAt: 1 },
      ],
    ]),
  );
  const before = getWatchlistLiveSnapshot();
  pruneWatchlistQuotes(["binance:BTC/USDT"]);
  const after = getWatchlistLiveSnapshot();
  assert.equal(before.quotes["kraken:BTC/USD"]?.lastPrice, 47900);
  assert.equal(after.quotes["binance:BTC/USDT"]?.lastPrice, 48000);
  assert.equal(after.quotes["kraken:BTC/USD"], undefined);
  resetWatchlistLiveStore();
});
