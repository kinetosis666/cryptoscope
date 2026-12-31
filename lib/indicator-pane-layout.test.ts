import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPACT_PANE_HEIGHT_FACTOR,
  MACD_PANE_HEIGHT_STORAGE_KEY,
  MAX_COMPACT_PANE_STRETCH,
  MIN_COMPACT_PANE_STRETCH,
  RSI_PANE_HEIGHT_STORAGE_KEY,
  chartMinHeightClass,
  paneLayoutStretches,
  paneStretchFactors,
  parsePaneHeight,
  readSavedPaneHeights,
  writeSavedPaneHeight,
} from "./indicator-pane-layout.ts";

test("pane stretch keeps the previous one- and two-panel layout and compresses four panels", () => {
  assert.deepEqual(paneStretchFactors(0), { main: 1, pane: 1 });
  assert.deepEqual(paneStretchFactors(1), { main: 3, pane: 1 });
  assert.deepEqual(paneStretchFactors(2), { main: 3.2, pane: 1 });
  assert.equal(paneStretchFactors(4).main < paneStretchFactors(2).main, true);
  assert.equal(paneStretchFactors(4).pane, 1);
});

test("chart minimum height grows with the number of indicator panels", () => {
  assert.equal(chartMinHeightClass(0), "min-h-[560px]");
  assert.equal(chartMinHeightClass(2), "min-h-[760px]");
  assert.equal(chartMinHeightClass(4), "min-h-[980px]");
});

function paneShare(main: number, panes: number[], index: number): number {
  const total = main + panes.reduce((sum, stretch) => sum + stretch, 0);
  return panes[index]! / total;
}

test("MACD and RSI default panes are 20 percent shorter than the previous stretch layout", () => {
  const previous = paneStretchFactors(2);
  const previousShare = previous.pane / (previous.main + previous.pane * 2);
  const compact = paneLayoutStretches(["rsi", "macd"]);

  assert.equal(COMPACT_PANE_HEIGHT_FACTOR, 0.8);
  assert.equal(paneShare(compact.main, compact.panes, 0), previousShare * 0.8);
  assert.equal(paneShare(compact.main, compact.panes, 1), previousShare * 0.8);
  assert.equal(compact.main > previous.main, true);
});

test("ATR and Stochastic RSI keep the previous pane share when MACD and RSI shrink", () => {
  const previous = paneStretchFactors(4);
  const previousShare = previous.pane / (previous.main + previous.pane * 4);
  const compact = paneLayoutStretches(["rsi", "macd", "atr", "stochrsi"]);

  assert.equal(paneShare(compact.main, compact.panes, 0), previousShare * 0.8);
  assert.equal(paneShare(compact.main, compact.panes, 1), previousShare * 0.8);
  assert.equal(paneShare(compact.main, compact.panes, 2), previousShare);
  assert.equal(paneShare(compact.main, compact.panes, 3), previousShare);
});

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key]! : null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
    data,
  };
}

test("missing saved pane heights keep the compact RSI and MACD defaults", () => {
  const saved = readSavedPaneHeights(createMemoryStorage());
  const layout = paneLayoutStretches(["rsi", "macd"], saved);
  const defaults = paneLayoutStretches(["rsi", "macd"]);

  assert.deepEqual(saved, { rsi: null, macd: null });
  assert.deepEqual(layout, defaults);
});

test("saved RSI and MACD heights restore independently", () => {
  const storage = createMemoryStorage();
  writeSavedPaneHeight("rsi", 1.2, storage);
  writeSavedPaneHeight("macd", 0.6, storage);
  const saved = readSavedPaneHeights(storage);
  const layout = paneLayoutStretches(["rsi", "macd", "atr"], saved);
  const defaults = paneLayoutStretches(["rsi", "macd", "atr"]);

  assert.equal(storage.data[RSI_PANE_HEIGHT_STORAGE_KEY], "1.2");
  assert.equal(storage.data[MACD_PANE_HEIGHT_STORAGE_KEY], "0.6");
  assert.equal(saved.rsi, 1.2);
  assert.equal(saved.macd, 0.6);
  assert.equal(layout.panes[0], 1.2);
  assert.equal(layout.panes[1], 0.6);
  assert.equal(layout.panes[2], defaults.panes[2]);
  assert.equal(layout.main, defaults.main + (defaults.panes[0]! + defaults.panes[1]! - 1.8));
});

test("invalid saved pane heights are ignored", () => {
  assert.equal(parsePaneHeight(null), null);
  assert.equal(parsePaneHeight(""), null);
  assert.equal(parsePaneHeight("abc"), null);
  assert.equal(parsePaneHeight("NaN"), null);
  assert.equal(parsePaneHeight("Infinity"), null);

  const saved = readSavedPaneHeights(
    createMemoryStorage({
      [RSI_PANE_HEIGHT_STORAGE_KEY]: "broken",
      [MACD_PANE_HEIGHT_STORAGE_KEY]: "{",
    }),
  );
  assert.deepEqual(saved, { rsi: null, macd: null });
  assert.deepEqual(paneLayoutStretches(["rsi", "macd"], saved), paneLayoutStretches(["rsi", "macd"]));
});

test("saved pane heights stay inside the minimum and maximum stretch bounds", () => {
  assert.equal(parsePaneHeight("0.05"), MIN_COMPACT_PANE_STRETCH);
  assert.equal(parsePaneHeight("9"), MAX_COMPACT_PANE_STRETCH);

  const layout = paneLayoutStretches(["rsi", "macd"], { rsi: 0.01, macd: 12 });
  assert.equal(layout.panes[0], MIN_COMPACT_PANE_STRETCH);
  assert.equal(layout.panes[1], MAX_COMPACT_PANE_STRETCH);
  assert.equal(layout.main >= 1, true);
});
