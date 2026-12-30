import { chartBarsTimeKey } from "./chart-drawings";
import {
  defaultIndicatorParams,
  indicatorInstanceId,
  indicatorParamValue,
  indicatorParamsKey,
  indicatorSeriesId,
  overlayIndicatorSpecs,
  paneIndicatorSpecs,
  resolveIndicatorParams,
  type IndicatorId,
  type IndicatorParamOverrides,
  type IndicatorParams,
  type IndicatorPlacement,
  type OverlayId,
} from "./indicator-engine";
import {
  calculateAtr,
  calculateBollingerBands,
  calculateEma,
  calculateMacd,
  calculateRsi,
  calculateSma,
  calculateStochasticRsi,
  trueRange,
  type BollingerBandsResult,
  type EnabledIndicators,
  type HistogramPoint,
  type IndicatorPoint,
  type MacdResult,
  type StochasticRsiResult,
} from "./indicators";
import type { OhlcvBar } from "./market-data";

const EMPTY_POINTS: IndicatorPoint[] = [];
const EMPTY_HISTOGRAM: HistogramPoint[] = [];
const EMPTY_OVERLAYS: Record<OverlayId, IndicatorPoint[]> = {
  sma20: EMPTY_POINTS,
  ema20: EMPTY_POINTS,
  ema50: EMPTY_POINTS,
};
export const EMPTY_MACD: MacdResult = {
  macd: EMPTY_POINTS,
  signal: EMPTY_POINTS,
  histogram: EMPTY_HISTOGRAM,
};
export const EMPTY_BBANDS: BollingerBandsResult = {
  middle: EMPTY_POINTS,
  upper: EMPTY_POINTS,
  lower: EMPTY_POINTS,
};
export const EMPTY_STOCH_RSI: StochasticRsiResult = {
  k: EMPTY_POINTS,
  d: EMPTY_POINTS,
};

export type IndicatorLineSeriesResult = {
  id: string;
  indicatorId: IndicatorId;
  instanceId: string;
  outputId: string;
  kind: "line";
  placement: IndicatorPlacement;
  label: string;
  color: string;
  points: IndicatorPoint[];
};

export type IndicatorHistogramSeriesResult = {
  id: string;
  indicatorId: IndicatorId;
  instanceId: string;
  outputId: string;
  kind: "histogram";
  placement: IndicatorPlacement;
  label: string;
  color: string;
  points: HistogramPoint[];
};

export type IndicatorOutputSeries = IndicatorLineSeriesResult | IndicatorHistogramSeriesResult;

export type IndicatorReferenceLineResult = {
  id: string;
  indicatorId: IndicatorId;
  instanceId: string;
  price: number;
  color: string;
  title: string;
};

export type IndicatorPaneResult = {
  indicatorId: IndicatorId;
  instanceId: string;
  placement: "pane";
  series: IndicatorOutputSeries[];
  referenceLines: IndicatorReferenceLineResult[];
  scale?: { min: number; max: number };
};

export type IndicatorSeries = {
  overlays: Record<OverlayId, IndicatorPoint[]>;
  panes: IndicatorPaneResult[];
  series: IndicatorOutputSeries[];
  rsi: IndicatorPoint[];
  macd: MacdResult;
  bbands: BollingerBandsResult;
  atr: IndicatorPoint[];
  stochrsi: StochasticRsiResult;
};

type PanePointSources = {
  rsi: IndicatorPoint[];
  macd: MacdResult;
  atr: IndicatorPoint[];
  stochrsi: StochasticRsiResult;
};

function overlayOutputSeries(
  overlays: Record<OverlayId, IndicatorPoint[]>,
  bbands: BollingerBandsResult,
  enabled: EnabledIndicators,
): IndicatorLineSeriesResult[] {
  const series: IndicatorLineSeriesResult[] = [];
  for (const indicator of overlayIndicatorSpecs()) {
    if (!enabled[indicator.id]) {
      continue;
    }
    const instanceId = indicatorInstanceId(indicator.id);
    if (indicator.id === "bbands") {
      for (const output of indicator.outputs) {
        const points =
          output.id === "upper" ? bbands.upper : output.id === "lower" ? bbands.lower : bbands.middle;
        series.push({
          id: indicatorSeriesId(instanceId, output.id),
          indicatorId: indicator.id,
          instanceId,
          outputId: output.id,
          kind: "line",
          placement: "overlay",
          label: output.label,
          color: output.color,
          points,
        });
      }
      continue;
    }
    const id = indicator.id as OverlayId;
    const output = indicator.outputs[0];
    series.push({
      id: indicatorSeriesId(instanceId, output?.id ?? id),
      indicatorId: id,
      instanceId,
      outputId: output?.id ?? id,
      kind: "line",
      placement: "overlay",
      label: output?.label ?? indicator.label,
      color: output?.color ?? "#2962ff",
      points: overlays[id],
    });
  }
  return series;
}

