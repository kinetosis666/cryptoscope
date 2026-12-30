import assert from "node:assert/strict";
import test from "node:test";
import {
  CHART_TICK_MARK,
  chartTimeToUnixSeconds,
  formatChartCrosshairTime,
  formatChartTickMark,
  resolveLocalTimeZone,
} from "./chart-time.ts";

const VIENNA = "Europe/Vienna";
const LOS_ANGELES = "America/Los_Angeles";

test("resolveLocalTimeZone returns an IANA zone from the runtime", () => {
  const timeZone = resolveLocalTimeZone();
  assert.equal(typeof timeZone, "string");
  assert.ok(timeZone.length > 0);
  assert.doesNotThrow(() => new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date()));
});

test("chart timestamps stay unix seconds and are not shifted by formatters", () => {
  const unixSeconds = 1_798_646_940;
  assert.equal(chartTimeToUnixSeconds(unixSeconds), unixSeconds);
  formatChartTickMark(unixSeconds, CHART_TICK_MARK.Time, "en-US", {
    timeZone: VIENNA,
    timeframe: "1m",
  });
  formatChartCrosshairTime(unixSeconds, { timeZone: VIENNA, timeframe: "1h" });
  assert.equal(unixSeconds, 1_798_646_940);
});

test("intraday labels use Europe/Vienna winter time", () => {
  const unixSeconds = Date.UTC(2026, 11, 30, 18, 29, 0) / 1000;
  assert.equal(
    formatChartTickMark(unixSeconds, CHART_TICK_MARK.Time, "en-US", {
      timeZone: VIENNA,
      timeframe: "1m",
    }),
    "19:29",
  );
  assert.match(
    formatChartCrosshairTime(unixSeconds, { timeZone: VIENNA, timeframe: "15m", locale: "en-US" }) ?? "",
    /19:29/,
  );
});

test("intraday labels use Europe/Vienna summer time", () => {
  const unixSeconds = Date.UTC(2026, 6, 15, 17, 29, 0) / 1000;
  assert.equal(
    formatChartTickMark(unixSeconds, CHART_TICK_MARK.Time, "en-US", {
      timeZone: VIENNA,
      timeframe: "1h",
    }),
    "19:29",
  );
});

test("Europe/Vienna daylight-saving transitions keep local clock time", () => {
  const beforeSpring = Date.UTC(2026, 2, 29, 0, 30, 0) / 1000;
  const afterSpring = Date.UTC(2026, 2, 29, 1, 30, 0) / 1000;
  const beforeFall = Date.UTC(2026, 9, 25, 0, 30, 0) / 1000;
  const afterFall = Date.UTC(2026, 9, 25, 1, 30, 0) / 1000;

  assert.equal(
    formatChartTickMark(beforeSpring, CHART_TICK_MARK.Time, "en-US", { timeZone: VIENNA, timeframe: "1m" }),
    "01:30",
  );
  assert.equal(
    formatChartTickMark(afterSpring, CHART_TICK_MARK.Time, "en-US", { timeZone: VIENNA, timeframe: "1m" }),
    "03:30",
  );
  assert.equal(
    formatChartTickMark(beforeFall, CHART_TICK_MARK.Time, "en-US", { timeZone: VIENNA, timeframe: "1m" }),
    "02:30",
  );
  assert.equal(
    formatChartTickMark(afterFall, CHART_TICK_MARK.Time, "en-US", { timeZone: VIENNA, timeframe: "1m" }),
    "02:30",
  );
});

test("local day, month, and year labels follow the selected timezone", () => {
  const newYearEve = Date.UTC(2026, 11, 31, 23, 30, 0) / 1000;
  assert.equal(
    formatChartTickMark(newYearEve, CHART_TICK_MARK.Time, "en-US", { timeZone: VIENNA, timeframe: "1h" }),
    "00:30",
  );
  assert.equal(
    formatChartTickMark(newYearEve, CHART_TICK_MARK.DayOfMonth, "en-US", {
      timeZone: VIENNA,
      timeframe: "1h",
    }),
    "1",
  );
  assert.equal(
    formatChartTickMark(newYearEve, CHART_TICK_MARK.Month, "en-US", { timeZone: VIENNA, timeframe: "1h" }),
    "Jan",
  );
  assert.equal(
    formatChartTickMark(newYearEve, CHART_TICK_MARK.Year, "en-US", { timeZone: VIENNA, timeframe: "1h" }),
    "2027",
  );
});

test("daily candles keep the exchange UTC date even when local time is the previous day", () => {
  const dailyOpen = Date.UTC(2026, 11, 30, 0, 0, 0) / 1000;
  assert.equal(
    formatChartTickMark(dailyOpen, CHART_TICK_MARK.DayOfMonth, "en-US", {
      timeZone: LOS_ANGELES,
      timeframe: "1D",
    }),
    "30",
  );
  assert.equal(
    formatChartCrosshairTime(dailyOpen, {
      timeZone: LOS_ANGELES,
      timeframe: "1D",
      locale: "en-US",
    }),
    "Dec 30, 2026",
  );
  assert.equal(
    formatChartCrosshairTime(dailyOpen, {
      timeZone: LOS_ANGELES,
      timeframe: "1d",
      locale: "en-US",
    }),
    "Dec 30, 2026",
  );
  assert.equal(
    formatChartTickMark(dailyOpen, CHART_TICK_MARK.Time, "en-US", {
      timeZone: VIENNA,
      timeframe: "1h",
    }),
    "01:00",
  );
});
