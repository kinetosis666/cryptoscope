import assert from "node:assert/strict";
import test from "node:test";
import { applyCandleUpdate, applyTradeToCandles, normalizeCandle, sortCandles } from "./candles.ts";

test("normalizeCandle converts millisecond timestamps and repairs high/low", () => {
  const candle = normalizeCandle({
    time: 1_700_000_000_000,
    open: 10,
    high: 9,
    low: 12,
    close: 11,
    volume: 3,
  });

  assert.equal(candle.time, 1_700_000_000);
  assert.equal(candle.high, 11);
  assert.equal(candle.low, 10);
});

test("applyCandleUpdate replaces the forming candle and appends a new one", () => {
  const first = normalizeCandle({
    time: 100,
    open: 1,
    high: 1,
    low: 1,
    close: 1,
    volume: 1,
  });
  const updated = applyCandleUpdate([first], { ...first, close: 2, high: 2, volume: 4 });
  const appended = applyCandleUpdate(updated, {
    time: 160,
    open: 2,
    high: 3,
    low: 2,
    close: 3,
    volume: 1,
  });

  assert.equal(updated.length, 1);
  assert.equal(updated[0]?.close, 2);
  assert.equal(appended.length, 2);
  assert.equal(appended[1]?.time, 160);
});

test("sortCandles removes duplicate timestamps", () => {
  const bars = sortCandles([
    normalizeCandle({ time: 2, open: 1, high: 1, low: 1, close: 1, volume: 1 }),
    normalizeCandle({ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }),
    normalizeCandle({ time: 2, open: 2, high: 2, low: 2, close: 2, volume: 2 }),
  ]);

  assert.deepEqual(
    bars.map((bar) => bar.time),
    [1, 2],
  );
  assert.equal(bars[1]?.close, 2);
});

test("applyTradeToCandles updates the active bucket from a live trade", () => {
  const start = normalizeCandle({
    time: 120,
    open: 10,
    high: 10,
    low: 10,
    close: 10,
    volume: 1,
  });
  const next = applyTradeToCandles([start], { time: 150, price: 12, size: 0.5 }, "1m");

  assert.equal(next[0]?.high, 12);
  assert.equal(next[0]?.close, 12);
  assert.equal(next[0]?.volume, 1.5);
});