function paneLinePoints(
  indicatorId: IndicatorId,
  outputId: string,
  sources: PanePointSources,
): IndicatorPoint[] {
  if (indicatorId === "rsi") {
    return sources.rsi;
  }
  if (indicatorId === "atr") {
    return sources.atr;
  }
  if (indicatorId === "stochrsi") {
    return outputId === "d" ? sources.stochrsi.d : sources.stochrsi.k;
  }
  if (indicatorId === "macd") {
    return outputId === "signal" ? sources.macd.signal : sources.macd.macd;
  }
  return EMPTY_POINTS;
}

function paneResults(sources: PanePointSources, enabled: EnabledIndicators): IndicatorPaneResult[] {
  const panes: IndicatorPaneResult[] = [];
  for (const indicator of paneIndicatorSpecs()) {
    if (!enabled[indicator.id]) {
      continue;
    }
    const instanceId = indicatorInstanceId(indicator.id);
    const series: IndicatorOutputSeries[] = indicator.outputs.map((output) => {
      const id = indicatorSeriesId(instanceId, output.id);
      if (output.kind === "histogram") {
        return {
          id,
          indicatorId: indicator.id,
          instanceId,
          outputId: output.id,
          kind: "histogram",
          placement: "pane",
          label: output.label,
          color: output.color,
          points: indicator.id === "macd" ? sources.macd.histogram : EMPTY_HISTOGRAM,
        };
      }
      return {
        id,
        indicatorId: indicator.id,
        instanceId,
        outputId: output.id,
        kind: "line",
        placement: "pane",
        label: output.label,
        color: output.color,
        points: paneLinePoints(indicator.id, output.id, sources),
      };
    });
    panes.push({
      indicatorId: indicator.id,
      instanceId,
      placement: "pane",
      series,
      referenceLines: (indicator.referenceLines ?? []).map((line) => ({
        id: `${instanceId}:ref:${line.price}`,
        indicatorId: indicator.id,
        instanceId,
        price: line.price,
        color: line.color,
        title: line.title,
      })),
      scale: indicator.scale,
    });
  }
  return panes;
}

export function assembleIndicatorSeries(
  overlays: Record<OverlayId, IndicatorPoint[]>,
  rsi: IndicatorPoint[],
  macd: MacdResult,
  enabled: EnabledIndicators,
  extras: {
    bbands?: BollingerBandsResult;
    atr?: IndicatorPoint[];
    stochrsi?: StochasticRsiResult;
  } = {},
): IndicatorSeries {
  const bbands = extras.bbands ?? EMPTY_BBANDS;
  const atr = extras.atr ?? EMPTY_POINTS;
  const stochrsi = extras.stochrsi ?? EMPTY_STOCH_RSI;
  const panes = paneResults({ rsi, macd, atr, stochrsi }, enabled);
  return {
    overlays,
    panes,
    series: [
      ...overlayOutputSeries(overlays, bbands, enabled),
      ...panes.flatMap((pane) => pane.series),
    ],
    rsi,
    macd,
    bbands,
    atr,
    stochrsi,
  };
}

export function findIndicatorSeries(
  series: IndicatorSeries,
  instanceId: string,
  outputId: string,
): IndicatorOutputSeries | undefined {
  return series.series.find((item) => item.instanceId === instanceId && item.outputId === outputId);
}

export type IndicatorSeriesState = {
  seriesKey: string;
  enabledKey: string;
  paramsKey: string;
  prefixKey: string;
  committed: IndicatorSeries;
  rsiAverages: { avgGain: number; avgLoss: number } | null;
  macdEmas: { fast: number | null; slow: number | null };
  smaSums: Record<OverlayId, number>;
  bbSum: number;
  atrLast: number | null;
  stochRsiPrefix: IndicatorPoint[];
  stochRsiAverages: { avgGain: number; avgLoss: number } | null;
  stochKSum: number;
  stochDSum: number;
};

