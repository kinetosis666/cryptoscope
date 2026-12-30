import assert from "node:assert/strict";
import test from "node:test";
import { TIMEFRAMES, type Timeframe } from "../market-data.ts";
import { BINANCE_COMBINED_TICKER_LIMIT, binanceAdapter, normalizeBinanceKlineEvent, normalizeBinanceKlineRow } from "./adapters/binance.ts";
import { coinbaseAdapter, normalizeCoinbaseCandle } from "./adapters/coinbase.ts";
import { krakenAdapter, normalizeKrakenCandle, normalizeKrakenOhlcEvent, parseKrakenOhlcRows, readKrakenResult } from "./adapters/kraken.ts";
import { formatMarketDataError, MarketDataError } from "./errors.ts";
import { fetchJson } from "./http.ts";

test("Binance kline rows convert milliseconds to chart seconds", () => {
  const candle = normalizeBinanceKlineRow([
    1_700_000_000_000,
    "10",
    "12",
    "9",
    "11",
    "4",
  ]);
  assert.equal(candle.time, 1_700_000_000);
  assert.equal(candle.close, 11);
});

const BTC_PAIR = {
  id: "BTC/USDT",
  base: "BTC",
  quote: "USDT",
  nativeSymbol: "BTCUSDT",
  streamSymbol: "btcusdt",
};

function kline(timeMs: number, close: string) {
  return [timeMs, "10", "12", "9", close, "4"];
}

