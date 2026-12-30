export const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "1D"] as const;

export type Timeframe = (typeof TIMEFRAMES)[number];

export function normalizeTimeframe(value: string): Timeframe | null {
  const canonical = value === "1d" ? "1D" : value;
  return (TIMEFRAMES as readonly string[]).includes(canonical) ? (canonical as Timeframe) : null;
}
export type ChartType = "candles" | "line";
export type MarketSymbol = "BTC" | "ETH" | "SOL";

export type OhlcvBar = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

export type MarketQuote = {
  symbol: MarketSymbol;
  pair: string;
  price: number;
  change: number;
};

const INTERVAL_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1D": 86400,
};

const BAR_COUNT: Record<Timeframe, number> = {
  "1m": 1500,
  "5m": 800,
  "15m": 600,
  "1h": 500,
  "4h": 400,
  "1D": 365,
};

const BASE_PRICE: Record<MarketSymbol, number> = {
  BTC: 97240,
  ETH: 3418,
  SOL: 178.4,
};

const VOLATILITY: Record<Timeframe, number> = {
  "1m": 0.0011,
  "5m": 0.002,
  "15m": 0.0032,
  "1h": 0.0055,
  "4h": 0.01,
  "1D": 0.024,
};

const ANCHOR_SECONDS = Math.floor(Date.UTC(2026, 11, 30, 12, 0, 0) / 1000);

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function roundPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

export function generateOhlcv(symbol: MarketSymbol, timeframe: Timeframe): OhlcvBar[] {
  const interval = INTERVAL_SECONDS[timeframe];
  const count = BAR_COUNT[timeframe];
  const end = ANCHOR_SECONDS - (ANCHOR_SECONDS % interval);
  const start = end - interval * (count - 1);
  const random = mulberry32(hashSeed(`${symbol}:${timeframe}:cryptoscope`));
  const base = BASE_PRICE[symbol];
  const volatility = VOLATILITY[timeframe];
  let price = base * (0.97 + random() * 0.06);
  const bars: OhlcvBar[] = [];

  for (let index = 0; index < count; index += 1) {
    const reversion = ((base - price) / base) * 0.04;
    const drift = (random() - 0.5) * volatility * 2 + reversion;
    const open = price;
    const close = Math.max(0.01, open * (1 + drift));
    const upper = Math.max(open, close);
    const lower = Math.min(open, close);
    const high = upper * (1 + random() * volatility * 0.85);
    const low = Math.max(0.01, lower * (1 - random() * volatility * 0.85));
    const volumeBase = symbol === "BTC" ? 180 : symbol === "ETH" ? 2400 : 48000;
    const volume =
      volumeBase * (0.35 + random() * 1.4) * (interval / 60) * (0.85 + random() * 0.3);

    const openPrice = roundPrice(open);
    const closePrice = roundPrice(close);
    const highPrice = roundPrice(Math.max(high, open, close));
    const lowPrice = roundPrice(Math.min(low, open, close));

    bars.push({
      time: start + index * interval,
      open: openPrice,
      high: Math.max(highPrice, openPrice, closePrice),
      low: Math.min(lowPrice, openPrice, closePrice),
      close: closePrice,
      volume: Math.max(1, Math.round(volume)),
    });
    price = close;
  }

  return bars;
}

export function quoteFromBars(bars: OhlcvBar[], timeframe: Timeframe): { price: number; change: number } {
  const last = bars[bars.length - 1];
  if (!last) {
    return { price: 0, change: 0 };
  }
  const barsInDay = Math.max(1, Math.round(86400 / INTERVAL_SECONDS[timeframe]));
  const previous = bars[Math.max(0, bars.length - 1 - barsInDay)] ?? last;
  const change = previous.close === 0 ? 0 : ((last.close - previous.close) / previous.close) * 100;
  return { price: last.close, change };
}

export const WATCHLIST: MarketQuote[] = (["BTC", "ETH", "SOL"] as const).map((symbol) => {
  const bars = generateOhlcv(symbol, "1h");
  const quote = quoteFromBars(bars, "1h");
  return {
    symbol,
    pair: `${symbol}/USDT`,
    price: quote.price,
    change: quote.change,
  };
});

export function formatPrice(value: number): string {
  const digits = value >= 1000 ? 2 : value >= 1 ? 4 : 6;
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  });
}

export function formatChange(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatVolume(value: number): string {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`;
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`;
  }
  if (value >= 10) {
    return value.toFixed(0);
  }
  return value.toFixed(2);
}
