import type { OhlcvBar, Timeframe } from "../../market-data";
import { normalizeCandle, pairId, parseMarketNumber, sortCandles } from "../candles";
import { apiMarketError, invalidMarketError } from "../errors";
import { fetchJson } from "../http";
import type {
  ExchangeAdapter,
  LiveConnection,
  MarketPair,
  Ticker24h,
  TickerHandlers,
} from "../types";

const REST_BASE = "https://api.kraken.com/0/public";
const WS_URL = "wss://ws.kraken.com/v2";
const KRAKEN_TICKER_SUBSCRIBE_SIZE = 100;

const INTERVAL_MINUTES: Record<Timeframe, number> = {
  "1m": 1,
  "5m": 5,
  "15m": 15,
  "1h": 60,
  "4h": 240,
  "1D": 1440,
};

type KrakenPairInfo = {
  altname?: unknown;
  wsname?: unknown;
  base?: unknown;
  quote?: unknown;
  status?: unknown;
};

function displayBase(base: string): string {
  const normalized = base.toUpperCase();
  if (normalized === "XXBT" || normalized === "XBT") {
    return "BTC";
  }
  if (normalized === "XETH") {
    return "ETH";
  }
  if (normalized === "XXRP") {
    return "XRP";
  }
  if (normalized === "XXLM") {
    return "XLM";
  }
  if (normalized === "XXDG" || normalized === "XDG") {
    return "DOGE";
  }
  return normalized;
}

function displayQuote(quote: string): string {
  const normalized = quote.toUpperCase();
  if (normalized === "ZUSD" || normalized === "USD") {
    return "USD";
  }
  if (normalized === "ZEUR" || normalized === "EUR") {
    return "EUR";
  }
  if (normalized === "ZGBP" || normalized === "GBP") {
    return "GBP";
  }
  if (normalized === "ZAUD" || normalized === "AUD") {
    return "AUD";
  }
  if (normalized === "ZCAD" || normalized === "CAD") {
    return "CAD";
  }
  if (normalized === "ZJPY" || normalized === "JPY") {
    return "JPY";
  }
  if (normalized === "USDT" || normalized === "ZUSDT") {
    return "USDT";
  }
  if (normalized === "USDC") {
    return "USDC";
  }
  if (normalized === "XXBT" || normalized === "XBT") {
    return "BTC";
  }
  if (normalized === "XETH") {
    return "ETH";
  }
  if (normalized === "XXDG" || normalized === "XDG") {
    return "DOGE";
  }
  return normalized;
}

function toPair(
  base: string,
  quote: string,
  nativeSymbol: string,
  streamSymbol: string,
): MarketPair {
  return {
    id: pairId(base, quote),
    base,
    quote,
    nativeSymbol,
    streamSymbol,
    baseName: base,
  };
}

export function readKrakenResult(payload: unknown, label: string): Record<string, unknown> {
  if (!payload || typeof payload !== "object") {
    throw invalidMarketError(`Unexpected Kraken ${label} response.`);
  }

  const body = payload as { error?: unknown; result?: unknown };
  const errors = krakenErrorMessages(body.error);
  if (errors.length > 0) {
    throw apiMarketError(`Kraken API error: ${errors.join("; ")}`);
  }
  if (!body.result || typeof body.result !== "object") {
    throw invalidMarketError(`Unexpected Kraken ${label} response.`);
  }
  return body.result as Record<string, unknown>;
}

export function parseKrakenOhlcRows(payload: unknown): unknown[] {
  const result = readKrakenResult(payload, "OHLC");
  const rows = Object.entries(result).find(([key]) => key !== "last")?.[1];
  if (!Array.isArray(rows) || rows.length === 0) {
    throw invalidMarketError("Kraken returned no OHLC rows.");
  }
  return rows;
}