export function indicatorEnabledKey(enabled: EnabledIndicators): string {
  return `${enabled.sma20 ? 1 : 0}${enabled.ema20 ? 1 : 0}${enabled.ema50 ? 1 : 0}${enabled.rsi ? 1 : 0}${enabled.macd ? 1 : 0}${enabled.bbands ? 1 : 0}${enabled.atr ? 1 : 0}${enabled.stochrsi ? 1 : 0}`;
}

function histogramColor(value: number): string {
  return value >= 0 ? "rgba(8, 153, 129, 0.7)" : "rgba(242, 54, 69, 0.7)";
}

function overlayPeriod(params: IndicatorParams, id: OverlayId): number {
  return indicatorParamValue(params, id, "period");
}

function macdPeriods(params: IndicatorParams): { fast: number; slow: number; signal: number } {
  return {
    fast: indicatorParamValue(params, "macd", "fast"),
    slow: indicatorParamValue(params, "macd", "slow"),
    signal: indicatorParamValue(params, "macd", "signal"),
  };
}

function macdParamsValid(params: IndicatorParams): boolean {
  const { fast, slow, signal } = macdPeriods(params);
  return fast > 0 && slow > 0 && signal > 0 && fast < slow;
}

function calculateNewIndicators(
  bars: OhlcvBar[],
  enabled: EnabledIndicators,
  params: IndicatorParams,
): {
  bbands: BollingerBandsResult;
  atr: IndicatorPoint[];
  stochrsi: StochasticRsiResult;
} {
  return {
    bbands: enabled.bbands
      ? calculateBollingerBands(
          bars,
          indicatorParamValue(params, "bbands", "period"),
          indicatorParamValue(params, "bbands", "deviation"),
        )
      : EMPTY_BBANDS,
    atr: enabled.atr ? calculateAtr(bars, indicatorParamValue(params, "atr", "period")) : EMPTY_POINTS,
    stochrsi: enabled.stochrsi
      ? calculateStochasticRsi(
          bars,
          indicatorParamValue(params, "stochrsi", "rsiPeriod"),
          indicatorParamValue(params, "stochrsi", "stochPeriod"),
          indicatorParamValue(params, "stochrsi", "k"),
          indicatorParamValue(params, "stochrsi", "d"),
        )
      : EMPTY_STOCH_RSI,
  };
}

export function calculateEnabledIndicators(
  bars: OhlcvBar[],
  enabled: EnabledIndicators,
  params: IndicatorParams = defaultIndicatorParams(),
): IndicatorSeries {
  const overlays = { ...EMPTY_OVERLAYS };
  for (const indicator of overlayIndicatorSpecs()) {
    if (indicator.id === "bbands" || !enabled[indicator.id]) {
      continue;
    }
    const id = indicator.id as OverlayId;
    const period = overlayPeriod(params, id);
    overlays[id] =
      indicator.overlayKind === "ema" ? calculateEma(bars, period) : calculateSma(bars, period);
  }
  const macd = macdPeriods(params);
  return assembleIndicatorSeries(
    overlays,
    enabled.rsi ? calculateRsi(bars, indicatorParamValue(params, "rsi", "period")) : EMPTY_POINTS,
    enabled.macd ? calculateMacd(bars, macd.fast, macd.slow, macd.signal) : EMPTY_MACD,
    enabled,
    calculateNewIndicators(bars, enabled, params),
  );
}

function finalRsiAverages(
  bars: OhlcvBar[],
  period: number,
): { avgGain: number; avgLoss: number } | null {
  if (period <= 0 || bars.length <= period) {
    return null;
  }

  let gainSum = 0;
  let lossSum = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = bars[index].close - bars[index - 1].close;
    if (change >= 0) {
      gainSum += change;
    } else {
      lossSum -= change;
    }
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  for (let index = period + 1; index < bars.length; index += 1) {
    const change = bars[index].close - bars[index - 1].close;
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }
  return { avgGain, avgLoss };
}

function rsiValue(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) {
    return avgGain === 0 ? 50 : 100;
  }
  if (avgGain === 0) {
    return 0;
  }
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function lastEma(bars: OhlcvBar[], period: number): number | null {
  const points = calculateEma(bars, period);
  return points[points.length - 1]?.value ?? null;
}

function smaSumAfter(bars: OhlcvBar[], period: number): number {
  let sum = 0;
  for (let index = 0; index < bars.length; index += 1) {
    sum += bars[index].close;
    if (index >= period) {
      sum -= bars[index - period].close;
    }
  }
  return sum;
}

