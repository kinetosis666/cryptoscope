import assert from "node:assert/strict";
import test from "node:test";
import { normalizeCandle } from "./candles.ts";
import { createMarketDataSession } from "./market-data-session.ts";
import type { ExchangeAdapter, LiveHandlers, MarketPair } from "./types.ts";
import type { OhlcvBar, Timeframe } from "../market-data.ts";

function bar(time: number, close = 1): OhlcvBar {
  return normalizeCandle({
    time,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1,
  });
}

function page(start: number, count: number, close = 1): OhlcvBar[] {
  return Array.from({ length: count }, (_, index) => bar(start + index * 60, close));
}

function pair(id: string, nativeSymbol: string): MarketPair {
  const [base, quote] = id.split("/");
  return {
    id,
    base: base ?? "BTC",
    quote: quote ?? "USDT",
    nativeSymbol,
    streamSymbol: nativeSymbol.toLowerCase(),
  };
}

const BTC = pair("BTC/USDT", "BTCUSDT");
const ETH = pair("ETH/USDT", "ETHUSDT");

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("Timed out waiting for session state.");
    }
    await sleep(20);
  }
}

type FakeExchange = ExchangeAdapter & {
  olderCalls: Array<{ pairId: string; timeframe: Timeframe; beforeTime: number }>;
  candleCalls: Array<{ pairId: string; timeframe: Timeframe }>;
  liveConnections: number;
  liveCloses: number;
  liveTimeframes: Timeframe[];
  handlers: LiveHandlers | null;
  olderImpl: (
    pair: MarketPair,
    timeframe: Timeframe,
    beforeTime: number,
    signal?: AbortSignal,
  ) => Promise<{ bars: OhlcvBar[]; exhausted: boolean }>;
  candlesImpl: (pair: MarketPair, timeframe: Timeframe, signal?: AbortSignal) => Promise<OhlcvBar[]>;
};

function createFakeExchange(id: ExchangeAdapter["id"] = "binance"): FakeExchange {
  const exchange: FakeExchange = {
    id,
    name: id === "kraken" ? "Kraken" : "Binance",
    quoteAsset: "USDT",
    olderCalls: [],
    candleCalls: [],
    liveConnections: 0,
    liveCloses: 0,
    liveTimeframes: [],
    handlers: null,
    candlesImpl: async () => page(60_000, 1000, 4),
    olderImpl: async () => ({ bars: [], exhausted: true }),
    async listPairs() {
      return [BTC, ETH];
    },
    async fetchCandles(nextPair, timeframe, signal) {
      exchange.candleCalls.push({ pairId: nextPair.id, timeframe });
      return exchange.candlesImpl(nextPair, timeframe, signal);
    },
    async fetchOlderCandles(nextPair, timeframe, beforeTime, signal) {
      exchange.olderCalls.push({ pairId: nextPair.id, timeframe, beforeTime });
      return exchange.olderImpl(nextPair, timeframe, beforeTime, signal);
    },
    async fetchTicker() {
      return { lastPrice: 4, openPrice: 3, changePercent: 1, volume: 1, quoteVolume: 4 };
    },
    async fetchTickers() {
      return {};
    },
    async fetchMarketTickers() {
      return {};
    },
    connectTickers() {
      return { close() {} };
    },
    connectLive(_pair, timeframe, handlers) {
      exchange.liveConnections += 1;
      exchange.liveTimeframes.push(timeframe);
      exchange.handlers = handlers;
      handlers.onOpen();
      return {
        close() {
          exchange.liveCloses += 1;
        },
      };
    },
  };

  if (id === "kraken") {
    delete exchange.fetchOlderCandles;
  }
  if (id === "coinbase") {
    exchange.name = "Coinbase";
    exchange.candlesImpl = async () => page(60_000, 350, 4);
  }

  return exchange;
}

function createSession(exchange: FakeExchange) {
  return createMarketDataSession({
    getExchange: () => exchange,
  });
}

