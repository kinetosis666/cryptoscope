import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultEnabledIndicators,
  defaultIndicatorParams,
  getIndicatorSpec,
  INDICATOR_IDS,
  INDICATOR_REGISTRY,
  indicatorParamsKey,
  overlayIndicatorSpecs,
  paneIndicatorSpecs,
  resolveIndicatorParams,
} from "./indicator-engine.ts";
import {
  DEFAULT_ENABLED_INDICATORS,
  DEFAULT_MACD_FAST,
  DEFAULT_MACD_SIGNAL,
  DEFAULT_MACD_SLOW,
  DEFAULT_RSI_PERIOD,
  INDICATORS,
  MENU_INDICATORS,
} from "./indicators.ts";

test("registry lists the existing indicators with stable metadata", () => {
  assert.deepEqual(
    INDICATOR_REGISTRY.map((indicator) => indicator.id),
    [...INDICATOR_IDS],
  );
  assert.deepEqual(
    overlayIndicatorSpecs().map((indicator) => indicator.id),
    ["sma20", "ema20", "ema50", "bbands"],
  );
  assert.deepEqual(
    paneIndicatorSpecs().map((indicator) => indicator.id),
    ["rsi", "macd", "atr", "stochrsi"],
  );

  const sma = getIndicatorSpec("sma20");
  assert.equal(sma.label, "SMA 20");
  assert.equal(sma.description.length > 0, true);
  assert.equal(sma.category, "trend");
  assert.equal(sma.placement, "overlay");
  assert.deepEqual(sma.inputs, ["close"]);
  assert.equal(sma.params[0]?.defaultValue, 20);
  assert.equal(sma.outputs[0]?.color, "#2962ff");
  assert.equal(sma.defaultEnabled, true);

  const rsi = getIndicatorSpec("rsi");
  assert.equal(rsi.placement, "pane");
  assert.equal(rsi.category, "momentum");
  assert.equal(rsi.params[0]?.defaultValue, 14);
  assert.deepEqual(
    rsi.referenceLines?.map((line) => line.price),
    [70, 30],
  );
  assert.deepEqual(rsi.scale, { min: 0, max: 100 });

  const macd = getIndicatorSpec("macd");
  assert.deepEqual(
    macd.params.map((param) => [param.id, param.defaultValue]),
    [
      ["fast", 12],
      ["slow", 26],
      ["signal", 9],
    ],
  );
  assert.deepEqual(
    macd.outputs.map((output) => output.id),
    ["macd", "signal", "histogram"],
  );
});

test("menu, overlays, and default activation stay aligned with the registry", () => {
  assert.deepEqual(
    MENU_INDICATORS.map((indicator) => indicator.id),
    INDICATOR_REGISTRY.map((indicator) => indicator.id),
  );
  assert.deepEqual(
    INDICATORS.map((indicator) => indicator.id),
    ["sma20", "ema20", "ema50"],
  );
  assert.deepEqual(DEFAULT_ENABLED_INDICATORS, defaultEnabledIndicators());
  assert.equal(DEFAULT_ENABLED_INDICATORS.sma20, true);
  assert.equal(DEFAULT_ENABLED_INDICATORS.macd, true);
  assert.equal(DEFAULT_ENABLED_INDICATORS.bbands, false);
  assert.equal(DEFAULT_ENABLED_INDICATORS.atr, false);
  assert.equal(DEFAULT_ENABLED_INDICATORS.stochrsi, false);
  assert.equal(DEFAULT_RSI_PERIOD, 14);
  assert.equal(DEFAULT_MACD_FAST, 12);
  assert.equal(DEFAULT_MACD_SLOW, 26);
  assert.equal(DEFAULT_MACD_SIGNAL, 9);
});

test("parameter resolution fills defaults and changes the cache key", () => {
  const defaults = defaultIndicatorParams();
  assert.equal(defaults.sma20.period, 20);
  assert.equal(defaults.ema50.period, 50);
  assert.equal(defaults.rsi.period, 14);
  assert.equal(defaults.macd.fast, 12);

  const resolved = resolveIndicatorParams({ sma20: { period: 10 }, macd: { signal: 5 } });
  assert.equal(resolved.sma20.period, 10);
  assert.equal(resolved.ema20.period, 20);
  assert.equal(resolved.macd.fast, 12);
  assert.equal(resolved.macd.signal, 5);
  assert.notEqual(indicatorParamsKey(defaults), indicatorParamsKey(resolved));
  assert.equal(indicatorParamsKey(defaults), indicatorParamsKey(defaultIndicatorParams()));
});
