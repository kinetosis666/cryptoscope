import assert from "node:assert/strict";
import test from "node:test";
import { chartHistoryKey } from "./market/history.ts";
import type { LiveMarketSnapshot } from "./market/market-data-session.ts";
import type { MarketPair } from "./market/types.ts";
import {
  EMPTY_MARKET_SNAPSHOT,
  loadingMarketSnapshot,
  snapshotMatchesMarketTarget,
  visibleMarketSnapshot,
} from "./market-data-view.ts";

const BTC: MarketPair = {
  id: "BTC/USDT",
  base: "BTC",
  quote: "USDT",
  nativeSymbol: "BTCUSDT",
  streamSymbol: "btcusdt",
};

const ETH: MarketPair = {
  id: "ETH/USDT",
  base: "ETH",
  quote: "USDT",
  nativeSymbol: "ETHUSDT",
  streamSymbol: "ethusdt",
};

function snapshot(historyKey: string, price: number): LiveMarketSnapshot {
  return {
    ...EMPTY_MARKET_SNAPSHOT,
    bars: [{ time: 100, open: price, high: price, low: price, close: price, volume: 1 }],
    price,
    change: 1.2,
    loading: false,
    status: "Live",
    historyKey,
  };
}

test("visible market snapshot hides the previous session after a target change", () => {
  const previous = snapshot(chartHistoryKey("binance", "BTCUSDT", "1h"), 48000);

  const afterPairChange = visibleMarketSnapshot(previous, "binance", ETH, "1h");
  assert.equal(afterPairChange.loading, true);
  assert.equal(afterPairChange.price, null);
  assert.deepEqual(afterPairChange.bars, []);
  assert.equal(afterPairChange.historyKey, chartHistoryKey("binance", "ETH/USDT", "1h", true));

  const afterTimeframeChange = visibleMarketSnapshot(previous, "binance", BTC, "15m");
  assert.equal(afterTimeframeChange.loading, true);
  assert.equal(afterTimeframeChange.price, null);
  assert.equal(afterTimeframeChange.historyKey, chartHistoryKey("binance", "BTC/USDT", "15m", true));

  const afterExchangeChange = visibleMarketSnapshot(previous, "kraken", BTC, "1h");
  assert.equal(afterExchangeChange.loading, true);
  assert.equal(afterExchangeChange.bars.length, 0);
  assert.equal(afterExchangeChange.historyKey, chartHistoryKey("kraken", "BTC/USDT", "1h", true));
});

test("visible market snapshot keeps history and live data for the same session", () => {
  const ready = snapshot(chartHistoryKey("binance", "BTCUSDT", "1h"), 48000);
  const loading = snapshot(chartHistoryKey("binance", "BTC/USDT", "1h", true), 48000);
  loading.loading = true;

  assert.equal(snapshotMatchesMarketTarget(ready, "binance", BTC, "1h"), true);
  assert.equal(visibleMarketSnapshot(ready, "binance", BTC, "1h").price, 48000);
  assert.equal(visibleMarketSnapshot(ready, "binance", BTC, "1h").bars.length, 1);
  assert.equal(visibleMarketSnapshot(loading, "binance", BTC, "1h").historyKey, loading.historyKey);
});

test("reconnect snapshots stay visible because the history key does not change", () => {
  const reconnecting = snapshot(chartHistoryKey("binance", "BTCUSDT", "1h"), 48100);
  reconnecting.status = "Disconnected";
  reconnecting.historyRevision = 123;

  const visible = visibleMarketSnapshot(reconnecting, "binance", BTC, "1h");
  assert.equal(visible.price, 48100);
  assert.equal(visible.bars.length, 1);
  assert.equal(visible.status, "Disconnected");
  assert.equal(visible.historyRevision, 123);
});

test("missing pair returns a pending loading snapshot", () => {
  const previous = snapshot(chartHistoryKey("binance", "BTCUSDT", "1h"), 48000);
  const visible = visibleMarketSnapshot(previous, "kraken", null, "1h");
  assert.deepEqual(visible, loadingMarketSnapshot("kraken", null, "1h"));
  assert.equal(visible.historyKey, "kraken:pending:1h");
});
