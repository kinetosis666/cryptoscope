import assert from "node:assert/strict";
import test from "node:test";
import {
  appendDraftPoint,
  distanceToSegment,
  drawingAnchors,
  drawingFromDraft,
  drawingsStorageKey,
  chartBarsTimeKey,
  interpolateTime,
  isDraftComplete,
  moveDrawingAnchor,
  countLoadedBarsBetween,
  dateRangeDurationSeconds,
  dateRangeMeasurement,
  ELLIOTT_IMPULSE_LABELS,
  HEAD_SHOULDERS_LABELS,
  fibExtensionLevels,
  fibExtensionPrice,
  fibRetracementLevels,
  fibRetracementPrice,
  formatDateRangeDuration,
  fibLabelX,
  headShouldersNeckline,
  isEditableKeyboardTarget,
  measureLabelOrigin,
  parseFibFullWidth,
  patternLabelSide,
  patternLabels,
  parseDrawings,
  serializeFibFullWidth,
  visibleFibLabelMask,
  priceRangeDelta,
  priceRangeMeasurement,
  priceRangePercent,
  priceRangeTicks,
  previewDraftPoints,
  removeDrawingById,
  requiredAnchorCount,
  serializeDrawings,
  timeToLogical,
  translateDrawing,
  type ChartDrawing,
  type DrawingDraft,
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

test("parseDrawings still loads previously stored v1 horizontal and trend drawings", () => {
  const stored =
    '[{"id":"h1","type":"horizontal","price":48000},{"id":"t1","type":"trend","start":{"time":100,"price":10},"end":{"time":160,"price":12}}]';
  assert.deepEqual(parseDrawings(stored), [
    { id: "h1", type: "horizontal", price: 48000 },
    { id: "t1", type: "trend", start: { time: 100, price: 10 }, end: { time: 160, price: 12 } },
  ]);
});

test("parseDrawings ignores unknown future drawing types without dropping valid ones", () => {
  const parsed = parseDrawings(
    JSON.stringify([
      { id: "h1", type: "horizontal", price: 48000 },
      { id: "f1", type: "fibonacci", points: [{ time: 100, price: 10 }] },
      { id: "t1", type: "trend", start: { time: 100, price: 10 }, end: { time: 160, price: 12 } },
    ]),
  );
  assert.deepEqual(
    parsed.map((drawing) => drawing.id),
    ["h1", "t1"],
  );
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

const sampleDrawings: ChartDrawing[] = [
  { id: "h1", type: "horizontal", price: 48000 },
  { id: "t1", type: "trend", start: { time: 100, price: 10 }, end: { time: 160, price: 12 } },
  { id: "h2", type: "horizontal", price: 49000 },
];

test("removeDrawingById deletes only the selected horizontal line", () => {
  assert.deepEqual(
    removeDrawingById(sampleDrawings, "h1").map((drawing) => drawing.id),
    ["t1", "h2"],
  );
});

test("removeDrawingById deletes only the selected trend line", () => {
  assert.deepEqual(
    removeDrawingById(sampleDrawings, "t1").map((drawing) => drawing.id),
    ["h1", "h2"],
  );
});

test("removeDrawingById keeps the other drawings and allows a later delete", () => {
  const afterFirst = removeDrawingById(sampleDrawings, "h1");
  assert.deepEqual(
    afterFirst.map((drawing) => drawing.id),
    ["t1", "h2"],
  );
  assert.deepEqual(
    removeDrawingById(afterFirst, "h2").map((drawing) => drawing.id),
    ["t1"],
  );
});

test("removeDrawingById leaves every drawing in place when nothing is selected", () => {
  assert.equal(removeDrawingById(sampleDrawings, null), sampleDrawings);
  assert.deepEqual(
    removeDrawingById(sampleDrawings, null).map((drawing) => drawing.id),
    ["h1", "t1", "h2"],
  );
});

test("current placement tools keep their existing one- and two-anchor counts", () => {
  assert.equal(requiredAnchorCount("cursor"), 0);
  assert.equal(requiredAnchorCount("select"), 0);
  assert.equal(requiredAnchorCount("horizontal"), 1);
  assert.equal(requiredAnchorCount("trend"), 2);
  assert.equal(requiredAnchorCount("fib-retracement"), 2);
  assert.equal(requiredAnchorCount("fib-extension"), 3);
  assert.equal(requiredAnchorCount("date-range"), 2);
  assert.equal(requiredAnchorCount("price-range"), 2);
  assert.equal(requiredAnchorCount("elliott-impulse"), 5);
  assert.equal(requiredAnchorCount("head-shoulders"), 5);
});

test("incomplete multi-point drafts stay unsaved until every anchor is set", () => {
  const first = appendDraftPoint(null, "trend", { time: 100, price: 10 });
  assert.equal(isDraftComplete(first), false);
  assert.equal(drawingFromDraft(first, "t-draft"), null);
  assert.deepEqual(previewDraftPoints(first, { time: 130, price: 11 }), [
    { time: 100, price: 10 },
    { time: 130, price: 11 },
  ]);

  const complete = appendDraftPoint(first, "trend", { time: 160, price: 12 });
  assert.equal(isDraftComplete(complete), true);
  assert.deepEqual(drawingFromDraft(complete, "t-draft"), {
    id: "t-draft",
    type: "trend",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 12 },
  });
});

test("draft helpers can collect two, three, or five anchors without completing early", () => {
  const collect = (count: number): DrawingDraft => {
    let draft: DrawingDraft | null = null;
    for (let index = 0; index < count; index += 1) {
      draft = appendDraftPoint(draft, "trend", { time: 100 + index * 10, price: 10 + index });
    }
    return draft!;
  };

  assert.equal(collect(2).points.length, 2);
  assert.equal(collect(3).points.length, 3);
  assert.equal(collect(5).points.length, 5);
  assert.equal(isDraftComplete(collect(1)), false);
  assert.equal(drawingFromDraft(collect(1), "partial"), null);
});

test("trend anchors can be moved individually or translated together", () => {
  const trend: ChartDrawing = {
    id: "t1",
    type: "trend",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 12 },
  };
  assert.deepEqual(drawingAnchors(trend), [
    { time: 100, price: 10 },
    { time: 160, price: 12 },
  ]);
  assert.deepEqual(moveDrawingAnchor(trend, 0, { time: 110, price: 11 }), {
    id: "t1",
    type: "trend",
    start: { time: 110, price: 11 },
    end: { time: 160, price: 12 },
  });
  assert.deepEqual(translateDrawing(trend, 20, 1.5), {
    id: "t1",
    type: "trend",
    start: { time: 120, price: 11.5 },
    end: { time: 180, price: 13.5 },
  });
});

test("fibonacci retracement levels use the planned start and end formula", () => {
  assert.equal(fibRetracementPrice(100, 200, 0), 200);
  assert.equal(fibRetracementPrice(100, 200, 1), 100);
  assert.equal(fibRetracementPrice(100, 200, 0.5), 150);
  assert.equal(fibRetracementPrice(100, 200, 0.618), 138.2);
  assert.deepEqual(
    fibRetracementLevels({ time: 1, price: 100 }, { time: 2, price: 200 }).map((item) => item.level),
    [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1],
  );
});

test("fibonacci retracement supports upward and downward moves", () => {
  const up = fibRetracementLevels({ time: 1, price: 100 }, { time: 2, price: 200 });
  const down = fibRetracementLevels({ time: 1, price: 200 }, { time: 2, price: 100 });
  assert.equal(up[0]?.price, 200);
  assert.equal(up[up.length - 1]?.price, 100);
  assert.equal(down[0]?.price, 100);
  assert.equal(down[down.length - 1]?.price, 200);
  assert.equal(up.find((item) => item.level === 0.5)?.price, 150);
  assert.equal(down.find((item) => item.level === 0.5)?.price, 150);
});

test("trend-based fibonacci extension projects from the third anchor", () => {
  assert.equal(fibExtensionPrice(100, 200, 150, 0), 150);
  assert.equal(fibExtensionPrice(100, 200, 150, 1), 250);
  assert.equal(fibExtensionPrice(100, 200, 150, 1.618), 311.8);
  assert.deepEqual(
    fibExtensionLevels(
      { time: 1, price: 100 },
      { time: 2, price: 200 },
      { time: 3, price: 150 },
    ).map((item) => item.level),
    [0, 0.618, 1, 1.272, 1.618, 2, 2.618],
  );
});

test("fibonacci extension supports positive and negative impulse moves", () => {
  const up = fibExtensionLevels(
    { time: 1, price: 100 },
    { time: 2, price: 200 },
    { time: 3, price: 160 },
  );
  const down = fibExtensionLevels(
    { time: 1, price: 200 },
    { time: 2, price: 100 },
    { time: 3, price: 140 },
  );
  assert.equal(up.find((item) => item.level === 0)?.price, 160);
  assert.equal(up.find((item) => item.level === 1)?.price, 260);
  assert.equal(down.find((item) => item.level === 0)?.price, 140);
  assert.equal(down.find((item) => item.level === 1)?.price, 40);
});

test("parseDrawings stores and restores fibonacci drawings", () => {
  const drawings: ChartDrawing[] = [
    {
      id: "fr1",
      type: "fib-retracement",
      start: { time: 100, price: 10 },
      end: { time: 160, price: 20 },
    },
    {
      id: "fe1",
      type: "fib-extension",
      start: { time: 100, price: 10 },
      end: { time: 160, price: 20 },
      projection: { time: 180, price: 16 },
    },
  ];
  assert.deepEqual(parseDrawings(serializeDrawings(drawings)), drawings);
});

test("parseDrawings rejects invalid or incomplete fibonacci drawings", () => {
  const parsed = parseDrawings(
    JSON.stringify([
      { id: "fr-bad", type: "fib-retracement", start: { time: 100, price: 10 } },
      { id: "fe-bad", type: "fib-extension", start: { time: 100, price: 10 }, end: { time: 160, price: 20 } },
      {
        id: "fe-ok",
        type: "fib-extension",
        start: { time: 100, price: 10 },
        end: { time: 160, price: 20 },
        projection: { time: 180, price: 16 },
      },
    ]),
  );
  assert.deepEqual(
    parsed.map((drawing) => drawing.id),
    ["fe-ok"],
  );
});

test("fibonacci drafts stay incomplete until every required anchor is set", () => {
  const retraceStart = appendDraftPoint(null, "fib-retracement", { time: 100, price: 10 });
  assert.equal(drawingFromDraft(retraceStart, "fr"), null);
  const retrace = appendDraftPoint(retraceStart, "fib-retracement", { time: 160, price: 20 });
  assert.deepEqual(drawingFromDraft(retrace, "fr"), {
    id: "fr",
    type: "fib-retracement",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 20 },
  });

  let extension = appendDraftPoint(null, "fib-extension", { time: 100, price: 10 });
  extension = appendDraftPoint(extension, "fib-extension", { time: 160, price: 20 });
  assert.equal(isDraftComplete(extension), false);
  assert.equal(drawingFromDraft(extension, "fe"), null);
  extension = appendDraftPoint(extension, "fib-extension", { time: 180, price: 16 });
  assert.deepEqual(drawingFromDraft(extension, "fe"), {
    id: "fe",
    type: "fib-extension",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 20 },
    projection: { time: 180, price: 16 },
  });
});

