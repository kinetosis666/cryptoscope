import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPACT_PANE_HEIGHT_FACTOR,
  chartMinHeightClass,
  paneLayoutStretches,
  paneStretchFactors,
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