test("consecutive older pages merge without duplicate open times", async () => {
  const exchange = createFakeExchange();
  const latest = page(120_000, 1000, 5);
  const firstOlder = [...page(60_000, 1000, 3), latest[0]!];
  const secondOlder = [...page(0, 1000, 1), firstOlder[0]!];
  exchange.candlesImpl = async () => latest;
  exchange.olderImpl = async (_pair, _tf, beforeTime) => {
    if (beforeTime === latest[0]?.time) {
      return { bars: firstOlder, exhausted: false };
    }
    if (beforeTime === firstOlder[0]?.time) {
      return { bars: secondOlder, exhausted: true };
    }
    return { bars: [], exhausted: true };
  };

  const session = createSession(exchange);
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => session.getSnapshot().bars.length === 1000);

  await session.loadOlderHistory();
  await session.loadOlderHistory();

  assert.equal(session.getSnapshot().bars.length, 3000);
  assert.equal(session.getSnapshot().bars[0]?.time, 0);
  assert.equal(session.getSnapshot().bars.find((item) => item.time === latest[0]?.time)?.close, 5);
  assert.equal(session.getSnapshot().historyExhausted, true);
  assert.equal(exchange.olderCalls.length, 2);
  session.dispose();
});

test("parallel older-history requests for the same oldest candle load only once", async () => {
  const exchange = createFakeExchange();
  const pending = deferred<{ bars: OhlcvBar[]; exhausted: boolean }>();
  exchange.olderImpl = async () => pending.promise;

  const session = createSession(exchange);
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => session.getSnapshot().bars.length === 1000);

  const first = session.loadOlderHistory();
  const second = session.loadOlderHistory();
  await sleep(20);
  assert.equal(exchange.olderCalls.length, 1);

  pending.resolve({ bars: page(0, 1000, 1), exhausted: false });
  await Promise.all([first, second]);
  assert.equal(exchange.olderCalls.length, 1);
  assert.equal(session.getSnapshot().bars.length, 2000);
  assert.equal(session.getSnapshot().bars[0]?.time, 0);
  session.dispose();
});

test("exhausted history and load errors do not keep requesting older pages", async () => {
  const exhaustedExchange = createFakeExchange();
  exhaustedExchange.olderImpl = async () => ({ bars: [], exhausted: true });
  const exhaustedSession = createSession(exhaustedExchange);
  exhaustedSession.setTarget("binance", BTC, "1h");
  await waitFor(() => exhaustedSession.getSnapshot().bars.length === 1000);
  await exhaustedSession.ensureHistoryFrom(0);
  await exhaustedSession.ensureHistoryFrom(0);
  await exhaustedSession.loadOlderHistory();
  assert.equal(exhaustedExchange.olderCalls.length, 1);
  assert.equal(exhaustedSession.getSnapshot().historyExhausted, true);
  exhaustedSession.dispose();

  const failingExchange = createFakeExchange();
  failingExchange.olderImpl = async () => {
    throw new Error("Unable to load older candles.");
  };
  const failingSession = createSession(failingExchange);
  failingSession.setTarget("binance", BTC, "1h");
  await waitFor(() => failingSession.getSnapshot().bars.length === 1000);
  await failingSession.ensureHistoryFrom(0);
  assert.equal(failingExchange.olderCalls.length, 1);
  assert.equal(failingSession.getSnapshot().historyError, "Unable to load older candles.");
  assert.equal(failingSession.getSnapshot().historyLoading, false);

  const last = failingSession.getSnapshot().bars.at(-1)!;
  failingExchange.handlers?.onCandle(bar(last.time + 60, 11));
  await failingSession.ensureHistoryFrom(0);
  await failingSession.loadOlderHistory();
  assert.equal(failingExchange.olderCalls.length, 1);
  failingSession.dispose();
});

