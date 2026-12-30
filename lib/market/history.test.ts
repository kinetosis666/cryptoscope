import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCandle } from "./candles.ts";
import {
  canLoadOlderHistory,
  chartHistoryKey,
  composeHistoryNote,
  historyEndNote,
  inspectCandleSeries,
  isRecognizableGap,
  mergeCandleHistory,
  mergeHistoryTarget,
  needsOlderHistory,
  olderBarsBefore,
  olderHistoryRequestKey,
  prependShift,
  rangeStartTime,
  shiftVisibleLogicalRange,
  shouldRequestOlderHistory,
  chartViewportAction,
  initialVisibleBarCount,
  initialVisibleLogicalRange,
  latestBarsLogicalRange,
  timeframeForRange,
  visibleChartRangeLabels,
  visibleRangeForChart,
  CHART_RANGE_BUTTONS,
  CHART_RANGE_LABELS,
  historyPageSize,
} from "./history.ts";
import { TIMEFRAMES, normalizeTimeframe } from "../market-data.ts";

function bar(time: number, close = 1) {
  return normalizeCandle({
    time,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  });
}

test("mergeCandleHistory keeps chronological unique open times", () => {
  const merged = mergeCandleHistory(
    [bar(300, 3), bar(400, 4)],
    [bar(100, 1), bar(200, 2), bar(300, 9)],
  );

  assert.deepEqual(
    merged.map((item) => item.time),
    [100, 200, 300, 400],
  );
  assert.equal(merged[2]?.close, 3);
});

test("olderBarsBefore drops the overlapping current candle", () => {
  const older = olderBarsBefore([bar(100), bar(200), bar(300)], 300);
  assert.deepEqual(
    older.map((item) => item.time),
    [100, 200],
  );
});

test("sequential older pages merge in chronological order", () => {
  const latest = [bar(500, 5), bar(600, 6)];
  const firstOlder = olderBarsBefore([bar(300, 3), bar(400, 4), bar(500, 9)], 500);
  const secondOlder = olderBarsBefore([bar(100, 1), bar(200, 2), bar(300, 8)], 300);
  const merged = mergeCandleHistory(mergeCandleHistory(latest, firstOlder), secondOlder);

  assert.deepEqual(
    merged.map((item) => item.time),
    [100, 200, 300, 400, 500, 600],
  );
  assert.equal(merged.find((item) => item.time === 500)?.close, 5);
});

test("timeframe list stays unique and maps the daily alias to 1D", () => {
  assert.deepEqual([...TIMEFRAMES], ["1m", "5m", "15m", "1h", "4h", "1D"]);
  assert.equal(new Set(TIMEFRAMES).size, TIMEFRAMES.length);
  assert.equal((TIMEFRAMES as readonly string[]).includes("1d"), false);
  assert.equal(normalizeTimeframe("1d"), "1D");
  assert.equal(normalizeTimeframe("1D"), "1D");
  assert.equal(normalizeTimeframe("1h"), "1h");
  assert.equal(normalizeTimeframe("1w"), null);
  assert.equal(CHART_RANGE_LABELS["1D"], "24h");
  assert.deepEqual([...CHART_RANGE_BUTTONS], ["1W", "1M", "3M", "6M", "1Y", "5Y", "MAX"]);
  assert.deepEqual(visibleChartRangeLabels(), ["1W", "1M", "3M", "6M", "1Y", "5Y", "Max"]);
  assert.equal(visibleChartRangeLabels().includes("1D"), false);
  assert.equal(visibleChartRangeLabels().includes("24h"), false);
  assert.equal(visibleChartRangeLabels().includes("24Std."), false);
  for (const label of visibleChartRangeLabels()) {
    assert.equal((TIMEFRAMES as readonly string[]).includes(label), false);
  }
  assert.equal(historyPageSize("binance"), 1000);
  assert.equal(historyPageSize("coinbase"), 350);
  assert.equal(historyPageSize("kraken"), 721);
});

test("range mapping uses larger candles for longer windows", () => {
  assert.equal(timeframeForRange("1D", "binance"), "5m");
  assert.equal(timeframeForRange("1Y", "binance"), "1D");
  assert.equal(timeframeForRange("6M", "binance"), "4h");
  assert.equal(timeframeForRange("6M", "kraken"), "1D");
  assert.equal(rangeStartTime("1D", 1_000_000), 1_000_000 - 86400);
  assert.equal(rangeStartTime("MAX", 1_000_000), 0);
});

test("inspectCandleSeries reports duplicates, order, and gaps", () => {
  const issues = inspectCandleSeries([bar(60), bar(60), bar(180)], "1m");
  assert.equal(issues.duplicateTimes, 1);
  assert.equal(issues.sorted, true);
  assert.equal(issues.gapCount, 0);
});

