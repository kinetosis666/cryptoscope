import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateAtr,
  calculateBollingerBands,
  calculateEma,
  calculateMacd,
  calculateRsi,
  calculateSma,
  calculateStochasticRsi,
  latestIndicatorValue,
  trueRange,
} from "./indicators.ts";
import type { OhlcvBar } from "./market-data.ts";

function barsFromCloses(closes: number[], startTime = 1_700_000_000): OhlcvBar[] {
  return closes.map((close, index) => ({
    time: startTime + index * 60,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }));
}

test("SMA waits until the period is filled and keeps candle timestamps", () => {
  const bars = barsFromCloses([1, 2, 3, 4, 5]);
  const points = calculateSma(bars, 3);

  assert.deepEqual(
    points.map((point) => point.time),
    [bars[2].time, bars[3].time, bars[4].time],
  );
  assert.deepEqual(
    points.map((point) => point.value),
    [2, 3, 4],
  );
});

test("SMA returns no values before enough candles exist", () => {
  assert.deepEqual(calculateSma(barsFromCloses([10, 11]), 3), []);
  assert.equal(latestIndicatorValue([]), null);
});

test("EMA seeds with the SMA of the first period and then smooths later closes", () => {
  const bars = barsFromCloses([1, 2, 3, 4, 5]);
  const points = calculateEma(bars, 3);

  assert.equal(points[0]?.time, bars[2].time);
  assert.equal(points[0]?.value, 2);

  const multiplier = 2 / (3 + 1);
  const second = 4 * multiplier + 2 * (1 - multiplier);
  const third = 5 * multiplier + second * (1 - multiplier);

  assert.equal(points[1]?.time, bars[3].time);
  assert.equal(points[1]?.value, second);
  assert.equal(points[2]?.time, bars[4].time);
  assert.equal(points[2]?.value, third);
});

test("recalculating after a live close change updates only the latest indicator values", () => {
  const historical = barsFromCloses([10, 11, 12, 13, 14, 15]);
  const live = historical.map((bar, index) =>
    index === historical.length - 1 ? { ...bar, close: 21, high: 21 } : bar,
  );

  const before = calculateSma(historical, 3);
  const after = calculateSma(live, 3);

  assert.equal(before[before.length - 2]?.value, after[after.length - 2]?.value);
  assert.equal(after[after.length - 1]?.value, (13 + 14 + 21) / 3);
  assert.equal(after[after.length - 1]?.time, live[live.length - 1]?.time);
});

test("RSI uses Wilder smoothing and stays silent until the period is filled", () => {
  assert.deepEqual(calculateRsi(barsFromCloses([10, 11, 12]), 2), [
    { time: 1_700_000_000 + 120, value: 100 },
  ]);

  const bars = barsFromCloses([10, 11, 12, 11, 13]);
  const points = calculateRsi(bars, 2);

  assert.deepEqual(
    points.map((point) => point.time),
    [bars[2].time, bars[3].time, bars[4].time],
  );
  assert.equal(points[0]?.value, 100);
  assert.equal(points[1]?.value, 50);
  assert.equal(points[2]?.value, 100 - 100 / (1 + 1.25 / 0.25));
});

test("MACD aligns line, signal, and histogram timestamps and signs", () => {
  const closes = Array.from({ length: 40 }, (_, index) => 100 + index);
  const bars = barsFromCloses(closes);
  const result = calculateMacd(bars, 3, 6, 3);

  assert.ok(result.macd.length > 0);
  assert.equal(result.signal.length, result.histogram.length);
  assert.equal(result.signal[0]?.time, result.histogram[0]?.time);
  assert.equal(
    result.histogram[0]?.value,
    (result.macd.find((point) => point.time === result.signal[0]?.time)?.value ?? 0) -
      (result.signal[0]?.value ?? 0),
  );
  assert.ok((result.histogram[result.histogram.length - 1]?.value ?? 0) >= 0);
  assert.deepEqual(calculateMacd(barsFromCloses([1, 2, 3]), 3, 6, 3), {
    macd: [],
    signal: [],
    histogram: [],
  });
});

function barsFromOhlc(
  rows: Array<{ high: number; low: number; close: number }>,
  startTime = 1_700_000_000,
): OhlcvBar[] {
  return rows.map((row, index) => ({
    time: startTime + index * 60,
    open: row.close,
    high: row.high,
    low: row.low,
    close: row.close,
    volume: 1,
  }));
}

