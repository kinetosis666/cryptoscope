import type { OhlcvBar, Timeframe } from "../../market-data";
import { normalizeCandle, pairId, parseMarketNumber, sortCandles } from "../candles";
import { fetchJsonWithFallback } from "../http";
import type {
  ExchangeAdapter,
  LiveConnection,
  LiveHandlers,
  MarketPair,
  Ticker24h,
  TickerHandlers,
} from "../types";

const REST_BASE = "https://api.binance.com";
const REST_FALLBACK = "https://data-api.binance.vision";
const WS_BASE = "wss://stream.binance.com:9443";
const WS_FALLBACK = "wss://data-stream.binance.vision";
const KLINE_LIMIT = 1000;
export const BINANCE_COMBINED_TICKER_LIMIT = 40;

function parseBinanceTickerEvent(data: unknown): { nativeSymbol: string; ticker: Ticker24h } | null {
  if (!data || typeof data !== "object") {
    return null;
  }
  const row = data as Record<string, unknown>;
  if ((row.e !== "24hrTicker" && row.e !== "1dTicker") || typeof row.s !== "string") {
    return null;
  }
  try {
    return {
      nativeSymbol: row.s,
      ticker: {
        lastPrice: parseMarketNumber(row.c, "Binance last price"),
        openPrice: parseMarketNumber(row.o, "Binance open price"),
        changePercent: parseMarketNumber(row.P, "Binance 24h change"),
        volume: parseMarketNumber(row.v, "Binance volume"),
        quoteVolume: parseMarketNumber(row.q, "Binance quote volume"),
      },
    };
  } catch {
    return null;
  }
}

function binanceTickerEvents(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (!payload || typeof payload !== "object") {
    return [];
  }
  const wrapped = payload as { data?: unknown };
  if (Array.isArray(wrapped.data)) {
    return wrapped.data;
  }
  if (wrapped.data) {
    return [wrapped.data];
  }
  return [];
}

const INTERVAL: Record<Timeframe, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
  "1D": "1d",
};

type BinanceKlineRow = [number, string, string, string, string, string, ...unknown[]];

type KlineEvent = {
  e?: string;
  k?: {
    t?: number;
    i?: string;
    o?: string;
    h?: string;
    l?: string;
    c?: string;
    v?: string;
  };
};

function toPair(base: string, quote: string, nativeSymbol: string): MarketPair {
  return {
    id: pairId(base, quote),
    base: base.toUpperCase(),
    quote: quote.toUpperCase(),
    nativeSymbol,
    streamSymbol: nativeSymbol.toLowerCase(),
    baseName: base.toUpperCase(),
  };
}

export function normalizeBinanceKlineRow(row: unknown): OhlcvBar {
  if (!Array.isArray(row) || row.length < 6) {
    throw new Error("Unexpected Binance kline row.");
  }
  const kline = row as BinanceKlineRow;
  return normalizeCandle({
    time: parseMarketNumber(kline[0], "Binance open time"),
    open: parseMarketNumber(kline[1], "Binance open"),
    high: parseMarketNumber(kline[2], "Binance high"),
    low: parseMarketNumber(kline[3], "Binance low"),
    close: parseMarketNumber(kline[4], "Binance close"),
    volume: parseMarketNumber(kline[5], "Binance volume"),
  });
}

export function normalizeBinanceKlineEvent(payload: unknown, timeframe: Timeframe): OhlcvBar | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }
  const event = payload as KlineEvent;
  if (event.e !== "kline" || !event.k) {
    return null;
  }
  if (event.k.i && event.k.i !== INTERVAL[timeframe]) {
    return null;
  }
  return normalizeCandle({
    time: parseMarketNumber(event.k.t, "Binance kline start"),
    open: parseMarketNumber(event.k.o, "Binance open"),
    high: parseMarketNumber(event.k.h, "Binance high"),
    low: parseMarketNumber(event.k.l, "Binance low"),
    close: parseMarketNumber(event.k.c, "Binance close"),
    volume: parseMarketNumber(event.k.v, "Binance volume"),
  });
}

async function binanceGet(path: string, signal?: AbortSignal): Promise<unknown> {
  return fetchJsonWithFallback(`${REST_BASE}${path}`, `${REST_FALLBACK}${path}`, signal);
}