function formingSma(
  prefix: OhlcvBar[],
  forming: OhlcvBar,
  period: number,
  prefixSum: number,
): IndicatorPoint | null {
  const index = prefix.length;
  if (index + 1 < period) {
    return null;
  }
  let sum = prefixSum + forming.close;
  if (index >= period) {
    sum -= prefix[index - period].close;
  }
  return { time: forming.time, value: sum / period };
}

function formingEma(
  prefix: OhlcvBar[],
  forming: OhlcvBar,
  period: number,
  previous: number | null,
): IndicatorPoint | null {
  const count = prefix.length + 1;
  if (count < period) {
    return null;
  }
  if (count === period) {
    let seed = forming.close;
    for (const bar of prefix) {
      seed += bar.close;
    }
    return { time: forming.time, value: seed / period };
  }
  if (previous === null) {
    return null;
  }
  const multiplier = 2 / (period + 1);
  return {
    time: forming.time,
    value: forming.close * multiplier + previous * (1 - multiplier),
  };
}

function formingRsi(
  prefix: OhlcvBar[],
  forming: OhlcvBar,
  averages: { avgGain: number; avgLoss: number } | null,
  period: number,
): IndicatorPoint | null {
  if (prefix.length < period) {
    return null;
  }
  if (prefix.length === period) {
    let gainSum = 0;
    let lossSum = 0;
    const closes = [...prefix.map((bar) => bar.close), forming.close];
    for (let index = 1; index <= period; index += 1) {
      const change = closes[index] - closes[index - 1];
      if (change >= 0) {
        gainSum += change;
      } else {
        lossSum -= change;
      }
    }
    return {
      time: forming.time,
      value: rsiValue(gainSum / period, lossSum / period),
    };
  }
  if (!averages || prefix.length === 0) {
    return null;
  }
  const change = forming.close - prefix[prefix.length - 1].close;
  const gain = change > 0 ? change : 0;
  const loss = change < 0 ? -change : 0;
  const avgGain = (averages.avgGain * (period - 1) + gain) / period;
  const avgLoss = (averages.avgLoss * (period - 1) + loss) / period;
  return { time: forming.time, value: rsiValue(avgGain, avgLoss) };
}

function withPoint(points: IndicatorPoint[], point: IndicatorPoint | null): IndicatorPoint[] {
  return point ? [...points, point] : points;
}

function finitePoint(time: number, value: number): IndicatorPoint | null {
  return Number.isFinite(value) ? { time, value } : null;
}

function populationStdev(values: number[], mean: number): number {
  if (values.length === 0) {
    return 0;
  }
  let sumSquares = 0;
  for (const value of values) {
    const delta = value - mean;
    sumSquares += delta * delta;
  }
  return Math.sqrt(sumSquares / values.length);
}

function formingBollingerBands(
  prefix: OhlcvBar[],
  forming: OhlcvBar,
  period: number,
  deviation: number,
  prefixSum: number,
  committed: BollingerBandsResult,
): BollingerBandsResult {
  if (period <= 0 || deviation < 0) {
    return EMPTY_BBANDS;
  }
  const middlePoint = formingSma(prefix, forming, period, prefixSum);
  if (!middlePoint) {
    return committed.middle.length === 0 ? EMPTY_BBANDS : committed;
  }
  const window: number[] = [];
  const start = prefix.length + 1 - period;
  for (let index = Math.max(0, start); index < prefix.length; index += 1) {
    window.push(prefix[index].close);
  }
  window.push(forming.close);
  if (window.length !== period) {
    return committed;
  }
  const stdev = populationStdev(window, middlePoint.value);
  const offset = deviation * stdev;
  const upperPoint = finitePoint(forming.time, middlePoint.value + offset);
  const lowerPoint = finitePoint(forming.time, middlePoint.value - offset);
  if (!upperPoint || !lowerPoint) {
    return committed;
  }
  return {
    middle: withPoint(committed.middle, middlePoint),
    upper: withPoint(committed.upper, upperPoint),
    lower: withPoint(committed.lower, lowerPoint),
  };
}

