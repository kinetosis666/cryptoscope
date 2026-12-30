import { INTERVAL_SECONDS, sortCandles } from "./candles";
import {
  krakenHistoryLimitNote,
  KRAKEN_OHLC_COMMITTED_LIMIT as KRAKEN_COMMITTED_LIMIT,
} from "./kraken-history";
import { TIMEFRAMES, type OhlcvBar, type Timeframe } from "../market-data";

type HistoryExchangeId = "binance" | "coinbase" | "kraken";

export const CHART_RANGES = ["1D", "1W", "1M", "3M", "6M", "1Y", "5Y", "MAX"] as const;

export type ChartRangeId = (typeof CHART_RANGES)[number];

export const CHART_RANGE_BUTTONS = ["1W", "1M", "3M", "6M", "1Y", "5Y", "MAX"] as const;

export const CHART_RANGE_LABELS: Record<ChartRangeId, string> = {
  "1D": "24h",
  "1W": "1W",
  "1M": "1M",
  "3M": "3M",
  "6M": "6M",
  "1Y": "1Y",
  "5Y": "5Y",
  MAX: "Max",
};

export function visibleChartRangeLabels(): string[] {
  return CHART_RANGE_BUTTONS.map((range) => CHART_RANGE_LABELS[range]);
}

export const BINANCE_KLINE_PAGE_SIZE = 1000;
export const COINBASE_CANDLE_PAGE_SIZE = 350;
export const KRAKEN_OHLC_COMMITTED_LIMIT = KRAKEN_COMMITTED_LIMIT;
export const KRAKEN_OHLC_PAGE_SIZE = KRAKEN_COMMITTED_LIMIT + 1;
export const MAX_HISTORY_PAGES = 30;
export const HISTORY_PAGE_GAP_MS = 120;
export const OLDER_HISTORY_EDGE_BARS = 10;
export const CHART_RIGHT_OFFSET = 6;

export const INITIAL_VISIBLE_BARS: Record<Timeframe, number> = {
  "1m": 120,
  "5m": 144,
  "15m": 96,
  "1h": 168,
  "4h": 180,
  "1D": 180,
};

export type ChartViewportAction = "reset-initial" | "preserve" | "update-last";

const RANGE_SECONDS: Record<Exclude<ChartRangeId, "MAX">, number> = {
  "1D": 86400,
  "1W": 7 * 86400,
  "1M": 30 * 86400,
  "3M": 90 * 86400,
  "6M": 180 * 86400,
  "1Y": 365 * 86400,
  "5Y": 5 * 365 * 86400,
};

const BINANCE_RANGE_TIMEFRAME: Record<ChartRangeId, Timeframe> = {
  "1D": "5m",
  "1W": "15m",
  "1M": "1h",
  "3M": "4h",
  "6M": "4h",
  "1Y": "1D",
  "5Y": "1D",
  MAX: "1D",
};

const KRAKEN_RANGE_TIMEFRAME: Record<ChartRangeId, Timeframe> = {
  "1D": "5m",
  "1W": "15m",
  "1M": "1h",
  "3M": "4h",
  "6M": "1D",
  "1Y": "1D",
  "5Y": "1D",
  MAX: "1D",
};

export type CandleSeriesIssue = {
  sorted: boolean;
  duplicateTimes: number;
  gapCount: number;
};

export type OlderCandlePage = {
  bars: OhlcvBar[];
  exhausted: boolean;
};

export function timeframeForRange(range: ChartRangeId, exchangeId: HistoryExchangeId): Timeframe {
  if (exchangeId === "kraken") {
    return KRAKEN_RANGE_TIMEFRAME[range];
  }
  return BINANCE_RANGE_TIMEFRAME[range];
}

export function rangeStartTime(range: ChartRangeId, lastBarTime: number): number {
  if (range === "MAX") {
    return 0;
  }
  return lastBarTime - RANGE_SECONDS[range];
}

export function mergeCandleHistory(existing: OhlcvBar[], incoming: OhlcvBar[]): OhlcvBar[] {
  if (incoming.length === 0) {
    return existing;
  }
  if (existing.length === 0) {
    return sortCandles(incoming);
  }
  return sortCandles([...incoming, ...existing]);
}

export function olderBarsBefore(bars: OhlcvBar[], beforeTime: number): OhlcvBar[] {
  return bars.filter((bar) => bar.time < beforeTime);
}

export function inspectCandleSeries(bars: OhlcvBar[], timeframe: Timeframe): CandleSeriesIssue {
  const interval = INTERVAL_SECONDS[timeframe];
  let sorted = true;
  let duplicateTimes = 0;
  let gapCount = 0;
  const seen = new Set<number>();

  for (let index = 0; index < bars.length; index += 1) {
    const bar = bars[index];
    if (!bar) {
      continue;
    }
    if (seen.has(bar.time)) {
      duplicateTimes += 1;
    }
    seen.add(bar.time);
    const previous = bars[index - 1];
    if (!previous) {
      continue;
    }
    if (bar.time < previous.time) {
      sorted = false;
    }
    if (isRecognizableGap(bar.time - previous.time, interval)) {
      gapCount += 1;
    }
  }

  return { sorted, duplicateTimes, gapCount };
}

export function chartHistoryKey(
  exchangeId: string,
  pairKey: string,
  timeframe: Timeframe,
  loading = false,
): string {
  return loading
    ? `${exchangeId}:${pairKey}:${timeframe}:loading`
    : `${exchangeId}:${pairKey}:${timeframe}`;
}

export function needsOlderHistory(
  oldestTime: number | null | undefined,
  fromTime: number,
  exhausted: boolean,
): boolean {
  if (exhausted || oldestTime == null) {
    return false;
  }
  return oldestTime > fromTime;
}

