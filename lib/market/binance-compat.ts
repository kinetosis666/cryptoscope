import type { Timeframe } from "../market-data";
import { binanceAdapter } from "./adapters/binance";
import type { MarketPair } from "./types";

export const LIVE_SYMBOL = "BTCUSDT";

export const BINANCE_INTERVAL: Record<Timeframe, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
  "1D": "1d",
};

function pairFromSymbol(symbol: string): MarketPair {
  const quote = symbol.endsWith("USDT") ? "USDT" : symbol.slice(-3);
  const base = symbol.slice(0, symbol.length - quote.length);
  return {
    id: `${base}/${quote}`,
    base,
    quote,
    nativeSymbol: symbol,
    streamSymbol: symbol.toLowerCase(),
  };
}

export function klineStreamUrl(symbol: string, timeframe: Timeframe, base = "wss://stream.binance.com:9443"): string {
  return `${base}/ws/${symbol.toLowerCase()}@kline_${BINANCE_INTERVAL[timeframe]}`;
}

export async function fetchKlines(symbol: string, timeframe: Timeframe, signal?: AbortSignal) {
  return binanceAdapter.fetchCandles(pairFromSymbol(symbol), timeframe, signal);
}

export async function fetchTicker24h(symbol: string, signal?: AbortSignal) {
  return binanceAdapter.fetchTicker(pairFromSymbol(symbol), signal);
}
