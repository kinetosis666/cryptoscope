import type { OhlcvBar } from "@/lib/market-data";
import {
  defaultEnabledIndicators,
  getIndicatorSpec,
  INDICATOR_REGISTRY,
  overlayIndicatorSpecs,
  type IndicatorId,
  type OverlayId,
} from "@/lib/indicator-engine";

export {
  INDICATOR_IDS,
  OVERLAY_IDS,
  type IndicatorId,
  type OverlayId,
} from "@/lib/indicator-engine";

export type IndicatorPoint = {
  time: number;
  value: number;
};

export type HistogramPoint = {
  time: number;
  value: number;
  color: string;
};

export type IndicatorDefinition = {
  id: OverlayId;
  label: string;
  period: number;
  kind: "sma" | "ema";
  color: string;
};

export type MenuIndicator = {
  id: IndicatorId;
  label: string;
  color: string;
};

export const INDICATORS: IndicatorDefinition[] = overlayIndicatorSpecs()
  .filter((indicator) => indicator.overlayKind === "sma" || indicator.overlayKind === "ema")
  .map((indicator) => ({
    id: indicator.id as OverlayId,
    label: indicator.label,
    period: indicator.params[0]?.defaultValue ?? 0,
    kind: indicator.overlayKind ?? "sma",
    color: indicator.outputs[0]?.color ?? "#2962ff",
  }));

export const MENU_INDICATORS: MenuIndicator[] = INDICATOR_REGISTRY.map((indicator) => ({
  id: indicator.id,
  label: indicator.label,
  color: indicator.outputs[0]?.color ?? "#2962ff",
}));

export type EnabledIndicators = Record<IndicatorId, boolean>;

export const DEFAULT_ENABLED_INDICATORS: EnabledIndicators = defaultEnabledIndicators();

export const DEFAULT_RSI_PERIOD = getIndicatorSpec("rsi").params[0]?.defaultValue ?? 14;
export const DEFAULT_MACD_FAST =
  getIndicatorSpec("macd").params.find((param) => param.id === "fast")?.defaultValue ?? 12;
export const DEFAULT_MACD_SLOW =
  getIndicatorSpec("macd").params.find((param) => param.id === "slow")?.defaultValue ?? 26;
export const DEFAULT_MACD_SIGNAL =
  getIndicatorSpec("macd").params.find((param) => param.id === "signal")?.defaultValue ?? 9;

export type MacdResult = {
  macd: IndicatorPoint[];
  signal: IndicatorPoint[];
  histogram: HistogramPoint[];
};

function closesOf(bars: OhlcvBar[]): number[] {
  return bars.map((bar) => bar.close);
}

export function calculateSma(bars: OhlcvBar[], period: number): IndicatorPoint[] {
  if (period <= 0 || bars.length < period) {
    return [];
  }

  const closes = closesOf(bars);
  const points: IndicatorPoint[] = [];
  let sum = 0;

  for (let index = 0; index < closes.length; index += 1) {
    sum += closes[index];
    if (index >= period) {
      sum -= closes[index - period];
    }
    if (index >= period - 1) {
      points.push({
        time: bars[index].time,
        value: sum / period,
      });
    }
  }

  return points;
}

export function calculateEma(bars: OhlcvBar[], period: number): IndicatorPoint[] {
  return calculateEmaFromValues(
    bars.map((bar) => ({ time: bar.time, value: bar.close })),
    period,
  );
}

export function calculateEmaFromValues(points: IndicatorPoint[], period: number): IndicatorPoint[] {
  if (period <= 0 || points.length < period) {
    return [];
  }

  const multiplier = 2 / (period + 1);
  let seed = 0;
  for (let index = 0; index < period; index += 1) {
    seed += points[index].value;
  }

  let ema = seed / period;
  const result: IndicatorPoint[] = [
    {
      time: points[period - 1].time,
      value: ema,
    },
  ];

  for (let index = period; index < points.length; index += 1) {
    ema = points[index].value * multiplier + ema * (1 - multiplier);
    result.push({
      time: points[index].time,
      value: ema,
    });
  }

  return result;
}

export function calculateIndicator(bars: OhlcvBar[], indicator: IndicatorDefinition): IndicatorPoint[] {
  return indicator.kind === "sma"
    ? calculateSma(bars, indicator.period)
    : calculateEma(bars, indicator.period);
}

function rsiFromAverages(avgGain: number, avgLoss: number): number {
  if (avgLoss === 0) {
    return avgGain === 0 ? 50 : 100;
  }
  if (avgGain === 0) {
    return 0;
  }
  const relativeStrength = avgGain / avgLoss;
  return 100 - 100 / (1 + relativeStrength);
}

