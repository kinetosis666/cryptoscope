export const OVERLAY_IDS = ["sma20", "ema20", "ema50"] as const;
export const INDICATOR_IDS = [
  "sma20",
  "ema20",
  "ema50",
  "rsi",
  "macd",
  "bbands",
  "atr",
  "stochrsi",
] as const;

export type OverlayId = (typeof OVERLAY_IDS)[number];
export type IndicatorId = (typeof INDICATOR_IDS)[number];

export type IndicatorCategory = "trend" | "momentum" | "volatility" | "volume";
export type IndicatorPlacement = "overlay" | "pane";
export type IndicatorInputField = "open" | "high" | "low" | "close" | "volume";
export type IndicatorOutputKind = "line" | "histogram";

export type IndicatorParamSpec = {
  id: string;
  label: string;
  defaultValue: number;
};

export type IndicatorOutputSpec = {
  id: string;
  label: string;
  kind: IndicatorOutputKind;
  color: string;
};

export type IndicatorReferenceLineSpec = {
  price: number;
  color: string;
  title: string;
};

export type IndicatorScaleSpec = {
  min: number;
  max: number;
};

export type IndicatorSpec = {
  id: IndicatorId;
  label: string;
  description: string;
  category: IndicatorCategory;
  placement: IndicatorPlacement;
  inputs: readonly IndicatorInputField[];
  params: readonly IndicatorParamSpec[];
  outputs: readonly IndicatorOutputSpec[];
  defaultEnabled: boolean;
  overlayKind?: "sma" | "ema";
  referenceLines?: readonly IndicatorReferenceLineSpec[];
  scale?: IndicatorScaleSpec;
};

export type IndicatorParamValues = Record<string, number>;
export type IndicatorParams = Record<IndicatorId, IndicatorParamValues>;
export type IndicatorParamOverrides = Partial<Record<IndicatorId, IndicatorParamValues>>;

export const INDICATOR_REGISTRY: readonly IndicatorSpec[] = [
  {
    id: "sma20",
    label: "SMA 20",
    description: "Simple moving average of closing prices.",
    category: "trend",
    placement: "overlay",
    inputs: ["close"],
    params: [{ id: "period", label: "Period", defaultValue: 20 }],
    outputs: [{ id: "sma", label: "SMA 20", kind: "line", color: "#2962ff" }],
    defaultEnabled: true,
    overlayKind: "sma",
  },
  {
    id: "ema20",
    label: "EMA 20",
    description: "Exponential moving average with faster recent weighting.",
    category: "trend",
    placement: "overlay",
    inputs: ["close"],
    params: [{ id: "period", label: "Period", defaultValue: 20 }],
    outputs: [{ id: "ema", label: "EMA 20", kind: "line", color: "#f0b90b" }],
    defaultEnabled: true,
    overlayKind: "ema",
  },
  {
    id: "ema50",
    label: "EMA 50",
    description: "Slower exponential moving average for the broader trend.",
    category: "trend",
    placement: "overlay",
    inputs: ["close"],
    params: [{ id: "period", label: "Period", defaultValue: 50 }],
    outputs: [{ id: "ema", label: "EMA 50", kind: "line", color: "#e040fb" }],
    defaultEnabled: true,
    overlayKind: "ema",
  },
  {
    id: "rsi",
    label: "RSI 14",
    description: "Relative Strength Index with 30 and 70 reference lines.",
    category: "momentum",
    placement: "pane",
    inputs: ["close"],
    params: [{ id: "period", label: "Period", defaultValue: 14 }],
    outputs: [{ id: "rsi", label: "RSI 14", kind: "line", color: "#7e57c2" }],
    defaultEnabled: true,
    referenceLines: [
      { price: 70, color: "#787b86", title: "70" },
      { price: 30, color: "#787b86", title: "30" },
    ],
    scale: { min: 0, max: 100 },
  },
  {
    id: "macd",
    label: "MACD",
    description: "MACD line, signal line, and histogram in a separate panel.",
    category: "momentum",
    placement: "pane",
    inputs: ["close"],
    params: [
      { id: "fast", label: "Fast", defaultValue: 12 },
      { id: "slow", label: "Slow", defaultValue: 26 },
      { id: "signal", label: "Signal", defaultValue: 9 },
    ],
    outputs: [
      { id: "macd", label: "MACD", kind: "line", color: "#26c6da" },
      { id: "signal", label: "Signal", kind: "line", color: "#f0b90b" },
      { id: "histogram", label: "Hist", kind: "histogram", color: "#089981" },
    ],
    defaultEnabled: true,
  },
  {
    id: "bbands",
    label: "Bollinger Bands",
    description: "SMA middle band with upper and lower standard-deviation bands.",
    category: "volatility",
    placement: "overlay",
    inputs: ["close"],
    params: [
      { id: "period", label: "Period", defaultValue: 20 },
      { id: "deviation", label: "Deviation", defaultValue: 2 },
    ],
    outputs: [
      { id: "middle", label: "BB Middle", kind: "line", color: "#f0b90b" },
      { id: "upper", label: "BB Upper", kind: "line", color: "#26a69a" },
      { id: "lower", label: "BB Lower", kind: "line", color: "#ef5350" },
    ],
    defaultEnabled: false,
  },
  {
    id: "atr",
    label: "ATR 14",
    description: "Average True Range volatility measure with Wilder smoothing.",
    category: "volatility",
    placement: "pane",
    inputs: ["high", "low", "close"],
    params: [{ id: "period", label: "Period", defaultValue: 14 }],
    outputs: [{ id: "atr", label: "ATR 14", kind: "line", color: "#ff9800" }],
    defaultEnabled: false,
  },
  {
    id: "stochrsi",
    label: "Stochastic RSI",
    description: "Stochastic oscillator of RSI on a 0-100 scale with 20 and 80 lines.",
    category: "momentum",
    placement: "pane",
    inputs: ["close"],
    params: [
      { id: "rsiPeriod", label: "RSI", defaultValue: 14 },
      { id: "stochPeriod", label: "Stoch", defaultValue: 14 },
      { id: "k", label: "%K", defaultValue: 3 },
      { id: "d", label: "%D", defaultValue: 3 },
    ],
    outputs: [
      { id: "k", label: "%K", kind: "line", color: "#2962ff" },
      { id: "d", label: "%D", kind: "line", color: "#f0b90b" },
    ],
    defaultEnabled: false,
    referenceLines: [
      { price: 80, color: "#787b86", title: "80" },
      { price: 20, color: "#787b86", title: "20" },
    ],
    scale: { min: 0, max: 100 },
  },
];

