import type { OhlcvBar, Timeframe } from "../market-data";

export const INTERVAL_SECONDS: Record<Timeframe, number> = {
  "1m": 60,
  "5m": 300,
  "15m": 900,
  "1h": 3600,
  "4h": 14400,
  "1D": 86400,
};

export function parseMarketNumber(value: unknown, label: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid ${label}.`);
  }
  return parsed;
}

export function toUnixSeconds(value: number): number {
  return value > 1_000_000_000_000 ? Math.floor(value / 1000) : Math.floor(value);
}

export function normalizeCandle(input: {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}): OhlcvBar {
  const open = input.open;
  const close = input.close;
  return {
    time: toUnixSeconds(input.time),
    open,
    high: Math.max(input.high, open, close),
    low: Math.min(input.low, open, close),
    close,
    volume: input.volume,
  };
}

export function sortCandles(bars: OhlcvBar[]): OhlcvBar[] {
  const unique = new Map<number, OhlcvBar>();
  for (const bar of bars) {
    unique.set(bar.time, bar);
  }
  return [...unique.values()].sort((left, right) => left.time - right.time);
}

export function applyCandleUpdate(bars: OhlcvBar[], candle: OhlcvBar): OhlcvBar[] {
  if (bars.length === 0) {
    return [candle];
  }

  const last = bars[bars.length - 1];
  if (candle.time === last.time) {
    const next = bars.slice();
    next[next.length - 1] = candle;
    return next;
  }

  if (candle.time > last.time) {
    return [...bars, candle];
  }

  const index = bars.findIndex((bar) => bar.time === candle.time);
  if (index === -1) {
    return bars;
  }

  const next = bars.slice();
  next[index] = candle;
  return next;
}

export function applyTradeToCandles(
  bars: OhlcvBar[],
  trade: { time: number; price: number; size: number },
  timeframe: Timeframe,
): OhlcvBar[] {
  const interval = INTERVAL_SECONDS[timeframe];
  const bucket = Math.floor(toUnixSeconds(trade.time) / interval) * interval;
  const last = bars[bars.length - 1];

  if (!last || bucket > last.time) {
    return [
      ...bars,
      normalizeCandle({
        time: bucket,
        open: trade.price,
        high: trade.price,
        low: trade.price,
        close: trade.price,
        volume: trade.size,
      }),
    ];
  }

  if (bucket < last.time) {
    return bars;
  }

  return applyCandleUpdate(bars, {
    time: last.time,
    open: last.open,
    high: Math.max(last.high, trade.price),
    low: Math.min(last.low, trade.price),
    close: trade.price,
    volume: last.volume + trade.size,
  });
}

export function changeFromOpen(lastPrice: number, openPrice: number): number {
  if (openPrice === 0) {
    return 0;
  }
  return ((lastPrice - openPrice) / openPrice) * 100;
}

export function pairId(base: string, quote: string): string {
  return `${base.toUpperCase()}/${quote.toUpperCase()}`;
}