export function calculateRsi(bars: OhlcvBar[], period = DEFAULT_RSI_PERIOD): IndicatorPoint[] {
  if (period <= 0 || bars.length <= period) {
    return [];
  }

  const closes = closesOf(bars);
  let gainSum = 0;
  let lossSum = 0;

  for (let index = 1; index <= period; index += 1) {
    const change = closes[index] - closes[index - 1];
    if (change >= 0) {
      gainSum += change;
    } else {
      lossSum -= change;
    }
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  const points: IndicatorPoint[] = [
    {
      time: bars[period].time,
      value: rsiFromAverages(avgGain, avgLoss),
    },
  ];

  for (let index = period + 1; index < closes.length; index += 1) {
    const change = closes[index] - closes[index - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    points.push({
      time: bars[index].time,
      value: rsiFromAverages(avgGain, avgLoss),
    });
  }

  return points;
}

export function calculateMacd(
  bars: OhlcvBar[],
  fastPeriod = DEFAULT_MACD_FAST,
  slowPeriod = DEFAULT_MACD_SLOW,
  signalPeriod = DEFAULT_MACD_SIGNAL,
): MacdResult {
  if (fastPeriod <= 0 || slowPeriod <= 0 || signalPeriod <= 0 || fastPeriod >= slowPeriod) {
    return { macd: [], signal: [], histogram: [] };
  }

  const fast = calculateEma(bars, fastPeriod);
  const slow = calculateEma(bars, slowPeriod);
  if (slow.length === 0) {
    return { macd: [], signal: [], histogram: [] };
  }

  const fastByTime = new Map(fast.map((point) => [point.time, point.value]));
  const macd: IndicatorPoint[] = [];
  for (const point of slow) {
    const fastValue = fastByTime.get(point.time);
    if (fastValue === undefined) {
      continue;
    }
    macd.push({
      time: point.time,
      value: fastValue - point.value,
    });
  }

  const signal = calculateEmaFromValues(macd, signalPeriod);
  const macdByTime = new Map(macd.map((point) => [point.time, point.value]));
  const histogram: HistogramPoint[] = signal.map((point) => {
    const macdValue = macdByTime.get(point.time) ?? 0;
    const value = macdValue - point.value;
    return {
      time: point.time,
      value,
      color: value >= 0 ? "rgba(8, 153, 129, 0.7)" : "rgba(242, 54, 69, 0.7)",
    };
  });

  return { macd, signal, histogram };
}

export type BollingerBandsResult = {
  middle: IndicatorPoint[];
  upper: IndicatorPoint[];
  lower: IndicatorPoint[];
};

export type StochasticRsiResult = {
  k: IndicatorPoint[];
  d: IndicatorPoint[];
};

function finiteNumber(value: number): number | null {
  return Number.isFinite(value) ? value : null;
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

export function calculateBollingerBands(
  bars: OhlcvBar[],
  period = 20,
  deviation = 2,
): BollingerBandsResult {
  if (period <= 0 || deviation < 0 || bars.length < period) {
    return { middle: [], upper: [], lower: [] };
  }

  const middle = calculateSma(bars, period);
  const upper: IndicatorPoint[] = [];
  const lower: IndicatorPoint[] = [];

  for (let index = 0; index < middle.length; index += 1) {
    const window = bars.slice(index, index + period).map((bar) => bar.close);
    const mean = middle[index]?.value ?? 0;
    const stdev = populationStdev(window, mean);
    const offset = deviation * stdev;
    const upperValue = finiteNumber(mean + offset);
    const lowerValue = finiteNumber(mean - offset);
    if (upperValue === null || lowerValue === null) {
      continue;
    }
    upper.push({ time: middle[index].time, value: upperValue });
    lower.push({ time: middle[index].time, value: lowerValue });
  }

  return { middle, upper, lower };
}

export function trueRange(bar: OhlcvBar, previousClose: number | null): number {
  const range = bar.high - bar.low;
  if (previousClose === null) {
    return range;
  }
  return Math.max(range, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose));
}

export function calculateAtr(bars: OhlcvBar[], period = 14): IndicatorPoint[] {
  if (period <= 0 || bars.length < period) {
    return [];
  }

  const ranges: number[] = [];
  for (let index = 0; index < bars.length; index += 1) {
    const previousClose = index === 0 ? null : bars[index - 1].close;
    ranges.push(trueRange(bars[index], previousClose));
  }

  let atr = 0;
  for (let index = 0; index < period; index += 1) {
    atr += ranges[index];
  }
  atr /= period;

  const first = finiteNumber(atr);
  if (first === null) {
    return [];
  }

  const points: IndicatorPoint[] = [{ time: bars[period - 1].time, value: first }];
  for (let index = period; index < bars.length; index += 1) {
    atr = (atr * (period - 1) + ranges[index]) / period;
    const value = finiteNumber(atr);
    if (value === null) {
      continue;
    }
    points.push({ time: bars[index].time, value });
  }
  return points;
}

function smaFromPoints(points: IndicatorPoint[], period: number): IndicatorPoint[] {
  if (period <= 0 || points.length < period) {
    return [];
  }
  const result: IndicatorPoint[] = [];
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    sum += points[index].value;
    if (index >= period) {
      sum -= points[index - period].value;
    }
    if (index >= period - 1) {
      const value = finiteNumber(sum / period);
      if (value !== null) {
        result.push({ time: points[index].time, value });
      }
    }
  }
  return result;
}

export function calculateStochasticRsi(
  bars: OhlcvBar[],
  rsiPeriod = 14,
  stochPeriod = 14,
  kPeriod = 3,
  dPeriod = 3,
): StochasticRsiResult {
  if (rsiPeriod <= 0 || stochPeriod <= 0 || kPeriod <= 0 || dPeriod <= 0) {
    return { k: [], d: [] };
  }

  const rsi = calculateRsi(bars, rsiPeriod);
  if (rsi.length < stochPeriod) {
    return { k: [], d: [] };
  }

  const stoch: IndicatorPoint[] = [];
  for (let index = stochPeriod - 1; index < rsi.length; index += 1) {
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
    const value = finiteNumber(raw);
    if (value === null) {
      continue;
    }
    stoch.push({ time: rsi[index].time, value });
  }

  const k = smaFromPoints(stoch, kPeriod);
  const d = smaFromPoints(k, dPeriod);
  return { k, d };
}

export function latestIndicatorValue(points: IndicatorPoint[]): number | null {
  const last = points[points.length - 1];
  return last ? last.value : null;
}

export function latestMacdValues(result: MacdResult): {
  macd: number | null;
  signal: number | null;
  histogram: number | null;
} {
  return {
    macd: latestIndicatorValue(result.macd),
    signal: latestIndicatorValue(result.signal),
    histogram: result.histogram[result.histogram.length - 1]?.value ?? null,
  };
}