test("fibonacci anchors can be moved, translated, and deleted", () => {
  const retrace: ChartDrawing = {
    id: "fr1",
    type: "fib-retracement",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 20 },
  };
  const extension: ChartDrawing = {
    id: "fe1",
    type: "fib-extension",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 20 },
    projection: { time: 180, price: 16 },
  };
  assert.deepEqual(drawingAnchors(extension), [
    { time: 100, price: 10 },
    { time: 160, price: 20 },
    { time: 180, price: 16 },
  ]);
  assert.deepEqual(moveDrawingAnchor(retrace, 1, { time: 170, price: 22 }), {
    id: "fr1",
    type: "fib-retracement",
    start: { time: 100, price: 10 },
    end: { time: 170, price: 22 },
  });
  assert.deepEqual(moveDrawingAnchor(extension, 2, { time: 190, price: 15 }), {
    id: "fe1",
    type: "fib-extension",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 20 },
    projection: { time: 190, price: 15 },
  });
  assert.deepEqual(translateDrawing(extension, 10, -1), {
    id: "fe1",
    type: "fib-extension",
    start: { time: 110, price: 9 },
    end: { time: 170, price: 19 },
    projection: { time: 190, price: 15 },
  });
  assert.deepEqual(
    removeDrawingById([retrace, extension], "fr1").map((drawing) => drawing.id),
    ["fe1"],
  );
});

