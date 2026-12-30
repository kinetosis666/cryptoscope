import assert from "node:assert/strict";
import test from "node:test";
import {
  distanceToSegment,
  drawingsStorageKey,
  chartBarsTimeKey,
  interpolateTime,
  parseDrawings,
  serializeDrawings,
  timeToLogical,
} from "./chart-drawings.ts";
import type { OhlcvBar } from "./market-data.ts";

const bars: OhlcvBar[] = [
  { time: 100, open: 1, high: 1, low: 1, close: 1, volume: 1 },
  { time: 160, open: 1, high: 1, low: 1, close: 1, volume: 1 },
  { time: 220, open: 1, high: 1, low: 1, close: 1, volume: 1 },
];

test("drawingsStorageKey isolates exchange, pair, and timeframe", () => {
  assert.equal(drawingsStorageKey("binance", "BTC/USDT", "1h"), "cryptoscope.drawings.v1:binance:BTC/USDT:1h");
  assert.equal(drawingsStorageKey("kraken", "BTC/USD", "1h"), "cryptoscope.drawings.v1:kraken:BTC/USD:1h");
  assert.notEqual(
    drawingsStorageKey("binance", "BTC/USDT", "1h"),
    drawingsStorageKey("kraken", "BTC/USDT", "1h"),
  );
  assert.notEqual(
    drawingsStorageKey("binance", "BTC/USDT", "1h"),
    drawingsStorageKey("binance", "ETH/USDT", "1h"),
  );
  assert.notEqual(
    drawingsStorageKey("binance", "BTC/USDT", "1h"),
    drawingsStorageKey("binance", "BTC/USDT", "1D"),
  );
});

test("parseDrawings keeps valid horizontal and trend lines", () => {
  const raw = serializeDrawings([
    { id: "h1", type: "horizontal", price: 48000 },
    { id: "t1", type: "trend", start: { time: 100, price: 10 }, end: { time: 160, price: 12 } },
  ]);
  const parsed = parseDrawings(raw);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]?.type, "horizontal");
  assert.equal(parsed[1]?.type, "trend");
  assert.deepEqual(parseDrawings("not-json"), []);
  assert.deepEqual(parseDrawings(JSON.stringify([{ id: "bad", type: "horizontal" }])), []);
});

test("interpolateTime and timeToLogical stay aligned between bars", () => {
  assert.equal(interpolateTime(bars, 1), 160);
  assert.equal(interpolateTime(bars, 0.5), 130);
  assert.equal(timeToLogical(bars, 160), 1);
  assert.equal(timeToLogical(bars, 130), 0.5);
});

test("chartBarsTimeKey ignores live OHLC updates and changes when the series grows", () => {
  const liveUpdate = bars.map((item, index) =>
    index === bars.length - 1 ? { ...item, close: item.close + 1, high: item.high + 1 } : item,
  );
  assert.equal(chartBarsTimeKey(liveUpdate), chartBarsTimeKey(bars));
  assert.equal(timeToLogical(liveUpdate, 160), timeToLogical(bars, 160));
  assert.notEqual(
    chartBarsTimeKey([...bars, { time: 280, open: 1, high: 1, low: 1, close: 1, volume: 1 }]),
    chartBarsTimeKey(bars),
  );
});

test("distanceToSegment measures the nearest point on a trend line", () => {
  assert.equal(distanceToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 5);
  assert.equal(distanceToSegment({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 0);
});