test("pair and timeframe changes ignore late responses from the previous session", async () => {
  const exchange = createFakeExchange();
  const first = deferred<OhlcvBar[]>();
  exchange.candlesImpl = async (nextPair, timeframe) => {
    if (nextPair.id === "BTC/USDT" && timeframe === "1h") {
      return first.promise;
    }
    return page(80_000, 1000, 8);
  };

  const session = createSession(exchange);
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => exchange.candleCalls.length === 1);

  session.setTarget("binance", ETH, "15m");
  await waitFor(() => session.getSnapshot().bars[0]?.time === 80_000);
  first.resolve(page(0, 1000, 1));
  await sleep(40);

  assert.equal(session.getSnapshot().bars[0]?.time, 80_000);
  assert.equal(session.getSnapshot().bars.length, 1000);
  assert.equal(session.getSnapshot().historyKey, "binance:ETHUSDT:15m");
  assert.equal(session.getSnapshot().historyLoading, false);
  session.dispose();
});

test("aborted older-history requests leave loading flags consistent", async () => {
  const exchange = createFakeExchange();
  const pending = deferred<{ bars: OhlcvBar[]; exhausted: boolean }>();
  exchange.olderImpl = async (_pair, _tf, _before, signal) => {
    signal?.addEventListener("abort", () => {
      pending.reject(new DOMException("Aborted", "AbortError"));
    });
    return pending.promise;
  };

  const session = createSession(exchange);
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => session.getSnapshot().bars.length === 1000);
  const load = session.loadOlderHistory();
  await waitFor(() => exchange.olderCalls.length === 1);
  session.setTarget("binance", ETH, "1h");
  await load;
  await waitFor(() => session.getSnapshot().bars.length === 1000 && session.getSnapshot().historyKey === "binance:ETHUSDT:1h");

  assert.equal(session.getSnapshot().historyLoading, false);
  assert.equal(session.getSnapshot().historyError, null);
  assert.equal(session.getSnapshot().bars[0]?.time, 60_000);
  session.dispose();
});

test("reconnect keeps older history and merges the latest REST page without duplicates", async () => {
  const exchange = createFakeExchange();
  const latest = page(60_000, 1000, 5);
  exchange.candlesImpl = async () => latest;
  exchange.olderImpl = async () => ({ bars: page(0, 1000, 3), exhausted: false });

  const session = createSession(exchange);
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => session.getSnapshot().loading === false && session.getSnapshot().bars.length === 1000);
  await session.loadOlderHistory();
  const historyKey = session.getSnapshot().historyKey;
  const olderCalls = exchange.olderCalls.length;
  const lastTime = latest.at(-1)!.time;

  exchange.candlesImpl = async () => [...latest.slice(0, -1), bar(lastTime, 7), bar(lastTime + 60, 8)];
  exchange.handlers?.onClose();
  await waitFor(() => session.getSnapshot().bars.some((item) => item.time === lastTime + 60), 2500);

  assert.equal(session.getSnapshot().historyKey, historyKey);
  assert.equal(session.getSnapshot().bars.length, 2001);
  assert.equal(session.getSnapshot().bars[0]?.time, 0);
  assert.equal(new Set(session.getSnapshot().bars.map((item) => item.time)).size, 2001);
  assert.equal(session.getSnapshot().bars.find((item) => item.time === lastTime)?.close, 5);
  assert.equal(session.getSnapshot().bars.at(-1)?.close, 8);
  await session.ensureHistoryFrom(0);
  assert.equal(exchange.olderCalls.length, olderCalls);
  assert.equal(exchange.liveConnections, 2);
  session.dispose();
});

test("timeframe-only change reloads candles and renews the live subscription", async () => {
  const exchange = createFakeExchange();
  exchange.candlesImpl = async (_pair, timeframe) => page(timeframe === "1m" ? 90_000 : 60_000, 8, 4);

  const session = createSession(exchange);
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => session.getSnapshot().loading === false && session.getSnapshot().bars[0]?.time === 60_000);

  session.setTarget("binance", BTC, "1m");
  await waitFor(() => session.getSnapshot().loading === false && session.getSnapshot().bars[0]?.time === 90_000);

  assert.deepEqual(
    exchange.candleCalls.map((call) => call.timeframe),
    ["1h", "1m"],
  );
  assert.deepEqual(exchange.liveTimeframes, ["1h", "1m"]);
  assert.equal(exchange.liveCloses, 1);
  assert.equal(exchange.liveConnections, 2);
  assert.equal(session.getSnapshot().historyKey, "binance:BTCUSDT:1m");
  session.dispose();
});

