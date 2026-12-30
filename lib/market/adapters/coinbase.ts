import type { OhlcvBar, Timeframe } from "../../market-data";
import {
  applyTradeToCandles,
  INTERVAL_SECONDS,
  normalizeCandle,
  pairId,
  parseMarketNumber,
  sortCandles,
} from "../candles";
import { fetchJson } from "../http";
import type { ExchangeAdapter, LiveConnection, MarketPair, Ticker24h, TickerHandlers } from "../types";

const WS_URL = "wss://advanced-trade-ws.coinbase.com";

const CANDLE_LIMIT = 350;

function parseCoinbaseTickerEvent(ticker: {
  product_id?: unknown;
  price?: unknown;
  volume_24_h?: unknown;
  price_percent_chg_24_h?: unknown;
}): { nativeSymbol: string; ticker: Ticker24h } | null {
  if (!ticker.product_id) {
    return null;
  }
  try {
    const lastPrice = parseMarketNumber(ticker.price, "Coinbase ticker price");
    const changePercent = parseMarketNumber(ticker.price_percent_chg_24_h ?? 0, "Coinbase 24h change");
    const volume = parseMarketNumber(ticker.volume_24_h ?? 0, "Coinbase volume");
    const openPrice = changePercent === -100 ? lastPrice : lastPrice / (1 + changePercent / 100);
    return {
      nativeSymbol: String(ticker.product_id),
      ticker: {
        lastPrice,
        openPrice,
        changePercent,
        volume,
        quoteVolume: volume * lastPrice,
      },
    };
  } catch {
    return null;
  }
}

const GRANULARITY: Record<Timeframe, string> = {
  "1m": "ONE_MINUTE",
  "5m": "FIVE_MINUTE",
  "15m": "FIFTEEN_MINUTE",
  "1h": "ONE_HOUR",
  "4h": "FOUR_HOUR",
  "1D": "ONE_DAY",
};

type CoinbaseCandle = {
  start?: unknown;
  open?: unknown;
  high?: unknown;
  low?: unknown;
  close?: unknown;
  volume?: unknown;
};

type CoinbaseProduct = {
  product_id?: unknown;
  base_currency_id?: unknown;
  quote_currency_id?: unknown;
  base_name?: unknown;
  status?: unknown;
  product_type?: unknown;
  trading_disabled?: unknown;
  is_disabled?: unknown;
  price?: unknown;
  price_percentage_change_24h?: unknown;
  volume_24h?: unknown;
  approximate_quote_24h_volume?: unknown;
};

function proxyUrl(path: string, params?: URLSearchParams): string {
  const search = new URLSearchParams({ path });
  if (params) {
    for (const [key, value] of params.entries()) {
      search.set(key, value);
    }
  }
  return `/api/market/coinbase?${search.toString()}`;
}

function toPair(base: string, quote: string, nativeSymbol: string, baseName?: string): MarketPair {
  return {
    id: pairId(base, quote),
    base: base.toUpperCase(),
    quote: quote.toUpperCase(),
    nativeSymbol,
    streamSymbol: nativeSymbol,
    baseName: baseName?.trim() || base.toUpperCase(),
  };
}

export function normalizeCoinbaseCandle(row: unknown): OhlcvBar {
  if (!row || typeof row !== "object") {
    throw new Error("Unexpected Coinbase candle.");
  }
  const candle = row as CoinbaseCandle;
  return normalizeCandle({
    time: parseMarketNumber(candle.start, "Coinbase start"),
    open: parseMarketNumber(candle.open, "Coinbase open"),
    high: parseMarketNumber(candle.high, "Coinbase high"),
    low: parseMarketNumber(candle.low, "Coinbase low"),
    close: parseMarketNumber(candle.close, "Coinbase close"),
    volume: parseMarketNumber(candle.volume, "Coinbase volume"),
  });
}

async function fetchCoinbaseCandles(
  pair: MarketPair,
  timeframe: Timeframe,
  start: number,
  end: number,
  signal?: AbortSignal,
): Promise<OhlcvBar[]> {
  const params = new URLSearchParams({
    granularity: GRANULARITY[timeframe],
    start: String(start),
    end: String(end),
    limit: String(CANDLE_LIMIT),
  });
  const payload = await fetchJson(proxyUrl(`products/${pair.nativeSymbol}/candles`, params), signal);
  if (!payload || typeof payload !== "object" || !("candles" in payload) || !Array.isArray(payload.candles)) {
    throw new Error("Unexpected Coinbase candles response.");
  }
  return sortCandles(payload.candles.map((row) => normalizeCoinbaseCandle(row)));
}

