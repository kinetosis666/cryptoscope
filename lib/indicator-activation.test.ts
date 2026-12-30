import assert from "node:assert/strict";
import test from "node:test";
import {
  parseIndicatorActivation,
  serializeIndicatorActivation,
} from "./indicator-activation.ts";
import { DEFAULT_ENABLED_INDICATORS } from "./indicators.ts";
import { toggleIndicatorEnabled } from "./indicator-catalog.ts";

test("missing activation storage keeps the original default indicators", () => {
  const enabled = parseIndicatorActivation(null);
  assert.deepEqual(enabled, DEFAULT_ENABLED_INDICATORS);
  assert.equal(enabled.sma20, true);
  assert.equal(enabled.rsi, true);
  assert.equal(enabled.macd, true);
  assert.equal(enabled.bbands, false);
  assert.equal(enabled.atr, false);
  assert.equal(enabled.stochrsi, false);
});

test("stored activation restores valid ids and ignores unknown keys", () => {
  const stored = parseIndicatorActivation(
    JSON.stringify({
      sma20: false,
      rsi: false,
      bbands: true,
      atr: true,
      unknown: true,
      macd: "yes",
    }),
  );
  assert.equal(stored.sma20, false);
  assert.equal(stored.rsi, false);
  assert.equal(stored.bbands, true);
  assert.equal(stored.atr, true);
  assert.equal(stored.ema20, true);
  assert.equal(stored.macd, true);
  assert.equal(stored.stochrsi, false);
});

test("invalid or incomplete activation storage falls back to defaults", () => {
  assert.deepEqual(parseIndicatorActivation("{"), DEFAULT_ENABLED_INDICATORS);
  assert.deepEqual(parseIndicatorActivation("[]"), DEFAULT_ENABLED_INDICATORS);
  assert.deepEqual(parseIndicatorActivation('{"legacy":true}'), DEFAULT_ENABLED_INDICATORS);
  assert.deepEqual(parseIndicatorActivation(""), DEFAULT_ENABLED_INDICATORS);
});

test("activation serialization round-trips independently from favorites", () => {
  const toggled = toggleIndicatorEnabled(
    toggleIndicatorEnabled(DEFAULT_ENABLED_INDICATORS, "rsi"),
    "bbands",
  );
  const restored = parseIndicatorActivation(serializeIndicatorActivation(toggled));
  assert.deepEqual(restored, toggled);
  assert.equal(restored.rsi, false);
  assert.equal(restored.bbands, true);
});
