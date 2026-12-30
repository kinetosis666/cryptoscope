import assert from "node:assert/strict";
import test from "node:test";
import {
  getWatchlistLiveSnapshot,
  publishWatchlistQuote,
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
