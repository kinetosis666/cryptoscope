export {
  BINANCE_INTERVAL,
  LIVE_SYMBOL,
  fetchKlines,
  fetchTicker24h,
  klineStreamUrl,
} from "./market/binance-compat";
export { applyCandleUpdate as applyKlineUpdate, changeFromOpen } from "./market/candles";
export { normalizeBinanceKlineEvent as normalizeKlineEvent, normalizeBinanceKlineRow as normalizeKlineRow } from "./market/adapters/binance";
export type { Ticker24h } from "./market/types";

export const BINANCE_REST_BASE = "https://api.binance.com";
export const BINANCE_REST_FALLBACK = "https://data-api.binance.vision";
export const BINANCE_WS_BASE = "wss://stream.binance.com:9443";
export const BINANCE_WS_FALLBACK = "wss://data-stream.binance.vision";
export const KLINE_LIMIT = 500;