async function fetchBinanceKlines(
  pair: MarketPair,
  timeframe: Timeframe,
  options: { endTimeMs?: number; limit?: number },
  signal?: AbortSignal,
): Promise<OhlcvBar[]> {
  const params = new URLSearchParams({
    symbol: pair.nativeSymbol,
    interval: INTERVAL[timeframe],
    limit: String(Math.min(options.limit ?? KLINE_LIMIT, KLINE_LIMIT)),
  });
  if (options.endTimeMs !== undefined) {
    params.set("endTime", String(options.endTimeMs));
  }
  const payload = await binanceGet(`/api/v3/klines?${params.toString()}`, signal);
  if (!Array.isArray(payload)) {
    throw new Error("Unexpected Binance kline response.");
  }
  return sortCandles(payload.map((row) => normalizeBinanceKlineRow(row)));
}

export const binanceAdapter: ExchangeAdapter = {
  id: "binance",
  name: "Binance",
  quoteAsset: "USDT",

  async listPairs(signal) {
    const payload = await binanceGet("/api/v3/exchangeInfo", signal);
    if (!payload || typeof payload !== "object" || !("symbols" in payload) || !Array.isArray(payload.symbols)) {
      throw new Error("Unexpected Binance exchange info.");
    }

    return payload.symbols
      .filter((item): item is { symbol: string; baseAsset: string; quoteAsset: string; status: string } => {
        if (!item || typeof item !== "object") {
          return false;
        }
        const row = item as Record<string, unknown>;
        return (
          typeof row.symbol === "string" &&
          typeof row.baseAsset === "string" &&
          typeof row.quoteAsset === "string" &&
          row.status === "TRADING" &&
          row.isSpotTradingAllowed !== false
        );
      })
      .map((item) => toPair(item.baseAsset, item.quoteAsset, item.symbol))
      .sort((left, right) => left.id.localeCompare(right.id));
  },

  async fetchCandles(pair, timeframe, signal) {
    return fetchBinanceKlines(pair, timeframe, { limit: KLINE_LIMIT }, signal);
  },

  async fetchOlderCandles(pair, timeframe, beforeTime, signal) {
    const bars = await fetchBinanceKlines(
      pair,
      timeframe,
      {
        limit: KLINE_LIMIT,
        endTimeMs: beforeTime * 1000 - 1,
      },
      signal,
    );
    const older = bars.filter((bar) => bar.time < beforeTime);
    return {
      bars: older,
      exhausted: older.length === 0 || bars.length < KLINE_LIMIT,
    };
  },

  async fetchTicker(pair, signal) {
    const params = new URLSearchParams({ symbol: pair.nativeSymbol });
    const payload = await binanceGet(`/api/v3/ticker/24hr?${params.toString()}`, signal);
    return parseBinanceTicker(payload);
  },

  async fetchTickers(pairs, signal) {
    const result: Record<string, Ticker24h> = {};
    for (let index = 0; index < pairs.length; index += 50) {
      const chunk = pairs.slice(index, index + 50);
      const params = new URLSearchParams({
        symbols: JSON.stringify(chunk.map((pair) => pair.nativeSymbol)),
      });
      const payload = await binanceGet(`/api/v3/ticker/24hr?${params.toString()}`, signal);
      if (!Array.isArray(payload)) {
        throw new Error("Unexpected Binance ticker batch response.");
      }
      for (const row of payload) {
        if (!row || typeof row !== "object" || !("symbol" in row) || typeof row.symbol !== "string") {
          continue;
        }
        result[row.symbol] = parseBinanceTicker(row);
      }
    }
    return result;
  },

  async fetchMarketTickers(pairs, signal) {
    const payload = await binanceGet("/api/v3/ticker/24hr", signal);
    if (!Array.isArray(payload)) {
      throw new Error("Unexpected Binance market ticker response.");
    }
    const wanted = new Set(pairs.map((pair) => pair.nativeSymbol));
    const result: Record<string, Ticker24h> = {};
    for (const row of payload) {
      if (!row || typeof row !== "object" || !("symbol" in row) || typeof row.symbol !== "string") {
        continue;
      }
      if (!wanted.has(row.symbol)) {
        continue;
      }
      result[row.symbol] = parseBinanceTicker(row);
    }
    return result;
  },

  connectLive(pair, timeframe, handlers: LiveHandlers): LiveConnection {
    let closed = false;
    let usingFallback = false;
    let socket: WebSocket | null = null;

    const open = () => {
      if (closed) {
        return;
      }
      const base = usingFallback ? WS_FALLBACK : WS_BASE;
      const next = new WebSocket(`${base}/ws/${pair.streamSymbol}@kline_${INTERVAL[timeframe]}`);
      socket = next;

      next.onopen = () => {
        if (closed || socket !== next) {
          next.close();
          return;
        }
        handlers.onOpen();
      };
      next.onmessage = (event) => {
        if (closed || socket !== next) {
          return;
        }
        try {
          const candle = normalizeBinanceKlineEvent(JSON.parse(String(event.data)) as unknown, timeframe);
          if (candle) {
            handlers.onCandle(candle);
          }
        } catch {
          // Keep the last good candle if a public payload is malformed.
        }
      };
      next.onerror = () => {
        if (!closed && socket === next) {
          handlers.onError();
        }
      };
      next.onclose = () => {
        if (closed || socket !== next) {
          return;
        }
        socket = null;
        if (!usingFallback) {
          usingFallback = true;
          open();
          return;
        }
        handlers.onClose();
      };
    };

    open();

    return {
      close() {
        closed = true;
        if (!socket) {
          return;
        }
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close();
        }
        socket = null;
      },
    };
  },

  connectTickers(pairs, handlers: TickerHandlers): LiveConnection {
    if (pairs.length === 0) {
      return { close() {} };
    }

    let closed = false;
    let usingFallback = false;
    let socket: WebSocket | null = null;
    const wanted = new Set(pairs.map((pair) => pair.nativeSymbol));
    const streams =
      pairs.length > BINANCE_COMBINED_TICKER_LIMIT
        ? "!ticker_1d@arr"
        : pairs.map((pair) => `${pair.streamSymbol}@ticker`).join("/");

    const open = () => {
      if (closed) {
        return;
      }
      const base = usingFallback ? WS_FALLBACK : WS_BASE;
      const next = new WebSocket(`${base}/stream?streams=${streams}`);
      socket = next;

      next.onopen = () => {
        if (closed || socket !== next) {
          next.close();
          return;
        }
        handlers.onOpen();
      };
      next.onmessage = (event) => {
        if (closed || socket !== next) {
          return;
        }
        try {
          for (const item of binanceTickerEvents(JSON.parse(String(event.data)))) {
            const parsed = parseBinanceTickerEvent(item);
            if (!parsed || !wanted.has(parsed.nativeSymbol)) {
              continue;
            }
            handlers.onTicker(parsed.nativeSymbol, parsed.ticker);
          }
        } catch {
          // Keep the last good ticker if a public payload is malformed.
        }
      };
      next.onerror = () => {
        if (!closed && socket === next) {
          handlers.onError();
        }
      };
      next.onclose = () => {
        if (closed || socket !== next) {
          return;
        }
        socket = null;
        if (!usingFallback) {
          usingFallback = true;
          open();
          return;
        }
        handlers.onClose();
      };
    };

    open();

    return {
      close() {
        closed = true;
        if (!socket) {
          return;
        }
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
          socket.close();
        }
        socket = null;
      },
    };
  },
};

function parseBinanceTicker(payload: unknown): Ticker24h {
  if (!payload || typeof payload !== "object") {
    throw new Error("Unexpected Binance ticker response.");
  }
  const ticker = payload as {
    lastPrice?: unknown;
    openPrice?: unknown;
    priceChangePercent?: unknown;
    volume?: unknown;
    quoteVolume?: unknown;
  };
  return {
    lastPrice: parseMarketNumber(ticker.lastPrice, "Binance last price"),
    openPrice: parseMarketNumber(ticker.openPrice, "Binance open price"),
    changePercent: parseMarketNumber(ticker.priceChangePercent, "Binance 24h change"),
    volume: parseMarketNumber(ticker.volume, "Binance volume"),
    quoteVolume: parseMarketNumber(ticker.quoteVolume, "Binance quote volume"),
  };
}