test("date range duration uses the actual anchor times", () => {
  assert.equal(dateRangeDurationSeconds({ time: 100, price: 1 }, { time: 100 + 90061, price: 2 }), 90061);
  assert.equal(formatDateRangeDuration(90061), "1d 1h 1m");
  assert.equal(formatDateRangeDuration(7200), "2h");
  assert.equal(formatDateRangeDuration(90), "1m 30s");
  assert.equal(formatDateRangeDuration(0), "0s");
});

test("date range counts only actually loaded candles and ignores gaps", () => {
  const gapped: OhlcvBar[] = [
    { time: 100, open: 1, high: 1, low: 1, close: 1, volume: 1 },
    { time: 160, open: 1, high: 1, low: 1, close: 1, volume: 1 },
    { time: 280, open: 1, high: 1, low: 1, close: 1, volume: 1 },
  ];
  assert.equal(countLoadedBarsBetween(gapped, 100, 280), 3);
  assert.equal(countLoadedBarsBetween(gapped, 160, 160), 1);
  assert.equal(countLoadedBarsBetween(gapped, 170, 270), 0);
  assert.deepEqual(dateRangeMeasurement({ time: 280, price: 2 }, { time: 100, price: 1 }, gapped), {
    durationSeconds: 180,
    durationLabel: "3m",
    barCount: 3,
  });
});