export const coinbaseAdapter: ExchangeAdapter = {
  id: "coinbase",
  name: "Coinbase",
  quoteAsset: "USDT",

  async listPairs(signal) {
    const products: CoinbaseProduct[] = [];
    let cursor = "";

    for (let page = 0; page < 8; page += 1) {
      const params = new URLSearchParams({ limit: "1000", product_type: "SPOT" });
      if (cursor) {
        params.set("cursor", cursor);
      }
      const payload = await fetchJson(proxyUrl("products", params), signal);
      if (!payload || typeof payload !== "object" || !("products" in payload) || !Array.isArray(payload.products)) {
        throw new Error("Unexpected Coinbase products response.");
      }
      products.push(
        ...payload.products.filter((item): item is CoinbaseProduct => Boolean(item) && typeof item === "object"),
      );
      const pagination =
        "pagination" in payload && payload.pagination && typeof payload.pagination === "object"
          ? (payload.pagination as { has_next?: unknown; next_cursor?: unknown })
          : null;
      if (!pagination?.has_next || typeof pagination.next_cursor !== "string" || !pagination.next_cursor) {
        break;
      }
      cursor = pagination.next_cursor;
    }

    return products
      .filter((item) => {
        const status = String(item.status ?? "").toLowerCase();
        const type = String(item.product_type ?? "SPOT").toUpperCase();
        return (
          status === "online" &&
          type === "SPOT" &&
          item.trading_disabled !== true &&
          item.is_disabled !== true
        );
      })
      .map((item) =>
        toPair(
          String(item.base_currency_id),
          String(item.quote_currency_id),
          String(item.product_id),
          typeof item.base_name === "string" ? item.base_name : undefined,
        ),
      )
      .filter((pair) => pair.base && pair.nativeSymbol.includes("-"))
      .sort((left, right) => left.id.localeCompare(right.id));
  },

  async fetchCandles(pair, timeframe, signal) {
    const interval = INTERVAL_SECONDS[timeframe];
    const end = Math.floor(Date.now() / 1000);
    const start = end - interval * CANDLE_LIMIT;
    return fetchCoinbaseCandles(pair, timeframe, start, end, signal);
  },

  async fetchOlderCandles(pair, timeframe, beforeTime, signal) {
    const interval = INTERVAL_SECONDS[timeframe];
    const end = beforeTime;
    const start = end - interval * CANDLE_LIMIT;
    const bars = await fetchCoinbaseCandles(pair, timeframe, start, end, signal);
    const older = bars.filter((bar) => bar.time < beforeTime);
    return {
      bars: older,
      exhausted: older.length === 0,
    };
  },

  async fetchTicker(pair, signal) {
    const payload = await fetchJson(proxyUrl(`products/${pair.nativeSymbol}`), signal);
    if (!payload || typeof payload !== "object") {
      throw new Error("Unexpected Coinbase product response.");
    }
    const product = payload as CoinbaseProduct;
    const lastPrice = parseMarketNumber(product.price, "Coinbase price");
    const changePercent = parseMarketNumber(product.price_percentage_change_24h ?? 0, "Coinbase 24h change");
    const openPrice = changePercent === -100 ? lastPrice : lastPrice / (1 + changePercent / 100);
    const volume = parseMarketNumber(product.volume_24h ?? 0, "Coinbase volume");
    const quoteVolume = parseMarketNumber(
      product.approximate_quote_24h_volume ?? volume * lastPrice,
      "Coinbase quote volume",
    );
    return { lastPrice, openPrice, changePercent, volume, quoteVolume };
  },

  async fetchTickers(pairs, signal) {
    const result: Record<string, Ticker24h> = {};
    await Promise.all(
      pairs.map(async (pair) => {
        result[pair.nativeSymbol] = await coinbaseAdapter.fetchTicker(pair, signal);
      }),
    );
    return result;
  },

  async fetchMarketTickers(pairs, signal) {
    const products: CoinbaseProduct[] = [];
    let cursor = "";

    for (let page = 0; page < 8; page += 1) {
      const params = new URLSearchParams({ limit: "1000", product_type: "SPOT" });
      if (cursor) {
        params.set("cursor", cursor);
      }
      const payload = await fetchJson(proxyUrl("products", params), signal);
      if (!payload || typeof payload !== "object" || !("products" in payload) || !Array.isArray(payload.products)) {
        throw new Error("Unexpected Coinbase products response.");
      }
      products.push(
        ...payload.products.filter((item): item is CoinbaseProduct => Boolean(item) && typeof item === "object"),
      );
      const pagination =
        "pagination" in payload && payload.pagination && typeof payload.pagination === "object"
          ? (payload.pagination as { has_next?: unknown; next_cursor?: unknown })
          : null;
      if (!pagination?.has_next || typeof pagination.next_cursor !== "string" || !pagination.next_cursor) {
        break;
      }
      cursor = pagination.next_cursor;
    }

    const byId = new Map(products.map((product) => [String(product.product_id), product]));
    const result: Record<string, Ticker24h> = {};
    for (const pair of pairs) {
      const product = byId.get(pair.nativeSymbol);
      if (!product) {
        continue;
      }
      try {
        const lastPrice = parseMarketNumber(product.price, "Coinbase price");
        const changePercent = parseMarketNumber(product.price_percentage_change_24h ?? 0, "Coinbase 24h change");
        const openPrice = changePercent === -100 ? lastPrice : lastPrice / (1 + changePercent / 100);
        const volume = parseMarketNumber(product.volume_24h ?? 0, "Coinbase volume");
        const quoteVolume = parseMarketNumber(
          product.approximate_quote_24h_volume ?? volume * lastPrice,
          "Coinbase quote volume",
        );
        result[pair.nativeSymbol] = { lastPrice, openPrice, changePercent, volume, quoteVolume };
      } catch {
        // Skip products with incomplete public stats.
      }
    }
    return result;
  },

  connectTickers(pairs, handlers: TickerHandlers): LiveConnection {
    if (pairs.length === 0) {
      return { close() {} };
    }

    let closed = false;
    let socket: WebSocket | null = null;
    const wanted = new Set(pairs.map((pair) => pair.nativeSymbol));
    const next = new WebSocket(WS_URL);
    socket = next;

    next.onopen = () => {
      if (closed || socket !== next) {
        next.close();
        return;
      }
      next.send(JSON.stringify({ type: "subscribe", channel: "heartbeats" }));
      next.send(
        JSON.stringify({
          type: "subscribe",
          product_ids: pairs.map((pair) => pair.streamSymbol),
          channel: "ticker",
        }),
      );
      handlers.onOpen();
    };

    next.onmessage = (event) => {
      if (closed || socket !== next) {
        return;
      }
      try {
        const payload = JSON.parse(String(event.data)) as {
          channel?: string;
          events?: Array<{
            tickers?: Array<{
              product_id?: unknown;
              price?: unknown;
              volume_24_h?: unknown;
              price_percent_chg_24_h?: unknown;
            }>;
          }>;
        };
        if (payload.channel !== "ticker" || !payload.events) {
          return;
        }
        for (const item of payload.events) {
          for (const ticker of item.tickers ?? []) {
            const parsed = parseCoinbaseTickerEvent(ticker);
            if (!parsed || !wanted.has(parsed.nativeSymbol)) {
              continue;
            }
            handlers.onTicker(parsed.nativeSymbol, parsed.ticker);
          }
        }
      } catch {
        // Ignore malformed public ticker payloads.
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
      handlers.onClose();
    };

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

  connectLive(pair, timeframe, handlers): LiveConnection {
    let closed = false;
    let socket: WebSocket | null = null;
    let bars: OhlcvBar[] = [];

    const next = new WebSocket(WS_URL);
    socket = next;

    next.onopen = () => {
      if (closed || socket !== next) {
        next.close();
        return;
      }
      next.send(JSON.stringify({ type: "subscribe", channel: "heartbeats" }));
      next.send(
        JSON.stringify({
          type: "subscribe",
          product_ids: [pair.streamSymbol],
          channel: "market_trades",
        }),
      );
      next.send(
        JSON.stringify({
          type: "subscribe",
          product_ids: [pair.streamSymbol],
          channel: "ticker",
        }),
      );
      handlers.onOpen();
    };

    next.onmessage = (event) => {
      if (closed || socket !== next) {
        return;
      }
      try {
        const payload = JSON.parse(String(event.data)) as {
          channel?: string;
          timestamp?: string;
          events?: Array<{
            type?: string;
            trades?: Array<{ price?: unknown; size?: unknown; time?: unknown }>;
            tickers?: Array<{ product_id?: unknown; price?: unknown }>;
          }>;
        };
        if (!payload.events) {
          return;
        }

        const emitTrade = (trade: { time: number; price: number; size: number }) => {
          if (handlers.onTrade) {
            handlers.onTrade(trade);
            return;
          }
          bars = applyTradeToCandles(bars, trade, timeframe);
          const last = bars[bars.length - 1];
          if (last) {
            handlers.onCandle(last);
          }
        };

        if (payload.channel === "ticker") {
          const time = Math.floor(new Date(String(payload.timestamp ?? Date.now())).getTime() / 1000);
          for (const item of payload.events) {
            for (const ticker of item.tickers ?? []) {
              if (ticker.product_id && String(ticker.product_id) !== pair.streamSymbol) {
                continue;
              }
              emitTrade({
                time: Number.isFinite(time) ? time : Math.floor(Date.now() / 1000),
                price: parseMarketNumber(ticker.price, "Coinbase ticker price"),
                size: 0,
              });
            }
          }
          return;
        }

        if (payload.channel !== "market_trades") {
          return;
        }
        for (const item of payload.events) {
          if (item.type === "snapshot") {
            continue;
          }
          for (const trade of item.trades ?? []) {
            const price = parseMarketNumber(trade.price, "Coinbase trade price");
            const size = parseMarketNumber(trade.size, "Coinbase trade size");
            const time = Math.floor(new Date(String(trade.time)).getTime() / 1000);
            if (!Number.isFinite(time)) {
              continue;
            }
            emitTrade({ time, price, size });
          }
        }
      } catch {
        // Ignore malformed public trade payloads.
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
      handlers.onClose();
    };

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
