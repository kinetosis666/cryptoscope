import assert from "node:assert/strict";
import test from "node:test";
import { chartMinHeightClass, paneStretchFactors } from "./indicator-pane-layout.ts";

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