function formingAtr(
  prefix: OhlcvBar[],
  forming: OhlcvBar,
  period: number,
  atrLast: number | null,
  committed: IndicatorPoint[],
): IndicatorPoint[] {
  if (period <= 0 || prefix.length + 1 < period) {
    return EMPTY_POINTS;
  }
  if (prefix.length + 1 === period) {
    let sum = 0;
    for (let index = 0; index < prefix.length; index += 1) {
      const previousClose = index === 0 ? null : prefix[index - 1].close;
      sum += trueRange(prefix[index], previousClose);
    }
    sum += trueRange(forming, prefix[prefix.length - 1]?.close ?? null);
    return withPoint(EMPTY_POINTS, finitePoint(forming.time, sum / period));
  }
  if (atrLast === null || prefix.length === 0) {
    return committed;
  }
  const range = trueRange(forming, prefix[prefix.length - 1].close);
  return withPoint(committed, finitePoint(forming.time, (atrLast * (period - 1) + range) / period));
}

function stochasticValue(rsi: IndicatorPoint[], index: number, stochPeriod: number): number | null {
  if (index < stochPeriod - 1) {
    return null;
  }
  let lowest = rsi[index].value;
  let highest = rsi[index].value;
  for (let offset = 1; offset < stochPeriod; offset += 1) {
    const value = rsi[index - offset].value;
    if (value < lowest) {
      lowest = value;
    }
    if (value > highest) {
      highest = value;
    }
  }
  const range = highest - lowest;
  const raw = range === 0 ? 0 : ((rsi[index].value - lowest) / range) * 100;
  return Number.isFinite(raw) ? raw : null;
}

function stochSeriesFromRsi(rsi: IndicatorPoint[], stochPeriod: number): IndicatorPoint[] {
  const stoch: IndicatorPoint[] = [];
  for (let index = stochPeriod - 1; index < rsi.length; index += 1) {
    const value = stochasticValue(rsi, index, stochPeriod);
    if (value !== null) {
      stoch.push({ time: rsi[index].time, value });
    }
  }
  return stoch;
}

function smaSumAfterPoints(points: IndicatorPoint[], period: number): number {
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    sum += points[index].value;
    if (index >= period) {
      sum -= points[index - period].value;
    }
  }
  return sum;
}

function formingStochasticRsi(
  prefixRsi: IndicatorPoint[],
  formingRsiPoint: IndicatorPoint | null,
  committed: StochasticRsiResult,
  stochPeriod: number,
  kPeriod: number,
  dPeriod: number,
  kSum: number,
  dSum: number,
): StochasticRsiResult {
  if (!formingRsiPoint) {
    return committed;
  }
  const rsiPoints = withPoint(prefixRsi, formingRsiPoint);
  if (stochPeriod <= 0 || kPeriod <= 0 || dPeriod <= 0 || rsiPoints.length < stochPeriod) {
    return EMPTY_STOCH_RSI;
  }
  const stochCount = rsiPoints.length - stochPeriod + 1;
  if (stochCount < kPeriod) {
    return EMPTY_STOCH_RSI;
  }
  const formingStoch = stochasticValue(rsiPoints, rsiPoints.length - 1, stochPeriod);
  if (formingStoch === null) {
    return committed;
  }
  let nextKSum = formingStoch;
  if (stochCount === kPeriod) {
    const stoch = stochSeriesFromRsi(rsiPoints, stochPeriod);
    nextKSum = 0;
    for (const point of stoch) {
      nextKSum += point.value;
    }
  } else {
    const leavingIndex = rsiPoints.length - 1 - kPeriod;
    const leaving = stochasticValue(rsiPoints, leavingIndex, stochPeriod);
    if (leaving === null) {
      return committed;
    }
    nextKSum = kSum + formingStoch - leaving;
  }
  const kPoint = finitePoint(formingRsiPoint.time, nextKSum / kPeriod);
  if (!kPoint) {
    return committed;
  }
  const k = withPoint(committed.k, kPoint);
  if (k.length < dPeriod) {
    return { k, d: EMPTY_POINTS };
  }
  let nextDSum = kPoint.value;
  if (k.length === dPeriod) {
    nextDSum = 0;
    for (const point of k) {
      nextDSum += point.value;
    }
  } else {
    nextDSum = dSum + kPoint.value - k[k.length - 1 - dPeriod].value;
  }
  const dPoint = finitePoint(kPoint.time, nextDSum / dPeriod);
  return { k, d: dPoint ? withPoint(committed.d, dPoint) : committed.d };
}

