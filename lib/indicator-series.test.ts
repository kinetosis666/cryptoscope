import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateEnabledIndicators,
  findIndicatorSeries,
  nextIndicatorSeries,
  type IndicatorSeriesState,
} from "./indicator-series.ts";
import {
  resolveIndicatorParams,
  type IndicatorParamOverrides,
} from "./indicator-engine.ts";
import {
  calculateAtr,
  calculateBollingerBands,
  calculateEma,
  calculateMacd,
  calculateRsi,
  calculateSma,
  calculateStochasticRsi,
  DEFAULT_ENABLED_INDICATORS,
  type EnabledIndicators,
} from "./indicators.ts";
import type { OhlcvBar } from "./market-data.ts";

function barsFromCloses(closes: number[], startTime = 1_700_000_000, step = 60): OhlcvBar[] {
  return closes.map((close, index) => ({
    time: startTime + index * step,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  }));
}

function referenceSeries(
  bars: OhlcvBar[],
  enabled: EnabledIndicators,
  paramOverrides?: IndicatorParamOverrides,
) {
  return calculateEnabledIndicators(bars, enabled, resolveIndicatorParams(paramOverrides));
}

function assertMatchesReference(
  bars: OhlcvBar[],
  enabled: EnabledIndicators,
  state: IndicatorSeriesState | null,
  seriesKey: string,
  paramOverrides?: IndicatorParamOverrides,
) {
  const params = resolveIndicatorParams(paramOverrides);
  const next = nextIndicatorSeries(state, bars, enabled, seriesKey, paramOverrides);
  assert.deepEqual(next.series, referenceSeries(bars, enabled, paramOverrides));
  assert.deepEqual(
    next.series.overlays.sma20,
    enabled.sma20 ? calculateSma(bars, params.sma20.period) : [],
  );
  assert.deepEqual(
    next.series.overlays.ema20,
    enabled.ema20 ? calculateEma(bars, params.ema20.period) : [],
  );
  assert.deepEqual(
    next.series.overlays.ema50,
    enabled.ema50 ? calculateEma(bars, params.ema50.period) : [],
  );
  assert.deepEqual(next.series.rsi, enabled.rsi ? calculateRsi(bars, params.rsi.period) : []);
  assert.deepEqual(
    next.series.macd,
    enabled.macd
      ? calculateMacd(bars, params.macd.fast, params.macd.slow, params.macd.signal)
      : next.series.macd,
  );
  assert.deepEqual(
    next.series.bbands,
    enabled.bbands
      ? calculateBollingerBands(bars, params.bbands.period, params.bbands.deviation)
      : next.series.bbands,
  );
  assert.deepEqual(
    next.series.atr,
    enabled.atr ? calculateAtr(bars, params.atr.period) : next.series.atr,
  );
  assert.deepEqual(
    next.series.stochrsi,
    enabled.stochrsi
      ? calculateStochasticRsi(
          bars,
          params.stochrsi.rsiPeriod,
          params.stochrsi.stochPeriod,
          params.stochrsi.k,
          params.stochrsi.d,
        )
      : next.series.stochrsi,
  );
  return next;
}

const closes = Array.from({ length: 80 }, (_, index) => 100 + Math.sin(index / 4) * 8 + index * 0.15);
const bars = barsFromCloses(closes);

test("each indicator can be calculated alone and stays empty when disabled", () => {
  const only = (id: keyof EnabledIndicators): EnabledIndicators => ({
    sma20: false,
    ema20: false,
    ema50: false,
    rsi: false,
    macd: false,
    bbands: false,
    atr: false,
    stochrsi: false,
    [id]: true,
  });

  for (const id of ["sma20", "ema20", "ema50", "rsi", "macd", "bbands", "atr", "stochrsi"] as const) {
    const enabled = only(id);
    const series = calculateEnabledIndicators(bars, enabled);
    assert.equal(series.overlays.sma20.length > 0, id === "sma20");
    assert.equal(series.overlays.ema20.length > 0, id === "ema20");
    assert.equal(series.overlays.ema50.length > 0, id === "ema50");
    assert.equal(series.rsi.length > 0, id === "rsi");
    assert.equal(series.macd.macd.length > 0, id === "macd");
    assert.equal(series.bbands.middle.length > 0, id === "bbands");
    assert.equal(series.atr.length > 0, id === "atr");
    assert.equal(series.stochrsi.k.length > 0, id === "stochrsi");
    assertMatchesReference(bars, enabled, null, "binance:BTCUSDT:1h:0");
  }

  const none = only("sma20");
  none.sma20 = false;
  const empty = calculateEnabledIndicators(bars, none);
  assert.deepEqual(empty.overlays.sma20, []);
  assert.deepEqual(empty.rsi, []);
  assert.deepEqual(empty.macd.macd, []);
});

