import type { OlderCandlePage } from "./history";
import type { OhlcvBar, Timeframe } from "../market-data";

export const EXCHANGE_IDS = ["binance", "coinbase", "kraken"] as const;

export type ExchangeId = (typeof EXCHANGE_IDS)[number];

export type MarketPair = {
  id: string;
  base: string;
  quote: string;
  nativeSymbol: string;
  streamSymbol: string;
  baseName?: string;
};

export type Ticker24h = {
  lastPrice: number;
  openPrice: number;
  changePercent: number;
  volume: number;
  quoteVolume: number;
};

export type TickerHandlers = {
  onTicker: (nativeSymbol: string, ticker: Ticker24h) => void;
  onOpen: () => void;
  onClose: () => void;
  onError: () => void;
};

export type LiveTrade = {
  time: number;
  price: number;
  size: number;
};

export type LiveHandlers = {
  onCandle: (candle: OhlcvBar) => void;
  onTrade?: (trade: LiveTrade) => void;
  onOpen: () => void;
  onClose: () => void;
  onError: () => void;
};

export type LiveConnection = {
  close: () => void;
};

export type ExchangeAdapter = {
  id: ExchangeId;
  name: string;
  quoteAsset: string;
  listPairs: (signal?: AbortSignal) => Promise<MarketPair[]>;
  fetchCandles: (pair: MarketPair, timeframe: Timeframe, signal?: AbortSignal) => Promise<OhlcvBar[]>;
  fetchOlderCandles?: (
    pair: MarketPair,
    timeframe: Timeframe,
    beforeTime: number,
    signal?: AbortSignal,
  ) => Promise<OlderCandlePage>;
  fetchTicker: (pair: MarketPair, signal?: AbortSignal) => Promise<Ticker24h>;
  fetchTickers: (pairs: MarketPair[], signal?: AbortSignal) => Promise<Record<string, Ticker24h>>;
  fetchMarketTickers: (pairs: MarketPair[], signal?: AbortSignal) => Promise<Record<string, Ticker24h>>;
  connectTickers: (pairs: MarketPair[], handlers: TickerHandlers) => LiveConnection;
  connectLive: (pair: MarketPair, timeframe: Timeframe, handlers: LiveHandlers) => LiveConnection;
};

export const WATCHLIST_EXCHANGES = ["binance", "kraken"] as const;
export type WatchlistExchangeId = (typeof WATCHLIST_EXCHANGES)[number];

export type WatchlistItem = {
  exchangeId: WatchlistExchangeId;
  pairId: string;
  base: string;
  quote: string;
  nativeSymbol: string;
  streamSymbol: string;
};

export function watchlistKey(exchangeId: string, pairId: string): string {
  return `${exchangeId}:${pairId}`;
}

export const DEFAULT_PAIR_IDS = ["BTC/USDT", "BTC/USDC", "BTC/USD", "ETH/USDT"] as const;
export const PREFERRED_QUOTES = ["USDT", "USDC", "USD", "EUR"] as const;
export const CATALOG_CACHE_MS = 5 * 60 * 1000;