test("session loads every canonical timeframe including 1D", async () => {
  const exchange = createFakeExchange();
  exchange.candlesImpl = async (_pair, timeframe) => page(timeframe === "1D" ? 86_400 : 60_000, 8, 4);
  const session = createSession(exchange);

  for (const timeframe of ["1m", "5m", "15m", "1h", "4h", "1D"] as const) {
    session.setTarget("binance", BTC, timeframe);
    await waitFor(
      () =>
        session.getSnapshot().loading === false &&
        session.getSnapshot().historyKey === `binance:BTCUSDT:${timeframe}`,
    );
    assert.equal(exchange.candleCalls.at(-1)?.timeframe, timeframe);
    assert.equal(exchange.liveTimeframes.at(-1), timeframe);
  }

  session.setTarget("binance", BTC, "1d" as "1D");
  await waitFor(() => session.getSnapshot().historyKey === "binance:BTCUSDT:1D");
  assert.equal(exchange.candleCalls.at(-1)?.timeframe, "1D");
  session.dispose();
});

test("Coinbase keeps a short first page open for older history", async () => {
  const exchange = createFakeExchange("coinbase");
  exchange.candlesImpl = async () => page(60_000, 348, 4);
  exchange.olderImpl = async () => ({ bars: page(0, 350, 3), exhausted: false });

  const session = createSession(exchange);
  session.setTarget("coinbase", BTC, "1h");
  await waitFor(() => session.getSnapshot().loading === false && session.getSnapshot().bars.length === 348);

  assert.equal(session.getSnapshot().historyExhausted, false);
  await session.loadOlderHistory();
  assert.equal(exchange.olderCalls.length, 1);
  assert.equal(session.getSnapshot().bars[0]?.time, 0);
  session.dispose();
});

test("Coinbase keeps a full 350-candle page open for older history", async () => {
  const exchange = createFakeExchange("coinbase");
  exchange.olderImpl = async () => ({ bars: page(0, 350, 3), exhausted: false });

  const session = createSession(exchange);
  session.setTarget("coinbase", BTC, "1h");
  await waitFor(() => session.getSnapshot().loading === false && session.getSnapshot().bars.length === 350);

  assert.equal(session.getSnapshot().historyExhausted, false);
  await session.loadOlderHistory();
  assert.equal(exchange.olderCalls.length, 1);
  assert.equal(session.getSnapshot().bars.length, 700);
  assert.equal(session.getSnapshot().bars[0]?.time, 0);
  session.dispose();
});

test("live candle updates do not request older history", async () => {
  const exchange = createFakeExchange();
  const session = createSession(exchange);
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => session.getSnapshot().loading === false && session.getSnapshot().bars.length === 1000);
  const olderCalls = exchange.olderCalls.length;
  const last = session.getSnapshot().bars.at(-1)!;

  exchange.handlers?.onCandle(bar(last.time, 9));
  exchange.handlers?.onCandle(bar(last.time + 60, 10));

  assert.equal(exchange.olderCalls.length, olderCalls);
  assert.equal(session.getSnapshot().bars.at(-1)?.close, 10);
  session.dispose();
});

test("exchange change starts a new session and drops the previous pair data", async () => {
  const binance = createFakeExchange("binance");
  const kraken = createFakeExchange("kraken");
  kraken.candlesImpl = async () => [bar(50, 1), bar(60, 2)];

  const session = createMarketDataSession({
    getExchange: (exchangeId) => (exchangeId === "kraken" ? kraken : binance),
  });
  session.setTarget("binance", BTC, "1h");
  await waitFor(() => session.getSnapshot().bars.length === 1000);
  session.setTarget("kraken", pair("BTC/USD", "XBTUSD"), "1h");
  await waitFor(() => session.getSnapshot().bars[0]?.time === 50);

  assert.equal(session.getSnapshot().historyExhausted, true);
  assert.match(session.getSnapshot().historyNote ?? "", /start of available public history/);
  assert.match(session.getSnapshot().historyNote ?? "", /OHLCVT import is not set up/);
  assert.equal(binance.liveCloses >= 1, true);
  session.dispose();
});