test("regular intervals and single missing candles are not reported as gaps", () => {
  assert.equal(isRecognizableGap(60, 60), false);
  assert.equal(isRecognizableGap(120, 60), false);
  assert.equal(inspectCandleSeries([bar(60), bar(120), bar(180)], "1m").gapCount, 0);
  assert.equal(inspectCandleSeries([bar(60), bar(180)], "1m").gapCount, 0);
});

test("inspectCandleSeries reports recognizable multi-candle gaps", () => {
  assert.equal(isRecognizableGap(180, 60), true);
  assert.equal(inspectCandleSeries([bar(60), bar(240)], "1m").gapCount, 1);
  assert.equal(inspectCandleSeries([bar(0), bar(86400), bar(86400 * 4)], "1D").gapCount, 1);
});

test("history end notes stay distinct from Kraken limits and gaps", () => {
  assert.equal(historyEndNote("binance", "BTC/USDT", "1h"), "Start of available history for BTC/USDT 1h.");
  assert.match(historyEndNote("kraken", "BTC/USD", "1h", 721) ?? "", /720 completed 1h candles/);
  assert.match(historyEndNote("kraken", "BTC/USD", "1h", 721) ?? "", /about 30 days/);
  assert.match(historyEndNote("kraken", "BTC/USD", "1h", 721) ?? "", /OHLCVT import is not set up/);
  assert.match(
    historyEndNote("kraken", "BTC/USD", "1h", 2) ?? "",
    /start of available public history/,
  );
  assert.equal(
    composeHistoryNote({
      exchangeId: "binance",
      pairId: "BTC/USDT",
      timeframe: "1h",
      exhausted: true,
      gapCount: 2,
    }),
    "Start of available history for BTC/USDT 1h. 2 gaps in loaded history.",
  );
  assert.match(
    composeHistoryNote({
      exchangeId: "kraken",
      pairId: "BTC/USD",
      timeframe: "1h",
      exhausted: true,
      gapCount: 0,
      barCount: 721,
    }) ?? "",
    /720 completed 1h candles/,
  );
});

test("shouldRequestOlderHistory loads at the left edge, including a fully zoomed-out chart", () => {
  assert.equal(shouldRequestOlderHistory({ from: 0, to: 999 }, 1000), true);
  assert.equal(shouldRequestOlderHistory({ from: 2, to: 80 }, 1000), true);
  assert.equal(shouldRequestOlderHistory({ from: -4, to: 1004 }, 1000), true);
  assert.equal(shouldRequestOlderHistory({ from: 40, to: 120 }, 1000), false);
  assert.equal(shouldRequestOlderHistory(null, 1000), false);
});

test("canLoadOlderHistory blocks parallel, exhausted, failed, and repeated requests", () => {
  const ready = {
    loading: false,
    exhausted: false,
    error: null,
    oldestTime: 100,
    requestedOldestTime: null,
  };
  assert.equal(canLoadOlderHistory(ready), true);
  assert.equal(canLoadOlderHistory({ ...ready, loading: true }), false);
  assert.equal(canLoadOlderHistory({ ...ready, exhausted: true }), false);
  assert.equal(canLoadOlderHistory({ ...ready, error: "Unable to load older candles." }), false);
  assert.equal(
    canLoadOlderHistory({
      ...ready,
      error: "Unable to load older candles.",
      retryAfterError: true,
    }),
    true,
  );
  assert.equal(canLoadOlderHistory({ ...ready, requestedOldestTime: 100 }), false);
  assert.equal(canLoadOlderHistory({ ...ready, oldestTime: null }), false);
});

test("prependShift and shiftVisibleLogicalRange keep the previous window stable", () => {
  const bars = [bar(100), bar(200), bar(300), bar(400)];
  assert.equal(prependShift(bars, 300), 2);
  assert.equal(prependShift(bars, 100), 0);
  assert.equal(prependShift(bars, null), 0);
  assert.deepEqual(shiftVisibleLogicalRange({ from: 2, to: 40 }, 2), { from: 4, to: 42 });
});

test("olderHistoryRequestKey changes with session and oldest candle", () => {
  assert.equal(olderHistoryRequestKey("binance:BTCUSDT:1h", 100), "binance:BTCUSDT:1h:100");
  assert.notEqual(
    olderHistoryRequestKey("binance:BTCUSDT:1h", 100),
    olderHistoryRequestKey("binance:ETHUSDT:1h", 100),
  );
  assert.notEqual(
    olderHistoryRequestKey("binance:BTCUSDT:1h", 100),
    olderHistoryRequestKey("binance:BTCUSDT:1h", 50),
  );
});

test("visibleRangeForChart clamps to loaded candles", () => {
  const bars = [bar(100), bar(200), bar(300)];
  assert.deepEqual(visibleRangeForChart(bars, "1D"), { from: 100, to: 300 });
});

