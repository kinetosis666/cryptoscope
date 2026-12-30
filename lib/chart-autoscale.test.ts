import assert from "node:assert/strict";
import test from "node:test";
import { enableMainChartAutoScale, MAIN_CHART_PRICE_SCALE_ID } from "./chart-autoscale.ts";

test("enableMainChartAutoScale turns on only the main right price scale", () => {
  const calls: Array<{ id: string; on: boolean }> = [];
  const chart = {
    priceScale(id: string) {
      return {
        setAutoScale(on: boolean) {
          calls.push({ id, on });
        },
      };
    },
    timeScale() {
      throw new Error("auto scale must not change the horizontal range");
    },
  };

  enableMainChartAutoScale(chart);

  assert.equal(MAIN_CHART_PRICE_SCALE_ID, "right");
  assert.deepEqual(calls, [{ id: "right", on: true }]);
});

test("enableMainChartAutoScale stays a one-shot action", () => {
  let calls = 0;
  const chart = {
    priceScale() {
      return {
        setAutoScale() {
          calls += 1;
        },
      };
    },
  };

  enableMainChartAutoScale(chart);
  assert.equal(calls, 1);
});