function krakenErrorMessages(error: unknown): string[] {
  if (typeof error === "string" && error.trim()) {
    return [error.trim()];
  }
  if (!Array.isArray(error)) {
    return [];
  }
  return error
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function normalizeKrakenCandle(row: unknown): OhlcvBar {
  if (!Array.isArray(row) || row.length < 7) {
    throw new Error("Unexpected Kraken OHLC row.");
  }
  return normalizeCandle({
    time: parseMarketNumber(row[0], "Kraken time"),
    open: parseMarketNumber(row[1], "Kraken open"),
    high: parseMarketNumber(row[2], "Kraken high"),
    low: parseMarketNumber(row[3], "Kraken low"),
    close: parseMarketNumber(row[4], "Kraken close"),
    volume: parseMarketNumber(row[6], "Kraken volume"),
  });
}

export function normalizeKrakenOhlcEvent(payload: unknown, pair: MarketPair, timeframe: Timeframe): OhlcvBar[] {
  if (!payload || typeof payload !== "object") {
    return [];
  }
  const event = payload as {
    channel?: string;
    data?: Array<{
      symbol?: string;
      open?: unknown;
      high?: unknown;
      low?: unknown;
      close?: unknown;
      volume?: unknown;
      interval?: unknown;
      interval_begin?: unknown;
    }>;
  };
  if (event.channel !== "ohlc" || !Array.isArray(event.data)) {
    return [];
  }

  return event.data
    .filter((item) => item.symbol === pair.streamSymbol)
    .filter((item) => Number(item.interval) === INTERVAL_MINUTES[timeframe])
    .map((item) =>
      normalizeCandle({
        time: Math.floor(new Date(String(item.interval_begin)).getTime() / 1000),
        open: parseMarketNumber(item.open, "Kraken open"),
        high: parseMarketNumber(item.high, "Kraken high"),
        low: parseMarketNumber(item.low, "Kraken low"),
        close: parseMarketNumber(item.close, "Kraken close"),
        volume: parseMarketNumber(item.volume, "Kraken volume"),
      }),
    );
}

export const krakenAdapter: ExchangeAdapter = {
  id: "kraken",
  name: "Kraken",
  quoteAsset: "USDT",

  async listPairs(signal) {
    const payload = await fetchJson(`${REST_BASE}/AssetPairs`, signal);
    const result = readKrakenResult(payload, "asset pairs");

    return Object.entries(result as Record<string, KrakenPairInfo>)
      .map(([nativeSymbol, info]) => {
        if (String(info.status ?? "online") !== "online") {
          return null;
        }
        const wsname = typeof info.wsname === "string" ? info.wsname : "";
        const [wsBase, wsQuote] = wsname.includes("/") ? wsname.split("/") : [];
        const base = displayBase(wsBase || String(info.base ?? ""));
        const quote = displayQuote(wsQuote || String(info.quote ?? ""));
        const streamSymbol = `${base}/${quote}`;
        return toPair(base, quote, nativeSymbol, streamSymbol);
      })
      .filter((pair): pair is MarketPair => pair !== null)
      .filter((pair) => pair.quote.length > 0 && pair.base.length > 0 && !pair.nativeSymbol.includes("."))
      .sort((left, right) => left.id.localeCompare(right.id));
  },

  async fetchCandles(pair, timeframe, signal) {
    // Public OHLC returns at most 720 completed candles plus the current candle.
    // The `since` parameter cannot retrieve older history from this endpoint.
    // Repeated requests stay inside that same window. Older candles require a
    // separate verified source such as Kraken's downloadable OHLCVT files.
    const params = new URLSearchParams({
      pair: pair.nativeSymbol,
      interval: String(INTERVAL_MINUTES[timeframe]),
    });
    const payload = await fetchJson(`${REST_BASE}/OHLC?${params.toString()}`, signal);
    return sortCandles(parseKrakenOhlcRows(payload).map((row) => normalizeKrakenCandle(row)));
  },

  async fetchTicker(pair, signal) {
    const tickers = await krakenAdapter.fetchTickers([pair], signal);
    const ticker = tickers[pair.nativeSymbol];
    if (!ticker) {
      throw new Error("Kraken ticker missing.");
    }
    return ticker;
  },

  async fetchTickers(pairs, signal) {
    if (pairs.length === 0) {
      return {};
    }
    const params = new URLSearchParams({ pair: pairs.map((pair) => pair.nativeSymbol).join(",") });
    const payload = await fetchJson(`${REST_BASE}/Ticker?${params.toString()}`, signal);
    const result = readKrakenResult(payload, "ticker") as Record<
      string,
      { c?: unknown; o?: unknown; v?: unknown; p?: unknown }
    >;
    const values = Object.values(result);
    const mapped: Record<string, Ticker24h> = {};
    pairs.forEach((pair, index) => {
      const ticker = result[pair.nativeSymbol] ?? values[index];
      if (ticker) {
        mapped[pair.nativeSymbol] = parseKrakenTicker(ticker);
      }
    });
    return mapped;
  },

  async fetchMarketTickers(pairs, signal) {
    if (pairs.length === 0) {
      return {};
    }
    const payload = await fetchJson(`${REST_BASE}/Ticker`, signal);
    const result = readKrakenResult(payload, "market ticker") as Record<
      string,
      { c?: unknown; o?: unknown; v?: unknown; p?: unknown }
    >;
    const mapped: Record<string, Ticker24h> = {};
    for (const pair of pairs) {
      const ticker = result[pair.nativeSymbol];
      if (ticker) {
        mapped[pair.nativeSymbol] = parseKrakenTicker(ticker);
      }
    }
    return mapped;
  },

  connectLive(pair, timeframe, handlers): LiveConnection {
    let closed = false;
    let socket: WebSocket | null = null;
    const next = new WebSocket(WS_URL);
    socket = next;

    next.onopen = () => {
      if (closed || socket !== next) {
        next.close();
        return;
      }
      next.send(
        JSON.stringify({
          method: "subscribe",
          params: {
            channel: "ohlc",
            symbol: [pair.streamSymbol],
            interval: INTERVAL_MINUTES[timeframe],
          },
        }),
      );
      handlers.onOpen();
    };

    next.onmessage = (event) => {
      if (closed || socket !== next) {
        return;
      }
      try {
        const candles = normalizeKrakenOhlcEvent(JSON.parse(String(event.data)) as unknown, pair, timeframe);
        for (const candle of candles) {
          handlers.onCandle(candle);
        }
      } catch {
        // Ignore malformed public OHLC payloads.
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

  connectTickers(pairs, handlers: TickerHandlers): LiveConnection {
    if (pairs.length === 0) {
      return { close() {} };
    }

    let closed = false;
    let socket: WebSocket | null = null;
    const next = new WebSocket(WS_URL);
    socket = next;
    const byStream = new Map(pairs.map((pair) => [pair.streamSymbol, pair.nativeSymbol]));

    next.onopen = () => {
      if (closed || socket !== next) {
        next.close();
        return;
      }
      const symbols = pairs.map((pair) => pair.streamSymbol);
      for (let index = 0; index < symbols.length; index += KRAKEN_TICKER_SUBSCRIBE_SIZE) {
        next.send(
          JSON.stringify({
            method: "subscribe",
            params: {
              channel: "ticker",
              symbol: symbols.slice(index, index + KRAKEN_TICKER_SUBSCRIBE_SIZE),
            },
          }),
        );
      }
      handlers.onOpen();
    };

    next.onmessage = (event) => {
      if (closed || socket !== next) {
        return;
      }
      try {
        const payload = JSON.parse(String(event.data)) as {
          channel?: string;
          data?: Array<{
            symbol?: string;
            last?: unknown;
            volume?: unknown;
            change_pct?: unknown;
            vwap?: unknown;
          }>;
        };
        if (payload.channel !== "ticker" || !Array.isArray(payload.data)) {
          return;
        }
        for (const item of payload.data) {
          const nativeSymbol = item.symbol ? byStream.get(item.symbol) : undefined;
          if (!nativeSymbol) {
            continue;
          }
          const lastPrice = parseMarketNumber(item.last, "Kraken last price");
          const changePercent = parseMarketNumber(item.change_pct, "Kraken 24h change");
          const volume = parseMarketNumber(item.volume, "Kraken volume");
          const openPrice = changePercent === -100 ? lastPrice : lastPrice / (1 + changePercent / 100);
          const vwap = item.vwap === undefined ? lastPrice : parseMarketNumber(item.vwap, "Kraken vwap");
          handlers.onTicker(nativeSymbol, {
            lastPrice,
            openPrice,
            changePercent,
            volume,
            quoteVolume: volume * vwap,
          });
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
};

function parseKrakenTicker(ticker: { c?: unknown; o?: unknown; v?: unknown; p?: unknown }): Ticker24h {
  const lastPrice = parseMarketNumber(Array.isArray(ticker.c) ? ticker.c[0] : ticker.c, "Kraken last price");
  const openPrice = parseMarketNumber(ticker.o, "Kraken open price");
  const volume = parseMarketNumber(Array.isArray(ticker.v) ? ticker.v[1] : ticker.v, "Kraken 24h volume");
  const vwap = parseMarketNumber(Array.isArray(ticker.p) ? ticker.p[1] : ticker.p, "Kraken vwap");
  return {
    lastPrice,
    openPrice,
    changePercent: openPrice === 0 ? 0 : ((lastPrice - openPrice) / openPrice) * 100,
    volume,
    quoteVolume: volume * vwap,
  };
}