test("visibleRangeForChart stays the same when only the last candle OHLC changes", () => {
  const bars = [bar(100), bar(200), bar(300, 10)];
  const updated = [bar(100), bar(200), bar(300, 12)];
  assert.deepEqual(visibleRangeForChart(updated, "1D"), visibleRangeForChart(bars, "1D"));
  assert.notDeepEqual(
    visibleRangeForChart([...updated, bar(400, 12)], "1D"),
    visibleRangeForChart(bars, "1D"),
  );
});

test("initial visible bars stay readable for each timeframe and never exceed loaded candles", () => {
  assert.equal(initialVisibleBarCount("1m", 1000), 120);
  assert.equal(initialVisibleBarCount("5m", 1000), 144);
  assert.equal(initialVisibleBarCount("15m", 1000), 96);
  assert.equal(initialVisibleBarCount("1h", 1000), 168);
  assert.equal(initialVisibleBarCount("4h", 721), 180);
  assert.equal(initialVisibleBarCount("1D", 350), 180);
  assert.equal(initialVisibleBarCount("1m", 40), 40);
  assert.equal(initialVisibleBarCount("1h", 0), 0);

  for (const timeframe of TIMEFRAMES) {
    const visible = initialVisibleBarCount(timeframe, 1000);
    assert.ok(visible < 1000, `${timeframe} should not open on the full API page`);
    assert.ok(visible >= 90, `${timeframe} should keep enough candles to read the series`);
  }
});

test("initial logical range shows the latest candles for short timeframes", () => {
  const oneMinute = initialVisibleLogicalRange(1000, "1m");
  const fiveMinute = initialVisibleLogicalRange(1000, "5m");
  const fifteenMinute = initialVisibleLogicalRange(350, "15m");

  assert.deepEqual(oneMinute, { from: 880, to: 1005 });
  assert.deepEqual(fiveMinute, { from: 856, to: 1005 });
  assert.deepEqual(fifteenMinute, { from: 254, to: 355 });
  assert.deepEqual(latestBarsLogicalRange(40, 120), { from: 0, to: 45 });
  assert.equal(initialVisibleLogicalRange(1000, "2h"), null);
});

test("timeframe switches reopen on the latest readable candle window", () => {
  const switches = [
    ["1m", "5m"],
    ["15m", "1h"],
    ["4h", "1D"],
    ["1D", "1m"],
  ] as const;

  for (const [, timeframe] of switches) {
    const range = initialVisibleLogicalRange(1000, timeframe);
    const visible = initialVisibleBarCount(timeframe, 1000);
    assert.deepEqual(range, { from: 1000 - visible, to: 1005 });
    assert.equal(visible, initialVisibleBarCount(timeframe, 1000));
  }

  assert.deepEqual(initialVisibleLogicalRange(1000, "5m"), { from: 856, to: 1005 });
  assert.deepEqual(initialVisibleLogicalRange(1000, "1h"), { from: 832, to: 1005 });
  assert.deepEqual(initialVisibleLogicalRange(1000, "1D"), { from: 820, to: 1005 });
  assert.deepEqual(initialVisibleLogicalRange(1000, "1m"), { from: 880, to: 1005 });
});

test("viewport resets only for a new history key or chart type", () => {
  assert.equal(
    chartViewportAction({ historyKeyChanged: true, chartTypeChanged: false, historyExpanded: false }),
    "reset-initial",
  );
  assert.equal(
    chartViewportAction({ historyKeyChanged: false, chartTypeChanged: true, historyExpanded: false }),
    "reset-initial",
  );
  assert.equal(
    chartViewportAction({ historyKeyChanged: false, chartTypeChanged: false, historyExpanded: true }),
    "preserve",
  );
  assert.equal(
    chartViewportAction({ historyKeyChanged: false, chartTypeChanged: false, historyExpanded: false }),
    "update-last",
  );
});

test("chartHistoryKey stays stable for the same series", () => {
  assert.equal(chartHistoryKey("binance", "BTCUSDT", "1h"), "binance:BTCUSDT:1h");
  assert.equal(chartHistoryKey("binance", "BTCUSDT", "1h"), chartHistoryKey("binance", "BTCUSDT", "1h"));
  assert.equal(chartHistoryKey("binance", "BTC/USDT", "1h", true), "binance:BTC/USDT:1h:loading");
  assert.notEqual(
    chartHistoryKey("binance", "BTCUSDT", "1h"),
    chartHistoryKey("binance", "ETHUSDT", "1h"),
  );
});

test("needsOlderHistory skips covered, exhausted, and empty series", () => {
  assert.equal(needsOlderHistory(100, 50, false), true);
  assert.equal(needsOlderHistory(50, 50, false), false);
  assert.equal(needsOlderHistory(40, 50, false), false);
  assert.equal(needsOlderHistory(100, 50, true), false);
  assert.equal(needsOlderHistory(null, 50, false), false);
});

test("mergeHistoryTarget keeps the earlier requested start", () => {
  assert.equal(mergeHistoryTarget(null, 200), 200);
  assert.equal(mergeHistoryTarget(200, 80), 80);
  assert.equal(mergeHistoryTarget(80, 200), 80);
});