function applyFormingBar(
  state: IndicatorSeriesState,
  prefix: OhlcvBar[],
  forming: OhlcvBar,
  enabled: EnabledIndicators,
  params: IndicatorParams,
): IndicatorSeries {
  const overlays = { ...EMPTY_OVERLAYS };
  for (const indicator of overlayIndicatorSpecs()) {
    if (indicator.id === "bbands" || !indicator.overlayKind || !enabled[indicator.id]) {
      continue;
    }
    const id = indicator.id as OverlayId;
    const committed = state.committed.overlays[id];
    const period = overlayPeriod(params, id);
    const previous =
      indicator.overlayKind === "ema" ? (committed[committed.length - 1]?.value ?? null) : null;
    const point =
      indicator.overlayKind === "sma"
        ? formingSma(prefix, forming, period, state.smaSums[id])
        : formingEma(prefix, forming, period, previous);
    overlays[id] = withPoint(committed, point);
  }

  const rsiPeriod = indicatorParamValue(params, "rsi", "period");
  const rsiPoint = enabled.rsi ? formingRsi(prefix, forming, state.rsiAverages, rsiPeriod) : null;
  const rsi = enabled.rsi ? withPoint(state.committed.rsi, rsiPoint) : EMPTY_POINTS;
  const extras = {
    bbands: enabled.bbands
      ? formingBollingerBands(
          prefix,
          forming,
          indicatorParamValue(params, "bbands", "period"),
          indicatorParamValue(params, "bbands", "deviation"),
          state.bbSum,
          state.committed.bbands,
        )
      : EMPTY_BBANDS,
    atr: enabled.atr
      ? formingAtr(
          prefix,
          forming,
          indicatorParamValue(params, "atr", "period"),
          state.atrLast,
          state.committed.atr,
        )
      : EMPTY_POINTS,
    stochrsi: enabled.stochrsi
      ? formingStochasticRsi(
          enabled.rsi && indicatorParamValue(params, "stochrsi", "rsiPeriod") === rsiPeriod
            ? state.committed.rsi
            : state.stochRsiPrefix,
          enabled.rsi && indicatorParamValue(params, "stochrsi", "rsiPeriod") === rsiPeriod
            ? rsiPoint
            : formingRsi(
                prefix,
                forming,
                state.stochRsiAverages,
                indicatorParamValue(params, "stochrsi", "rsiPeriod"),
              ),
          state.committed.stochrsi,
          indicatorParamValue(params, "stochrsi", "stochPeriod"),
          indicatorParamValue(params, "stochrsi", "k"),
          indicatorParamValue(params, "stochrsi", "d"),
          state.stochKSum,
          state.stochDSum,
        )
      : EMPTY_STOCH_RSI,
  };

  if (!enabled.macd) {
    return assembleIndicatorSeries(overlays, rsi, EMPTY_MACD, enabled, extras);
  }
  if (!macdParamsValid(params)) {
    return assembleIndicatorSeries(overlays, rsi, EMPTY_MACD, enabled, extras);
  }

  const macd = macdPeriods(params);
  const fast = formingEma(prefix, forming, macd.fast, state.macdEmas.fast);
  const slow = formingEma(prefix, forming, macd.slow, state.macdEmas.slow);
  if (!fast || !slow) {
    return assembleIndicatorSeries(overlays, rsi, state.committed.macd, enabled, extras);
  }

  const macdPoint: IndicatorPoint = { time: forming.time, value: fast.value - slow.value };
  const macdLine = withPoint(state.committed.macd.macd, macdPoint);
  const committedSignal = state.committed.macd.signal;
  const signalCount = committedSignal.length;
  const macdForSignal = state.committed.macd.macd.length + 1;
  let signalPoint: IndicatorPoint | null = null;
  if (macdForSignal === macd.signal) {
    const seedValues = [
      ...state.committed.macd.macd.slice(-(macd.signal - 1)).map((point) => point.value),
      macdPoint.value,
    ];
    const seed = seedValues.reduce((sum, value) => sum + value, 0) / macd.signal;
    signalPoint = { time: forming.time, value: seed };
  } else if (macdForSignal > macd.signal && signalCount > 0) {
    const multiplier = 2 / (macd.signal + 1);
    const previous = committedSignal[committedSignal.length - 1].value;
    signalPoint = {
      time: forming.time,
      value: macdPoint.value * multiplier + previous * (1 - multiplier),
    };
  }

  if (!signalPoint) {
    return assembleIndicatorSeries(
      overlays,
      rsi,
      {
        macd: macdLine,
        signal: state.committed.macd.signal,
        histogram: state.committed.macd.histogram,
      },
      enabled,
      extras,
    );
  }

  const histogramValue = macdPoint.value - signalPoint.value;
  return assembleIndicatorSeries(
    overlays,
    rsi,
    {
      macd: macdLine,
      signal: withPoint(committedSignal, signalPoint),
      histogram: [
        ...state.committed.macd.histogram,
        {
          time: forming.time,
          value: histogramValue,
          color: histogramColor(histogramValue),
        },
      ],
    },
    enabled,
    extras,
  );
}