test("price range reports absolute and percent change from the first anchor", () => {
  assert.equal(priceRangeDelta(100, 125), 25);
  assert.equal(priceRangeDelta(125, 100), -25);
  assert.equal(priceRangePercent(100, 125), 25);
  assert.equal(priceRangePercent(200, 150), -25);
  assert.equal(priceRangePercent(0, 10), null);
});

test("price range ticks appear only for a reliable tick size", () => {
  assert.equal(priceRangeTicks(1.25, 0.25), 5);
  assert.equal(priceRangeTicks(-0.5, 0.1), -5);
  assert.equal(priceRangeTicks(10, null), null);
  assert.equal(priceRangeTicks(10, 0), null);
  assert.equal(priceRangeTicks(10, -0.01), null);
  assert.deepEqual(priceRangeMeasurement({ time: 1, price: 100 }, { time: 2, price: 110 }, 0.5), {
    delta: 10,
    percent: 10,
    ticks: 20,
  });
  assert.equal(priceRangeMeasurement({ time: 1, price: 100 }, { time: 2, price: 90 }).ticks, null);
});

test("price range values update when anchors change", () => {
  const start = { time: 100, price: 50 };
  const first = priceRangeMeasurement(start, { time: 160, price: 55 });
  const moved = priceRangeMeasurement(start, { time: 160, price: 40 });
  assert.equal(first.delta, 5);
  assert.equal(first.percent, 10);
  assert.equal(moved.delta, -10);
  assert.equal(moved.percent, -20);
});

test("parseDrawings stores and restores measure drawings", () => {
  const drawings: ChartDrawing[] = [
    {
      id: "dr1",
      type: "date-range",
      start: { time: 100, price: 10 },
      end: { time: 160, price: 12 },
    },
    {
      id: "pr1",
      type: "price-range",
      start: { time: 100, price: 10 },
      end: { time: 160, price: 12 },
    },
  ];
  assert.deepEqual(parseDrawings(serializeDrawings(drawings)), drawings);
});

test("parseDrawings rejects invalid or incomplete measure drawings", () => {
  const parsed = parseDrawings(
    JSON.stringify([
      { id: "dr-bad", type: "date-range", start: { time: 100, price: 10 } },
      { id: "pr-bad", type: "price-range", end: { time: 160, price: 12 } },
      {
        id: "dr-ok",
        type: "date-range",
        start: { time: 100, price: 10 },
        end: { time: 160, price: 12 },
      },
    ]),
  );
  assert.deepEqual(
    parsed.map((drawing) => drawing.id),
    ["dr-ok"],
  );
});

test("measure drafts stay incomplete until both anchors are set", () => {
  const first = appendDraftPoint(null, "date-range", { time: 100, price: 10 });
  assert.equal(drawingFromDraft(first, "dr"), null);
  const complete = appendDraftPoint(first, "date-range", { time: 160, price: 12 });
  assert.deepEqual(drawingFromDraft(complete, "dr"), {
    id: "dr",
    type: "date-range",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 12 },
  });
  const priceFirst = appendDraftPoint(null, "price-range", { time: 100, price: 10 });
  assert.equal(isDraftComplete(priceFirst), false);
  assert.deepEqual(drawingFromDraft(appendDraftPoint(priceFirst, "price-range", { time: 160, price: 8 }), "pr"), {
    id: "pr",
    type: "price-range",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 8 },
  });
});