test("repeated updates of the same candle match the full calculation without advancing history", () => {
  const first = assertMatchesReference(bars, DEFAULT_ENABLED_INDICATORS, null, "binance:BTCUSDT:1h:0");
  const updated = bars.map((bar, index) =>
    index === bars.length - 1 ? { ...bar, close: bar.close + 3, high: bar.high + 3 } : bar,
  );
  const second = assertMatchesReference(
    updated,
    DEFAULT_ENABLED_INDICATORS,
    first.state,
    "binance:BTCUSDT:1h:0",
  );
  const repeated = assertMatchesReference(
    updated,
    DEFAULT_ENABLED_INDICATORS,
    second.state,
    "binance:BTCUSDT:1h:0",
  );

  assert.equal(second.state, first.state);
  assert.equal(repeated.state, second.state);
  assert.equal(
    repeated.series.overlays.sma20[repeated.series.overlays.sma20.length - 1]?.value,
    calculateSma(updated, 20).at(-1)?.value,
  );
});

test("a new candle finalizes the previous candle and matches the full calculation", () => {
  const first = nextIndicatorSeries(null, bars, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const nextBars = [
    ...bars,
    {
      time: bars[bars.length - 1].time + 60,
      open: 120,
      high: 121,
      low: 119,
      close: 120.5,
      volume: 2,
    },
  ];
  const after = assertMatchesReference(
    nextBars,
    DEFAULT_ENABLED_INDICATORS,
    first.state,
    "binance:BTCUSDT:1h:0",
  );
  assert.notEqual(after.state, first.state);
  assert.equal(
    after.series.rsi[after.series.rsi.length - 2]?.value,
    calculateRsi(nextBars).at(-2)?.value,
  );
});

test("pair and timeframe changes rebuild indicator state", () => {
  const first = nextIndicatorSeries(null, bars, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const otherPair = assertMatchesReference(
    bars,
    DEFAULT_ENABLED_INDICATORS,
    first.state,
    "binance:ETHUSDT:1h:0",
  );
  const otherTimeframeBars = barsFromCloses(closes, 1_700_000_000, 900);
  const otherTimeframe = assertMatchesReference(
    otherTimeframeBars,
    DEFAULT_ENABLED_INDICATORS,
    otherPair.state,
    "binance:ETHUSDT:15m:0",
  );

  assert.notEqual(otherPair.state, first.state);
  assert.notEqual(otherTimeframe.state, otherPair.state);
  assert.equal(otherTimeframe.series.overlays.ema20[0]?.time, otherTimeframeBars[19]?.time);
});

test("enabling an indicator after a live update shows the full historical series", () => {
  const disabled: EnabledIndicators = {
    sma20: false,
    ema20: true,
    ema50: false,
    rsi: false,
    macd: true,
    bbands: false,
    atr: false,
    stochrsi: false,
  };
  const first = nextIndicatorSeries(null, bars, disabled, "kraken:ETHUSDT:1h:0");
  assert.deepEqual(first.series.overlays.sma20, []);
  assert.deepEqual(first.series.rsi, []);

  const enabled = { ...disabled, sma20: true, rsi: true };
  const after = assertMatchesReference(bars, enabled, first.state, "kraken:ETHUSDT:1h:0");
  assert.notEqual(after.state, first.state);
  assert.ok(after.series.overlays.sma20.length > 0);
  assert.ok(after.series.rsi.length > 0);
});

test("empty bars reuse indicator state for the same series key", () => {
  const first = nextIndicatorSeries(null, [], DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const second = nextIndicatorSeries(first.state, [], DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  assert.equal(second.state, first.state);
  assert.deepEqual(second.series.overlays.sma20, []);
  assert.deepEqual(second.series.rsi, []);
});

test("default parameters keep the historical reference series", () => {
  const next = assertMatchesReference(bars, DEFAULT_ENABLED_INDICATORS, null, "binance:BTCUSDT:1h:0");
  assert.deepEqual(next.series.overlays.sma20, calculateSma(bars, 20));
  assert.deepEqual(next.series.rsi, calculateRsi(bars, 14));
  assert.deepEqual(next.series.macd, calculateMacd(bars, 12, 26, 9));
});

test("changed parameters rebuild cache state and match the reference calculation", () => {
  const first = nextIndicatorSeries(null, bars, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const overrides = {
    sma20: { period: 10 },
    rsi: { period: 7 },
    macd: { fast: 8, slow: 17, signal: 5 },
  };
  const after = assertMatchesReference(
    bars,
    DEFAULT_ENABLED_INDICATORS,
    first.state,
    "binance:BTCUSDT:1h:0",
    overrides,
  );
  assert.notEqual(after.state, first.state);
  assert.notEqual(after.state.paramsKey, first.state.paramsKey);
  assert.equal(after.series.overlays.sma20[0]?.time, bars[9]?.time);
  assert.equal(after.series.rsi[0]?.time, bars[7]?.time);

  const updated = bars.map((bar, index) =>
    index === bars.length - 1 ? { ...bar, close: bar.close + 2, high: bar.high + 2 } : bar,
  );
  const live = assertMatchesReference(
    updated,
    DEFAULT_ENABLED_INDICATORS,
    after.state,
    "binance:BTCUSDT:1h:0",
    overrides,
  );
  assert.equal(live.state, after.state);
});

test("history revision changes rebuild indicator state", () => {
  const first = nextIndicatorSeries(null, bars, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const rebuilt = assertMatchesReference(
    bars,
    DEFAULT_ENABLED_INDICATORS,
    first.state,
    "binance:BTCUSDT:1h:1",
  );
  assert.notEqual(rebuilt.state, first.state);
});

test("result series keep unique ids for overlays, RSI, and MACD outputs", () => {
  const series = calculateEnabledIndicators(bars, DEFAULT_ENABLED_INDICATORS);
  const ids = series.series.map((item) => item.id);
  assert.deepEqual(ids, [
    "sma20:sma",
    "ema20:ema",
    "ema50:ema",
    "rsi:rsi",
    "macd:macd",
    "macd:signal",
    "macd:histogram",
  ]);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(findIndicatorSeries(series, "rsi", "rsi")?.kind, "line");
  assert.equal(findIndicatorSeries(series, "macd", "histogram")?.kind, "histogram");
  assert.deepEqual(findIndicatorSeries(series, "sma20", "sma")?.points, series.overlays.sma20);
});

test("RSI pane exposes reference lines and MACD keeps line, signal, and histogram", () => {
  const series = calculateEnabledIndicators(bars, DEFAULT_ENABLED_INDICATORS);
  const rsiPane = series.panes.find((pane) => pane.indicatorId === "rsi");
  const macdPane = series.panes.find((pane) => pane.indicatorId === "macd");

  assert.deepEqual(
    rsiPane?.referenceLines.map((line) => line.price),
    [70, 30],
  );
  assert.deepEqual(rsiPane?.scale, { min: 0, max: 100 });
  assert.deepEqual(rsiPane?.series[0]?.points, calculateRsi(bars, 14));
  assert.deepEqual(
    macdPane?.series.map((item) => item.outputId),
    ["macd", "signal", "histogram"],
  );
  assert.deepEqual(macdPane?.series[0]?.points, calculateMacd(bars).macd);
  assert.deepEqual(macdPane?.series[1]?.points, calculateMacd(bars).signal);
  assert.deepEqual(macdPane?.series[2]?.points, calculateMacd(bars).histogram);
});

test("disabled pane indicators omit their result series", () => {
  const enabled = { ...DEFAULT_ENABLED_INDICATORS, rsi: false, macd: false, atr: false, stochrsi: false };
  const series = calculateEnabledIndicators(bars, enabled);
  assert.equal(series.panes.length, 0);
  assert.equal(findIndicatorSeries(series, "rsi", "rsi"), undefined);
  assert.equal(findIndicatorSeries(series, "macd", "macd"), undefined);
  assert.ok(findIndicatorSeries(series, "sma20", "sma"));
});

test("live pane updates stay aligned with the reference calculation", () => {
  const first = nextIndicatorSeries(null, bars, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const updated = bars.map((bar, index) =>
    index === bars.length - 1 ? { ...bar, close: bar.close + 4, high: bar.high + 4 } : bar,
  );
  const live = nextIndicatorSeries(first.state, updated, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const repeated = nextIndicatorSeries(live.state, updated, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  assert.equal(live.state, first.state);
  assert.equal(repeated.state, live.state);
  assert.deepEqual(findIndicatorSeries(repeated.series, "rsi", "rsi")?.points, calculateRsi(updated, 14));
  assert.deepEqual(findIndicatorSeries(repeated.series, "macd", "macd")?.points, calculateMacd(updated).macd);
  assert.deepEqual(
    findIndicatorSeries(repeated.series, "macd", "histogram")?.points,
    calculateMacd(updated).histogram,
  );

  const nextBars = [
    ...updated,
    {
      time: updated[updated.length - 1].time + 60,
      open: 121,
      high: 122,
      low: 120,
      close: 121.5,
      volume: 2,
    },
  ];
  const after = nextIndicatorSeries(repeated.state, nextBars, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  assert.notEqual(after.state, repeated.state);
  assert.deepEqual(findIndicatorSeries(after.series, "rsi", "rsi")?.points, calculateRsi(nextBars, 14));
  assert.deepEqual(findIndicatorSeries(after.series, "macd", "signal")?.points, calculateMacd(nextBars).signal);
});

test("new indicators keep unique series ids and pane metadata", () => {
  const enabled = {
    ...DEFAULT_ENABLED_INDICATORS,
    bbands: true,
    atr: true,
    stochrsi: true,
  };
  const series = calculateEnabledIndicators(bars, enabled);
  const ids = series.series.map((item) => item.id);
  assert.deepEqual(
    ids.filter((id) => id.startsWith("bbands:") || id.startsWith("atr:") || id.startsWith("stochrsi:")),
    ["bbands:middle", "bbands:upper", "bbands:lower", "atr:atr", "stochrsi:k", "stochrsi:d"],
  );
  assert.equal(new Set(ids).size, ids.length);

  const atrPane = series.panes.find((pane) => pane.indicatorId === "atr");
  const stochPane = series.panes.find((pane) => pane.indicatorId === "stochrsi");
  assert.equal(atrPane?.scale, undefined);
  assert.deepEqual(stochPane?.scale, { min: 0, max: 100 });
  assert.deepEqual(
    stochPane?.referenceLines.map((line) => line.price),
    [80, 20],
  );
  assert.deepEqual(findIndicatorSeries(series, "bbands", "middle")?.points, calculateBollingerBands(bars).middle);
  assert.deepEqual(findIndicatorSeries(series, "atr", "atr")?.points, calculateAtr(bars, 14));
  assert.deepEqual(findIndicatorSeries(series, "stochrsi", "k")?.points, calculateStochasticRsi(bars).k);
});

test("disabled new indicators stay empty and enabling them fills history", () => {
  const disabled = calculateEnabledIndicators(bars, DEFAULT_ENABLED_INDICATORS);
  assert.deepEqual(disabled.bbands.middle, []);
  assert.deepEqual(disabled.atr, []);
  assert.deepEqual(disabled.stochrsi.k, []);

  const enabled = { ...DEFAULT_ENABLED_INDICATORS, bbands: true, atr: true, stochrsi: true };
  const first = nextIndicatorSeries(null, bars, DEFAULT_ENABLED_INDICATORS, "binance:BTCUSDT:1h:0");
  const after = assertMatchesReference(bars, enabled, first.state, "binance:BTCUSDT:1h:0");
  assert.notEqual(after.state, first.state);
  assert.ok(after.series.bbands.upper.length > 0);
  assert.ok(after.series.atr.length > 0);
  assert.ok(after.series.stochrsi.d.length > 0);
});

test("new indicator parameter changes rebuild cache and live updates stay aligned", () => {
  const enabled = { ...DEFAULT_ENABLED_INDICATORS, bbands: true, atr: true, stochrsi: true };
  const first = nextIndicatorSeries(null, bars, enabled, "binance:BTCUSDT:1h:0");
  const overrides = {
    bbands: { period: 10, deviation: 1.5 },
    atr: { period: 7 },
    stochrsi: { rsiPeriod: 7, stochPeriod: 7, k: 2, d: 2 },
  };
  const after = assertMatchesReference(bars, enabled, first.state, "binance:BTCUSDT:1h:0", overrides);
  assert.notEqual(after.state, first.state);
  assert.equal(after.series.bbands.middle[0]?.time, bars[9]?.time);
  assert.equal(after.series.atr[0]?.time, bars[6]?.time);

  const updated = bars.map((bar, index) =>
    index === bars.length - 1 ? { ...bar, close: bar.close + 3, high: bar.high + 3 } : bar,
  );
  const live = assertMatchesReference(updated, enabled, after.state, "binance:BTCUSDT:1h:0", overrides);
  const repeated = assertMatchesReference(updated, enabled, live.state, "binance:BTCUSDT:1h:0", overrides);
  assert.equal(live.state, after.state);
  assert.equal(repeated.state, live.state);

  const nextBars = [
    ...updated,
    {
      time: updated[updated.length - 1].time + 60,
      open: 121,
      high: 123,
      low: 120,
      close: 122,
      volume: 2,
    },
  ];
  const next = assertMatchesReference(nextBars, enabled, repeated.state, "binance:BTCUSDT:1h:0", overrides);
  assert.notEqual(next.state, repeated.state);
  for (const point of [
    ...next.series.bbands.middle,
    ...next.series.bbands.upper,
    ...next.series.bbands.lower,
    ...next.series.atr,
    ...next.series.stochrsi.k,
    ...next.series.stochrsi.d,
  ]) {
    assert.equal(Number.isFinite(point.value), true);
  }
});

test("incremental Bollinger, ATR, and Stochastic RSI match the full calculation on live updates", () => {
  const enabled = {
    ...DEFAULT_ENABLED_INDICATORS,
    rsi: false,
    bbands: true,
    atr: true,
    stochrsi: true,
  };
  const first = assertMatchesReference(bars, enabled, null, "binance:BTCUSDT:1h:0");
  const updated = bars.map((bar, index) =>
    index === bars.length - 1
      ? { ...bar, close: bar.close + 2.5, high: bar.high + 3, low: bar.low - 1 }
      : bar,
  );
  const live = assertMatchesReference(updated, enabled, first.state, "binance:BTCUSDT:1h:0");
  const repeated = assertMatchesReference(updated, enabled, live.state, "binance:BTCUSDT:1h:0");
  assert.equal(live.state, first.state);
  assert.equal(repeated.state, live.state);
  assert.deepEqual(repeated.series.bbands, calculateBollingerBands(updated, 20, 2));
  assert.deepEqual(repeated.series.atr, calculateAtr(updated, 14));
  assert.deepEqual(repeated.series.stochrsi, calculateStochasticRsi(updated, 14, 14, 3, 3));

  const nextBars = [
    ...updated,
    {
      time: updated[updated.length - 1].time + 60,
      open: 118,
      high: 121,
      low: 117,
      close: 119.5,
      volume: 3,
    },
  ];
  const after = assertMatchesReference(nextBars, enabled, repeated.state, "binance:BTCUSDT:1h:0");
  assert.notEqual(after.state, repeated.state);
  assert.deepEqual(after.series.bbands, calculateBollingerBands(nextBars, 20, 2));
  assert.deepEqual(after.series.atr, calculateAtr(nextBars, 14));
  assert.deepEqual(after.series.stochrsi, calculateStochasticRsi(nextBars, 14, 14, 3, 3));
});

test("exchange, pair, timeframe, and history changes rebuild new indicator cache state", () => {
  const enabled = { ...DEFAULT_ENABLED_INDICATORS, bbands: true, atr: true, stochrsi: true };
  const first = nextIndicatorSeries(null, bars, enabled, "binance:BTCUSDT:1h:0");
  const otherPair = assertMatchesReference(bars, enabled, first.state, "binance:ETHUSDT:1h:0");
  const otherExchange = assertMatchesReference(bars, enabled, otherPair.state, "kraken:ETHUSDT:1h:0");
  const otherTimeframeBars = barsFromCloses(closes, 1_700_000_000, 900);
  const otherTimeframe = assertMatchesReference(
    otherTimeframeBars,
    enabled,
    otherExchange.state,
    "kraken:ETHUSDT:15m:0",
  );
  const history = assertMatchesReference(
    otherTimeframeBars,
    enabled,
    otherTimeframe.state,
    "kraken:ETHUSDT:15m:1",
  );
  assert.notEqual(otherPair.state, first.state);
  assert.notEqual(otherExchange.state, otherPair.state);
  assert.notEqual(otherTimeframe.state, otherExchange.state);
  assert.notEqual(history.state, otherTimeframe.state);
});

test("enabling several pane indicators keeps unique series ids", () => {
  const enabled = {
    ...DEFAULT_ENABLED_INDICATORS,
    bbands: true,
    atr: true,
    stochrsi: true,
  };
  const series = calculateEnabledIndicators(bars, enabled);
  const ids = series.series.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(
    series.panes.map((pane) => pane.indicatorId),
    ["rsi", "macd", "atr", "stochrsi"],
  );
  const disabled = calculateEnabledIndicators(bars, {
    ...enabled,
    rsi: false,
    macd: false,
    atr: false,
    stochrsi: false,
  });
  assert.equal(disabled.panes.length, 0);
  assert.equal(findIndicatorSeries(disabled, "atr", "atr"), undefined);
  assert.equal(findIndicatorSeries(disabled, "stochrsi", "k"), undefined);
});