function assertFinitePoints(points: Array<{ value: number }>) {
  for (const point of points) {
    assert.equal(Number.isFinite(point.value), true);
  }
}

test("Bollinger Bands use the SMA middle band and population standard deviation", () => {
  const bars = barsFromCloses([1, 2, 3, 4, 5]);
  const result = calculateBollingerBands(bars, 3, 2);
  const middle = calculateSma(bars, 3);
  const stdev = Math.sqrt(2 / 3);

  assert.deepEqual(result.middle, middle);
  assert.equal(result.upper.length, 3);
  assert.equal(result.lower.length, 3);
  assert.equal(result.middle[0]?.value, 2);
  assert.equal(result.upper[0]?.value, 2 + 2 * stdev);
  assert.equal(result.lower[0]?.value, 2 - 2 * stdev);
  assert.equal(result.upper[1]?.time, bars[3]?.time);
  assertFinitePoints([...result.middle, ...result.upper, ...result.lower]);
  assert.deepEqual(calculateBollingerBands(barsFromCloses([1, 2]), 3, 2), {
    middle: [],
    upper: [],
    lower: [],
  });
});

test("ATR uses True Range, Wilder smoothing, and stays empty on short history", () => {
  const bars = barsFromOhlc([
    { high: 10, low: 8, close: 9 },
    { high: 12, low: 9, close: 11 },
    { high: 13, low: 10, close: 10 },
    { high: 12, low: 9, close: 11 },
  ]);

  assert.equal(trueRange(bars[0], null), 2);
  assert.equal(trueRange(bars[1], bars[0].close), 3);
  assert.equal(trueRange(bars[2], bars[1].close), 3);

  const points = calculateAtr(bars, 3);
  assert.equal(points[0]?.time, bars[2]?.time);
  assert.equal(points[0]?.value, (2 + 3 + 3) / 3);
  assert.equal(points[1]?.value, (((2 + 3 + 3) / 3) * 2 + trueRange(bars[3], bars[2].close)) / 3);
  assert.deepEqual(calculateAtr(barsFromOhlc([{ high: 2, low: 1, close: 1.5 }]), 14), []);
  assertFinitePoints(points);
});

test("Stochastic RSI scales to 0-100 and keeps constant windows finite", () => {
  const rising = barsFromCloses(Array.from({ length: 40 }, (_, index) => 50 + index));
  const result = calculateStochasticRsi(rising, 5, 5, 3, 3);
  assert.ok(result.k.length > 0);
  assert.ok(result.d.length > 0);
  assert.equal(result.d[0]?.time, result.k[2]?.time);
  for (const point of [...result.k, ...result.d]) {
    assert.equal(point.value >= 0 && point.value <= 100, true);
  }
  assertFinitePoints([...result.k, ...result.d]);

  const flat = calculateStochasticRsi(barsFromCloses(Array.from({ length: 40 }, () => 25)), 5, 5, 3, 3);
  assert.ok(flat.k.length > 0);
  assert.deepEqual(
    flat.k.map((point) => point.value),
    flat.k.map(() => 0),
  );
  assertFinitePoints([...flat.k, ...flat.d]);
  assert.deepEqual(calculateStochasticRsi(barsFromCloses([1, 2, 3]), 5, 5, 3, 3), { k: [], d: [] });
});

test("live RSI and MACD updates change the latest values only", () => {
  const historical = barsFromCloses(Array.from({ length: 40 }, (_, index) => 50 + index));
  const live = historical.map((bar, index) =>
    index === historical.length - 1 ? { ...bar, close: 20, low: 20 } : bar,
  );

  const rsiBefore = calculateRsi(historical, 14);
  const rsiAfter = calculateRsi(live, 14);
  assert.equal(rsiBefore[rsiBefore.length - 2]?.value, rsiAfter[rsiAfter.length - 2]?.value);
  assert.notEqual(rsiBefore[rsiBefore.length - 1]?.value, rsiAfter[rsiAfter.length - 1]?.value);

  const macdBefore = calculateMacd(historical);
  const macdAfter = calculateMacd(live);
  assert.equal(
    macdBefore.histogram[macdBefore.histogram.length - 2]?.value,
    macdAfter.histogram[macdAfter.histogram.length - 2]?.value,
  );
  assert.notEqual(
    macdBefore.histogram[macdBefore.histogram.length - 1]?.value,
    macdAfter.histogram[macdAfter.histogram.length - 1]?.value,
  );
});