test("measure anchors can be moved, translated, and deleted", () => {
  const dateRange: ChartDrawing = {
    id: "dr1",
    type: "date-range",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 12 },
  };
  const priceRange: ChartDrawing = {
    id: "pr1",
    type: "price-range",
    start: { time: 100, price: 10 },
    end: { time: 160, price: 12 },
  };
  assert.deepEqual(drawingAnchors(priceRange), [
    { time: 100, price: 10 },
    { time: 160, price: 12 },
  ]);
  assert.deepEqual(moveDrawingAnchor(dateRange, 1, { time: 180, price: 14 }), {
    id: "dr1",
    type: "date-range",
    start: { time: 100, price: 10 },
    end: { time: 180, price: 14 },
  });
  assert.deepEqual(translateDrawing(priceRange, 10, -1), {
    id: "pr1",
    type: "price-range",
    start: { time: 110, price: 9 },
    end: { time: 170, price: 11 },
  });
  assert.deepEqual(
    removeDrawingById([dateRange, priceRange], "dr1").map((drawing) => drawing.id),
    ["pr1"],
  );
});

const elliottPoints = [
  { time: 100, price: 10 },
  { time: 120, price: 14 },
  { time: 140, price: 12 },
  { time: 160, price: 18 },
  { time: 180, price: 15 },
];

const headShouldersPoints = [
  { time: 100, price: 16 },
  { time: 120, price: 12 },
  { time: 140, price: 20 },
  { time: 170, price: 13 },
  { time: 190, price: 16 },
];

test("pattern labels keep Elliott numbering and head-and-shoulders order", () => {
  assert.deepEqual([...patternLabels("elliott-impulse")], ["1", "2", "3", "4", "5"]);
  assert.deepEqual([...ELLIOTT_IMPULSE_LABELS], ["1", "2", "3", "4", "5"]);
  assert.deepEqual([...patternLabels("head-shoulders")], ["LS", "LT", "H", "RT", "RS"]);
  assert.deepEqual([...HEAD_SHOULDERS_LABELS], ["LS", "LT", "H", "RT", "RS"]);
});

test("head and shoulders neckline connects the two troughs even when they slope", () => {
  assert.deepEqual(headShouldersNeckline(headShouldersPoints), {
    start: { time: 120, price: 12 },
    end: { time: 170, price: 13 },
  });
  assert.equal(headShouldersNeckline(headShouldersPoints.slice(0, 3)), null);
});

test("parseDrawings stores and restores pattern drawings", () => {
  const drawings: ChartDrawing[] = [
    { id: "ew1", type: "elliott-impulse", points: elliottPoints },
    { id: "hs1", type: "head-shoulders", points: headShouldersPoints },
  ];
  assert.deepEqual(parseDrawings(serializeDrawings(drawings)), drawings);
});

test("parseDrawings rejects invalid or incomplete pattern drawings", () => {
  const parsed = parseDrawings(
    JSON.stringify([
      { id: "ew-bad", type: "elliott-impulse", points: elliottPoints.slice(0, 4) },
      { id: "hs-bad", type: "head-shoulders", points: [{ time: 100, price: 16 }] },
      { id: "ew-ok", type: "elliott-impulse", points: elliottPoints },
    ]),
  );
  assert.deepEqual(
    parsed.map((drawing) => drawing.id),
    ["ew-ok"],
  );
});

test("pattern drafts stay incomplete until all five anchors are set", () => {
  let elliott = appendDraftPoint(null, "elliott-impulse", elliottPoints[0]!);
  for (const point of elliottPoints.slice(1, 4)) {
    elliott = appendDraftPoint(elliott, "elliott-impulse", point);
  }
  assert.equal(isDraftComplete(elliott), false);
  assert.equal(drawingFromDraft(elliott, "ew"), null);
  elliott = appendDraftPoint(elliott, "elliott-impulse", elliottPoints[4]!);
  assert.deepEqual(drawingFromDraft(elliott, "ew"), {
    id: "ew",
    type: "elliott-impulse",
    points: elliottPoints,
  });

  let shoulders = appendDraftPoint(null, "head-shoulders", headShouldersPoints[0]!);
  for (const point of headShouldersPoints.slice(1, 4)) {
    shoulders = appendDraftPoint(shoulders, "head-shoulders", point);
  }
  assert.equal(drawingFromDraft(shoulders, "hs"), null);
  shoulders = appendDraftPoint(shoulders, "head-shoulders", headShouldersPoints[4]!);
  assert.deepEqual(drawingAnchors(drawingFromDraft(shoulders, "hs")!), headShouldersPoints);
});