function buildState(
  bars: OhlcvBar[],
  enabled: EnabledIndicators,
  seriesKey: string,
  params: IndicatorParams,
): IndicatorSeriesState {
  const prefix = bars.length === 0 ? bars : bars.slice(0, -1);
  const macd = macdPeriods(params);
  return {
    seriesKey,
    enabledKey: indicatorEnabledKey(enabled),
    paramsKey: indicatorParamsKey(params),
    prefixKey: chartBarsTimeKey(prefix),
    committed: calculateEnabledIndicators(prefix, enabled, params),
    rsiAverages: enabled.rsi
      ? finalRsiAverages(prefix, indicatorParamValue(params, "rsi", "period"))
      : null,
    macdEmas:
      enabled.macd && macdParamsValid(params)
        ? { fast: lastEma(prefix, macd.fast), slow: lastEma(prefix, macd.slow) }
        : { fast: null, slow: null },
    smaSums: {
      sma20: enabled.sma20 ? smaSumAfter(prefix, overlayPeriod(params, "sma20")) : 0,
      ema20: 0,
      ema50: 0,
    },
    bbSum: enabled.bbands ? smaSumAfter(prefix, indicatorParamValue(params, "bbands", "period")) : 0,
    atrLast: enabled.atr
      ? (calculateAtr(prefix, indicatorParamValue(params, "atr", "period")).at(-1)?.value ?? null)
      : null,
    stochRsiPrefix: enabled.stochrsi
      ? calculateRsi(prefix, indicatorParamValue(params, "stochrsi", "rsiPeriod"))
      : EMPTY_POINTS,
    stochRsiAverages: enabled.stochrsi
      ? finalRsiAverages(prefix, indicatorParamValue(params, "stochrsi", "rsiPeriod"))
      : null,
    stochKSum: enabled.stochrsi
      ? smaSumAfterPoints(
          stochSeriesFromRsi(
            calculateRsi(prefix, indicatorParamValue(params, "stochrsi", "rsiPeriod")),
            indicatorParamValue(params, "stochrsi", "stochPeriod"),
          ),
          indicatorParamValue(params, "stochrsi", "k"),
        )
      : 0,
    stochDSum: enabled.stochrsi
      ? smaSumAfterPoints(
          calculateStochasticRsi(
            prefix,
            indicatorParamValue(params, "stochrsi", "rsiPeriod"),
            indicatorParamValue(params, "stochrsi", "stochPeriod"),
            indicatorParamValue(params, "stochrsi", "k"),
            indicatorParamValue(params, "stochrsi", "d"),
          ).k,
          indicatorParamValue(params, "stochrsi", "d"),
        )
      : 0,
  };
}

export function nextIndicatorSeries(
  previous: IndicatorSeriesState | null,
  bars: OhlcvBar[],
  enabled: EnabledIndicators,
  seriesKey: string,
  paramOverrides?: IndicatorParamOverrides,
): { state: IndicatorSeriesState; series: IndicatorSeries } {
  const params = resolveIndicatorParams(paramOverrides);
  const prefix = bars.length === 0 ? bars : bars.slice(0, -1);
  const enabledKey = indicatorEnabledKey(enabled);
  const paramsKey = indicatorParamsKey(params);
  const prefixKey = chartBarsTimeKey(prefix);
  const reusable =
    previous !== null &&
    previous.seriesKey === seriesKey &&
    previous.enabledKey === enabledKey &&
    previous.paramsKey === paramsKey &&
    previous.prefixKey === prefixKey;
  const state = reusable ? previous : buildState(bars, enabled, seriesKey, params);
  if (bars.length === 0) {
    return { state, series: calculateEnabledIndicators(bars, enabled, params) };
  }
  return {
    state,
    series: applyFormingBar(state, prefix, bars[bars.length - 1], enabled, params),
  };
}