const REGISTRY_BY_ID = Object.fromEntries(
  INDICATOR_REGISTRY.map((indicator) => [indicator.id, indicator]),
) as Record<IndicatorId, IndicatorSpec>;

export function getIndicatorSpec(id: IndicatorId): IndicatorSpec {
  return REGISTRY_BY_ID[id];
}

export function overlayIndicatorSpecs(): IndicatorSpec[] {
  return INDICATOR_REGISTRY.filter((indicator) => indicator.placement === "overlay");
}

export function paneIndicatorSpecs(): IndicatorSpec[] {
  return INDICATOR_REGISTRY.filter((indicator) => indicator.placement === "pane");
}

export function defaultIndicatorParams(): IndicatorParams {
  const params = {} as IndicatorParams;
  for (const indicator of INDICATOR_REGISTRY) {
    params[indicator.id] = Object.fromEntries(
      indicator.params.map((param) => [param.id, param.defaultValue]),
    );
  }
  return params;
}

export function resolveIndicatorParams(overrides?: IndicatorParamOverrides): IndicatorParams {
  const params = defaultIndicatorParams();
  if (!overrides) {
    return params;
  }
  for (const id of INDICATOR_IDS) {
    const override = overrides[id];
    if (override) {
      params[id] = { ...params[id], ...override };
    }
  }
  return params;
}

export function indicatorParamValue(
  params: IndicatorParams,
  id: IndicatorId,
  paramId: string,
): number {
  const spec = getIndicatorSpec(id).params.find((param) => param.id === paramId);
  return params[id]?.[paramId] ?? spec?.defaultValue ?? 0;
}

export function indicatorParamsKey(params: IndicatorParams): string {
  return INDICATOR_IDS.map((id) => {
    const spec = getIndicatorSpec(id);
    const values = spec.params
      .map((param) => `${param.id}=${indicatorParamValue(params, id, param.id)}`)
      .join(",");
    return `${id}:${values}`;
  }).join("|");
}

export function defaultEnabledIndicators(): Record<IndicatorId, boolean> {
  return Object.fromEntries(
    INDICATOR_REGISTRY.map((indicator) => [indicator.id, indicator.defaultEnabled]),
  ) as Record<IndicatorId, boolean>;
}

export function indicatorInstanceId(id: IndicatorId): string {
  return id;
}

export function indicatorSeriesId(instanceId: string, outputId: string): string {
  return `${instanceId}:${outputId}`;
}
