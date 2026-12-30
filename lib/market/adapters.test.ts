import assert from "node:assert/strict";
import test from "node:test";
import { binanceAdapter, normalizeBinanceKlineEvent, normalizeBinanceKlineRow } from "./adapters/binance.ts";
import { normalizeCoinbaseCandle } from "./adapters/coinbase.ts";
import { normalizeKrakenCandle, normalizeKrakenOhlcEvent, parseKrakenOhlcRows, readKrakenResult } from "./adapters/kraken.ts";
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