test("Binance older kline pages use endTime and drop the overlapping candle", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input) => {
    const url = String(input);
    urls.push(url);
    return new Response(JSON.stringify([kline(1_700_000_000_000, "11"), kline(1_700_003_600_000, "12")]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const page = await binanceAdapter.fetchOlderCandles?.(BTC_PAIR, "1h", 1_700_003_600);
    assert.equal(page?.bars.length, 1);
    assert.equal(page?.bars[0]?.time, 1_700_000_000);
    assert.equal(page?.exhausted, true);
    assert.match(urls[0] ?? "", /endTime=1700003599999/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance older kline requests stop when the abort signal is already aborted", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (_input, init) => {
    calls += 1;
    if (init?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return new Response("[]", { status: 200 });
  }) as typeof fetch;

  try {
    const abort = new AbortController();
    abort.abort();
    await assert.rejects(() => binanceAdapter.fetchOlderCandles?.(BTC_PAIR, "1h", 1_700_003_600, abort.signal));
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Binance kline events ignore other intervals", () => {
  const candle = normalizeBinanceKlineEvent(
    {
      e: "kline",
      k: { t: 1_700_000_000_000, i: "1m", o: "1", h: "1", l: "1", c: "1", v: "1" },
    },
    "1h",
  );
  assert.equal(candle, null);
});

test("Coinbase candles keep unix-second starts", () => {
  const candle = normalizeCoinbaseCandle({
    start: "1700000000",
    open: "10",
    high: "12",
    low: "9",
    close: "11",
    volume: "3",
  });
  assert.equal(candle.time, 1_700_000_000);
  assert.equal(candle.volume, 3);
});

test("Kraken OHLC rows use index 6 as volume", () => {
  const candle = normalizeKrakenCandle([1700000000, "10", "12", "9", "11", "10.5", "8", 4]);
  assert.equal(candle.time, 1_700_000_000);
  assert.equal(candle.volume, 8);
});

test("Kraken websocket OHLC uses interval_begin and BTC/USDT", () => {
  const candles = normalizeKrakenOhlcEvent(
    {
      channel: "ohlc",
      data: [
        {
          symbol: "BTC/USDT",
          open: 10,
          high: 12,
          low: 9,
          close: 11,
          volume: 2,
          interval: 60,
          interval_begin: "2023-11-14T22:13:20.000000000Z",
        },
      ],
    },
    {
      id: "BTC/USDT",
      base: "BTC",
      quote: "USDT",
      nativeSymbol: "XBTUSDT",
      streamSymbol: "BTC/USDT",
    },
    "1h",
  );
  assert.equal(candles.length, 1);
  assert.equal(candles[0]?.close, 11);
});

test("Kraken API error arrays are rejected even when a result object exists", () => {
  assert.throws(
    () =>
      readKrakenResult(
        { error: ["EQuery:Unknown asset pair"], result: { XXBTZUSD: [] } },
        "OHLC",
      ),
    (error: unknown) =>
      error instanceof MarketDataError &&
      error.kind === "api" &&
      error.message === "Kraken API error: EQuery:Unknown asset pair",
  );
});

test("Kraken OHLC errors are not treated as empty history", () => {
  assert.throws(
    () => parseKrakenOhlcRows({ error: ["EGeneral:Internal error"] }),
    /Kraken API error: EGeneral:Internal error/,
  );
  assert.throws(
    () => parseKrakenOhlcRows({ error: [], result: { XXBTZUSD: [], last: 1 } }),
    /Kraken returned no OHLC rows/,
  );
  assert.throws(() => parseKrakenOhlcRows({ error: [], result: null }), /Unexpected Kraken OHLC response/);
});

test("Kraken OHLC rows are read from a successful payload", () => {
  const rows = parseKrakenOhlcRows({
    error: [],
    result: {
      XXBTZUSD: [[1700000000, "10", "12", "9", "11", "10.5", "8", 4]],
      last: 1700000000,
    },
  });
  assert.equal(rows.length, 1);
});

test("market data errors distinguish network, HTTP, and invalid responses", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch;
    await assert.rejects(() => fetchJson("https://api.kraken.com/0/public/OHLC"), (error: unknown) => {
      return (
        error instanceof MarketDataError &&
        error.kind === "network" &&
        /Network error/.test(error.message)
      );
    });

    globalThis.fetch = (async () => new Response("nope", { status: 503 })) as typeof fetch;
    await assert.rejects(() => fetchJson("https://api.kraken.com/0/public/OHLC"), (error: unknown) => {
      return error instanceof MarketDataError && error.kind === "http" && error.status === 503;
    });

    globalThis.fetch = (async () => new Response("<html>bad</html>", { status: 200 })) as typeof fetch;
    await assert.rejects(() => fetchJson("https://api.kraken.com/0/public/OHLC"), (error: unknown) => {
      return error instanceof MarketDataError && error.kind === "invalid";
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(
    formatMarketDataError(new TypeError("Failed to fetch"), "fallback"),
    "Network error while loading market data. Check the connection and retry.",
  );
});

const BINANCE_INTERVAL: Record<Timeframe, string> = {
  "1m": "1m",
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "4h": "4h",
  "1D": "1d",
};

const KRAKEN_INTERVAL: Record<Timeframe, string> = {
  "1m": "1",
  "5m": "5",
  "15m": "15",
  "1h": "60",
  "4h": "240",
  "1D": "1440",
};

const COINBASE_GRANULARITY: Record<Timeframe, string> = {
  "1m": "ONE_MINUTE",
  "5m": "FIVE_MINUTE",
  "15m": "FIFTEEN_MINUTE",
  "1h": "ONE_HOUR",
  "4h": "FOUR_HOUR",
  "1D": "ONE_DAY",
};

const KRAKEN_PAIR = {
  id: "BTC/USD",
  base: "BTC",
  quote: "USD",
  nativeSymbol: "XBTUSD",
  streamSymbol: "BTC/USD",
};

const COINBASE_PAIR = {
  id: "BTC/USD",
  base: "BTC",
  quote: "USD",
  nativeSymbol: "BTC-USD",
  streamSymbol: "BTC-USD",
};

test("exchange candle requests use the selected timeframe interval", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.includes("binance") || url.includes("binance.vision")) {
      return new Response(JSON.stringify([[1_700_000_000_000, "10", "12", "9", "11", "4"]]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("kraken.com")) {
      return new Response(
        JSON.stringify({
          error: [],
          result: { XXBTZUSD: [[1_700_000_000, "10", "12", "9", "11", "10.5", "8", 4]], last: 1_700_000_000 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({
        candles: [{ start: "1700000000", open: "10", high: "12", low: "9", close: "11", volume: "3" }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    for (const timeframe of TIMEFRAMES) {
      urls.length = 0;
      await binanceAdapter.fetchCandles(BTC_PAIR, timeframe);
      assert.match(urls[0] ?? "", new RegExp(`interval=${BINANCE_INTERVAL[timeframe]}(?:&|$)`));

      urls.length = 0;
      await krakenAdapter.fetchCandles(KRAKEN_PAIR, timeframe);
      assert.match(urls[0] ?? "", new RegExp(`interval=${KRAKEN_INTERVAL[timeframe]}(?:&|$)`));

      urls.length = 0;
      await coinbaseAdapter.fetchCandles(COINBASE_PAIR, timeframe);
      assert.match(urls[0] ?? "", new RegExp(`granularity=${COINBASE_GRANULARITY[timeframe]}(?:&|$)`));
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  readyState = 0;
  sent: string[] = [];
  onopen: ((event?: unknown) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: ((event?: unknown) => void) | null = null;
  onclose: ((event?: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
    queueMicrotask(() => {
      this.readyState = 1;
      this.onopen?.({});
    });
  }

  send(data: string) {
    this.sent.push(String(data));
  }

  close() {
    this.readyState = 3;
    this.onclose?.({});
  }
}

test("live subscriptions renew with the selected timeframe", async () => {
  const originalWebSocket = globalThis.WebSocket;
  FakeWebSocket.instances = [];
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;

  const handlers = {
    onCandle() {},
    onOpen() {},
    onClose() {},
    onError() {},
  };

  try {
    for (const timeframe of TIMEFRAMES) {
      FakeWebSocket.instances = [];
      const first = binanceAdapter.connectLive(BTC_PAIR, timeframe, handlers);
      await Promise.resolve();
      assert.match(FakeWebSocket.instances[0]?.url ?? "", new RegExp(`@kline_${BINANCE_INTERVAL[timeframe]}$`));
      first.close();

      FakeWebSocket.instances = [];
      const kraken = krakenAdapter.connectLive(KRAKEN_PAIR, timeframe, handlers);
      await Promise.resolve();
      const subscribe = JSON.parse(FakeWebSocket.instances[0]?.sent[0] ?? "{}") as {
        params?: { interval?: number };
      };
      assert.equal(subscribe.params?.interval, Number(KRAKEN_INTERVAL[timeframe]));
      kraken.close();
    }

    FakeWebSocket.instances = [];
    const hourly = binanceAdapter.connectLive(BTC_PAIR, "1h", handlers);
    await Promise.resolve();
    hourly.close();
    const minute = binanceAdapter.connectLive(BTC_PAIR, "1m", handlers);
    await Promise.resolve();
    assert.match(FakeWebSocket.instances[0]?.url ?? "", /@kline_1h$/);
    assert.match(FakeWebSocket.instances[1]?.url ?? "", /@kline_1m$/);
    minute.close();
  } finally {
    globalThis.WebSocket = originalWebSocket;
  }
});

test("daily timeframe maps to each exchange API interval", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.includes("binance") || url.includes("binance.vision")) {
      return new Response(JSON.stringify([[1_700_000_000_000, "10", "12", "9", "11", "4"]]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("kraken.com")) {
      return new Response(
        JSON.stringify({
          error: [],
          result: { XXBTZUSD: [[1_700_000_000, "10", "12", "9", "11", "10.5", "8", 4]], last: 1_700_000_000 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(
      JSON.stringify({
        candles: [{ start: "1700000000", open: "10", high: "12", low: "9", close: "11", volume: "3" }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    await binanceAdapter.fetchCandles(BTC_PAIR, "1D");
    assert.match(urls[0] ?? "", /interval=1d(?:&|$)/);
    assert.doesNotMatch(urls[0] ?? "", /interval=1D(?:&|$)/);

    urls.length = 0;
    await krakenAdapter.fetchCandles(KRAKEN_PAIR, "1D");
    assert.match(urls[0] ?? "", /interval=1440(?:&|$)/);

    urls.length = 0;
    await coinbaseAdapter.fetchCandles(COINBASE_PAIR, "1D");
    assert.match(urls[0] ?? "", /granularity=ONE_DAY(?:&|$)/);
    assert.match(urls[0] ?? "", /limit=350(?:&|$)/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Coinbase older candles request the previous 350-bar window", async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (input) => {
    urls.push(String(input));
    return new Response(
      JSON.stringify({
        candles: [
          { start: "1700086400", open: "10", high: "12", low: "9", close: "11", volume: "3" },
          { start: "1700000000", open: "10", high: "12", low: "9", close: "12", volume: "3" },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const page = await coinbaseAdapter.fetchOlderCandles?.(COINBASE_PAIR, "1D", 1_700_086_400);
    assert.equal(page?.bars.length, 1);
    assert.equal(page?.bars[0]?.time, 1_700_000_000);
    assert.equal(page?.exhausted, false);
    assert.match(urls[0] ?? "", /granularity=ONE_DAY/);
    assert.match(urls[0] ?? "", /end=1700086400/);
    assert.match(urls[0] ?? "", /start=1669846400/);
    assert.match(urls[0] ?? "", /limit=350/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("ticker subscriptions share one connection per exchange", async () => {
  const originalWebSocket = globalThis.WebSocket;
  FakeWebSocket.instances = [];
  globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;

  const tickers: Array<{ symbol: string; lastPrice: number }> = [];
  const handlers = {
    onTicker(symbol: string, ticker: { lastPrice: number }) {
      tickers.push({ symbol, lastPrice: ticker.lastPrice });
    },
    onOpen() {},
    onClose() {},
    onError() {},
  };

  try {
    const binance = binanceAdapter.connectTickers([BTC_PAIR], handlers);
    await Promise.resolve();
    assert.equal(FakeWebSocket.instances.length, 1);
    assert.match(FakeWebSocket.instances[0]?.url ?? "", /btcusdt@ticker/);
    FakeWebSocket.instances[0]?.onmessage?.({
      data: JSON.stringify({
        data: { e: "24hrTicker", s: "BTCUSDT", c: "48111", o: "47000", P: "2.3", v: "10", q: "480000" },
      }),
    });
    binance.close();

    const manyPairs = Array.from({ length: BINANCE_COMBINED_TICKER_LIMIT + 1 }, (_, index) => ({
      id: `C${index}/USDT`,
      base: `C${index}`,
      quote: "USDT",
      nativeSymbol: `C${index}USDT`,
      streamSymbol: `c${index}usdt`,
    }));
    FakeWebSocket.instances = [];
    const allMarket = binanceAdapter.connectTickers(manyPairs, handlers);
    await Promise.resolve();
    assert.equal(FakeWebSocket.instances.length, 1);
    assert.match(FakeWebSocket.instances[0]?.url ?? "", /!ticker_1d@arr/);
    FakeWebSocket.instances[0]?.onmessage?.({
      data: JSON.stringify({
        data: [{ e: "1dTicker", s: "C0USDT", c: "12", o: "10", P: "20", v: "3", q: "36" }],
      }),
    });
    allMarket.close();

    FakeWebSocket.instances = [];
    const kraken = krakenAdapter.connectTickers([KRAKEN_PAIR], handlers);
    await Promise.resolve();
    assert.equal(FakeWebSocket.instances.length, 1);
    const krakenSubscribe = JSON.parse(FakeWebSocket.instances[0]?.sent[0] ?? "{}") as {
      params?: { channel?: string; symbol?: string[] };
    };
    assert.equal(krakenSubscribe.params?.channel, "ticker");
    assert.deepEqual(krakenSubscribe.params?.symbol, ["BTC/USD"]);
    FakeWebSocket.instances[0]?.onmessage?.({
      data: JSON.stringify({
        channel: "ticker",
        data: [{ symbol: "BTC/USD", last: 48050, volume: 8, change_pct: 1.5, vwap: 47900 }],
      }),
    });
    kraken.close();

    FakeWebSocket.instances = [];
    const coinbase = coinbaseAdapter.connectTickers([COINBASE_PAIR], handlers);
    await Promise.resolve();
    assert.equal(FakeWebSocket.instances.length, 1);
    const coinbaseSubscribe = FakeWebSocket.instances[0]?.sent
      .map((item) => JSON.parse(item) as { channel?: string; product_ids?: string[] })
      .find((item) => item.channel === "ticker");
    assert.deepEqual(coinbaseSubscribe?.product_ids, ["BTC-USD"]);
    FakeWebSocket.instances[0]?.onmessage?.({
      data: JSON.stringify({
        channel: "ticker",
        events: [
          {
            tickers: [
              {
                product_id: "BTC-USD",
                price: "48200",
                volume_24_h: "15",
                price_percent_chg_24_h: "1.2",
              },
            ],
          },
        ],
      }),
    });
    coinbase.close();

    assert.deepEqual(
      tickers.map((item) => item.symbol),
      ["BTCUSDT", "C0USDT", "XBTUSD", "BTC-USD"],
    );
    assert.deepEqual(
      tickers.map((item) => item.lastPrice),
      [48111, 12, 48050, 48200],
    );
  } finally {
    globalThis.WebSocket = originalWebSocket;
  }
});
