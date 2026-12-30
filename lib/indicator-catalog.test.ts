import assert from "node:assert/strict";
import test from "node:test";
import {
  activeIndicatorSpecs,
  catalogCategoryCount,
  filterIndicatorCatalog,
  indicatorPlacementLabel,
  toggleIndicatorEnabled,
} from "./indicator-catalog.ts";
import {
  parseIndicatorFavorites,
  serializeIndicatorFavorites,
  toggleIndicatorFavorite,
} from "./indicator-favorites.ts";
import { DEFAULT_ENABLED_INDICATORS } from "./indicators.ts";
import { INDICATOR_REGISTRY } from "./indicator-engine.ts";

test("catalog search matches names, descriptions, and ids", () => {
  assert.deepEqual(
    filterIndicatorCatalog("sma 20", "all", []).map((indicator) => indicator.id),
    ["sma20"],
  );
  assert.deepEqual(
    filterIndicatorCatalog("histogram", "all", []).map((indicator) => indicator.id),
    ["macd"],
  );
  assert.deepEqual(
    filterIndicatorCatalog("rsi", "all", []).map((indicator) => indicator.id),
    ["rsi", "stochrsi"],
  );
  assert.deepEqual(
    filterIndicatorCatalog("bollinger", "all", []).map((indicator) => indicator.id),
    ["bbands"],
  );
});

test("catalog categories separate trend, momentum, and empty future groups", () => {
  assert.deepEqual(
    filterIndicatorCatalog("", "trend", []).map((indicator) => indicator.id),
    ["sma20", "ema20", "ema50"],
  );
  assert.deepEqual(
    filterIndicatorCatalog("", "momentum", []).map((indicator) => indicator.id),
    ["rsi", "macd", "stochrsi"],
  );
  assert.deepEqual(
    filterIndicatorCatalog("", "volatility", []).map((indicator) => indicator.id),
    ["bbands", "atr"],
  );
  assert.equal(filterIndicatorCatalog("", "volume", []).length, 0);
  assert.equal(catalogCategoryCount("all", []), INDICATOR_REGISTRY.length);
});

test("favorites filter uses stored ids without changing activation", () => {
  const favorites = parseIndicatorFavorites(serializeIndicatorFavorites(["rsi", "sma20"]));
  assert.deepEqual(
    filterIndicatorCatalog("", "favorites", favorites).map((indicator) => indicator.id),
    ["sma20", "rsi"],
  );
  assert.equal(DEFAULT_ENABLED_INDICATORS.rsi, true);
  assert.equal(DEFAULT_ENABLED_INDICATORS.sma20, true);
});

test("unknown stored favorite ids are dropped", () => {
  assert.deepEqual(parseIndicatorFavorites('["rsi","unknown","macd","rsi",1]'), ["rsi", "macd"]);
  assert.deepEqual(parseIndicatorFavorites("{"), []);
  assert.deepEqual(parseIndicatorFavorites(null), []);
  assert.deepEqual(toggleIndicatorFavorite(["rsi"], "sma20"), ["rsi", "sma20"]);
  assert.deepEqual(toggleIndicatorFavorite(["rsi", "sma20"], "rsi"), ["sma20"]);
});

test("enabling and disabling indicators updates only the selected id", () => {
  const disabled = toggleIndicatorEnabled(DEFAULT_ENABLED_INDICATORS, "rsi");
  assert.equal(disabled.rsi, false);
  assert.equal(disabled.macd, true);
  assert.deepEqual(
    activeIndicatorSpecs(disabled).map((indicator) => indicator.id),
    ["sma20", "ema20", "ema50", "macd"],
  );
  const restored = toggleIndicatorEnabled(disabled, "rsi");
  assert.deepEqual(restored, DEFAULT_ENABLED_INDICATORS);
});

test("catalog placement labels distinguish overlays from panels", () => {
  assert.equal(indicatorPlacementLabel("overlay"), "Main chart");
  assert.equal(indicatorPlacementLabel("pane"), "Separate panel");
  assert.equal((INDICATOR_REGISTRY.find((indicator) => indicator.id === "sma20")?.description.length ?? 0) > 0, true);
});