export function mergeHistoryTarget(current: number | null, fromTime: number): number {
  return current === null ? fromTime : Math.min(current, fromTime);
}

export function isRecognizableGap(deltaSeconds: number, intervalSeconds: number): boolean {
  if (intervalSeconds <= 0 || deltaSeconds <= intervalSeconds * 1.5) {
    return false;
  }
  const missingCandles = Math.round(deltaSeconds / intervalSeconds) - 1;
  return missingCandles >= 2;
}

export function historyLimitNote(
  exchangeId: HistoryExchangeId,
  timeframe: Timeframe = "1h",
  pairId = "",
  barCount?: number,
  exhausted = false,
): string | null {
  if (exchangeId === "kraken") {
    return krakenHistoryLimitNote({
      pairId: pairId || "this market",
      timeframe,
      barCount,
      exhausted,
    });
  }
  return null;
}

export function historyPageSize(exchangeId: HistoryExchangeId): number {
  if (exchangeId === "coinbase") {
    return COINBASE_CANDLE_PAGE_SIZE;
  }
  if (exchangeId === "kraken") {
    return KRAKEN_OHLC_PAGE_SIZE;
  }
  return BINANCE_KLINE_PAGE_SIZE;
}

export function historyEndNote(
  exchangeId: HistoryExchangeId,
  pairId: string,
  timeframe: Timeframe,
  barCount?: number,
): string {
  return (
    historyLimitNote(exchangeId, timeframe, pairId, barCount, true) ??
    `Start of available history for ${pairId} ${timeframe}.`
  );
}

export function historyGapNote(gapCount: number): string | null {
  if (gapCount <= 0) {
    return null;
  }
  return gapCount === 1 ? "1 gap in loaded history." : `${gapCount} gaps in loaded history.`;
}

export function composeHistoryNote(options: {
  exchangeId: HistoryExchangeId;
  pairId: string;
  timeframe: Timeframe;
  exhausted: boolean;
  gapCount: number;
  barCount?: number;
}): string | null {
  const parts: string[] = [];
  if (options.exhausted) {
    parts.push(historyEndNote(options.exchangeId, options.pairId, options.timeframe, options.barCount));
  } else {
    const limit = historyLimitNote(
      options.exchangeId,
      options.timeframe,
      options.pairId,
      options.barCount,
      false,
    );
    if (limit) {
      parts.push(limit);
    }
  }
  const gaps = historyGapNote(options.gapCount);
  if (gaps) {
    parts.push(gaps);
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

export function shouldRequestOlderHistory(
  range: { from: number; to: number } | null,
  barCount: number,
): boolean {
  if (!range || barCount <= 1) {
    return false;
  }
  return range.from < OLDER_HISTORY_EDGE_BARS;
}

export function canLoadOlderHistory(options: {
  loading: boolean;
  exhausted: boolean;
  error: string | null;
  oldestTime: number | null;
  requestedOldestTime: number | null;
  retryAfterError?: boolean;
}): boolean {
  if (options.loading || options.exhausted || options.oldestTime == null) {
    return false;
  }
  if (options.error && !options.retryAfterError) {
    return false;
  }
  return options.requestedOldestTime !== options.oldestTime;
}

export function prependShift(
  bars: Array<{ time: number }>,
  previousFirstTime: number | null,
): number {
  if (previousFirstTime == null) {
    return 0;
  }
  const index = bars.findIndex((bar) => bar.time === previousFirstTime);
  return index > 0 ? index : 0;
}

export function shiftVisibleLogicalRange(
  range: { from: number; to: number },
  shift: number,
): { from: number; to: number } {
  return {
    from: range.from + shift,
    to: range.to + shift,
  };
}

export function olderHistoryRequestKey(historyKey: string, oldestTime: number | null): string {
  return `${historyKey}:${oldestTime ?? "none"}`;
}

export function visibleRangeForChart(
  bars: OhlcvBar[],
  range: ChartRangeId | null,
): { from: number; to: number } | null {
  const last = bars[bars.length - 1];
  const first = bars[0];
  if (!last || !first || !range) {
    return null;
  }
  const from = Math.max(first.time, rangeStartTime(range, last.time));
  return { from, to: last.time };
}

export function isChartTimeframe(value: string): value is Timeframe {
  return (TIMEFRAMES as readonly string[]).includes(value);
}

export function initialVisibleBarCount(timeframe: Timeframe, availableBars: number): number {
  if (availableBars <= 0) {
    return 0;
  }
  return Math.min(INITIAL_VISIBLE_BARS[timeframe], availableBars);
}

export function latestBarsLogicalRange(
  barCount: number,
  visibleBars: number,
  rightOffset = CHART_RIGHT_OFFSET,
): { from: number; to: number } | null {
  if (barCount <= 0 || visibleBars <= 0) {
    return null;
  }
  const visible = Math.min(visibleBars, barCount);
  return {
    from: Math.max(0, barCount - visible),
    to: barCount - 1 + rightOffset,
  };
}

export function initialVisibleLogicalRange(
  barCount: number,
  timeframe: string,
  rightOffset = CHART_RIGHT_OFFSET,
): { from: number; to: number } | null {
  if (!isChartTimeframe(timeframe)) {
    return null;
  }
  return latestBarsLogicalRange(barCount, initialVisibleBarCount(timeframe, barCount), rightOffset);
}

export function chartViewportAction(options: {
  historyKeyChanged: boolean;
  chartTypeChanged: boolean;
  historyExpanded: boolean;
}): ChartViewportAction {
  if (options.historyKeyChanged || options.chartTypeChanged) {
    return "reset-initial";
  }
  if (options.historyExpanded) {
    return "preserve";
  }
  return "update-last";
}