test("pattern anchors can be moved, translated, and deleted", () => {
  const elliott: ChartDrawing = { id: "ew1", type: "elliott-impulse", points: elliottPoints };
  const shoulders: ChartDrawing = { id: "hs1", type: "head-shoulders", points: headShouldersPoints };
  assert.deepEqual(drawingAnchors(elliott), elliottPoints);
  assert.deepEqual(moveDrawingAnchor(elliott, 2, { time: 145, price: 11 }), {
    id: "ew1",
    type: "elliott-impulse",
    points: [
      { time: 100, price: 10 },
      { time: 120, price: 14 },
      { time: 145, price: 11 },
      { time: 160, price: 18 },
      { time: 180, price: 15 },
    ],
  });
  assert.deepEqual(translateDrawing(shoulders, 10, -1), {
    id: "hs1",
    type: "head-shoulders",
    points: [
      { time: 110, price: 15 },
      { time: 130, price: 11 },
      { time: 150, price: 19 },
      { time: 180, price: 12 },
      { time: 200, price: 15 },
    ],
  });
  assert.deepEqual(
    removeDrawingById([elliott, shoulders], "ew1").map((drawing) => drawing.id),
    ["hs1"],
  );
});

test("fib labels stay readable for tight spans and hide colliding levels", () => {
  assert.equal(fibLabelX(100, 280, 70, 800), 104);
  assert.equal(fibLabelX(100, 130, 70, 800), 134);
  assert.equal(fibLabelX(740, 770, 70, 800), 666);
  assert.deepEqual(visibleFibLabelMask([10, 40, 70]), [true, true, true]);
  assert.deepEqual(visibleFibLabelMask([10, 16, 22, 28]), [true, false, false, true]);
});

test("measure labels stay inside the pane and move below the box near the top", () => {
  assert.deepEqual(measureLabelOrigin(40, 80, 120, 90, 400, 300), { x: 44, y: 76 });
  assert.deepEqual(measureLabelOrigin(40, 8, 30, 90, 400, 300), { x: 44, y: 44 });
  assert.deepEqual(measureLabelOrigin(360, 80, 120, 90, 400, 300), { x: 306, y: 76 });
});

test("pattern labels sit above peaks and below troughs", () => {
  const wave = [
    { x: 10, y: 80 },
    { x: 30, y: 20 },
    { x: 50, y: 50 },
    { x: 70, y: 10 },
    { x: 90, y: 40 },
  ];
  assert.equal(patternLabelSide(wave, 0), "below");
  assert.equal(patternLabelSide(wave, 1), "above");
  assert.equal(patternLabelSide(wave, 2), "below");
  assert.equal(patternLabelSide(wave, 3), "above");
  assert.equal(patternLabelSide(wave, 4), "below");
});

test("fib full-width preference stays optional and drawings keep the v1 format", () => {
  assert.equal(parseFibFullWidth(null), false);
  assert.equal(parseFibFullWidth("0"), false);
  assert.equal(parseFibFullWidth("1"), true);
  assert.equal(serializeFibFullWidth(false), "0");
  assert.equal(serializeFibFullWidth(true), "1");
  const drawings: ChartDrawing[] = [
    {
      id: "f1",
      type: "fib-retracement",
      start: { time: 100, price: 10 },
      end: { time: 160, price: 20 },
    },
  ];
  assert.deepEqual(parseDrawings(serializeDrawings(drawings)), drawings);
});

test("drawing shortcuts ignore key events from editable fields", () => {
  assert.equal(isEditableKeyboardTarget(null), false);
  assert.equal(isEditableKeyboardTarget({ tagName: "INPUT" } as unknown as EventTarget), true);
  assert.equal(isEditableKeyboardTarget({ tagName: "TEXTAREA" } as unknown as EventTarget), true);
  assert.equal(isEditableKeyboardTarget({ tagName: "DIV" } as unknown as EventTarget), false);
});

test("horizontal drawings keep price-only anchors and ignore time shifts", () => {
  const horizontal: ChartDrawing = { id: "h1", type: "horizontal", price: 48000 };
  assert.deepEqual(drawingAnchors(horizontal), []);
  assert.deepEqual(translateDrawing(horizontal, 50, -25), {
    id: "h1",
    type: "horizontal",
    price: 47975,
  });
  assert.deepEqual(moveDrawingAnchor(horizontal, 0, { time: 160, price: 48100 }), {
    id: "h1",
    type: "horizontal",
    price: 48100,
  });
});
