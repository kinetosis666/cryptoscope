import assert from "node:assert/strict";
import test from "node:test";
import { createScreenerQuoteSession } from "./screener-live.ts";
import type { ScreenerQuoteState } from "./screener-quotes.ts";
import type {
  ExchangeAdapter,
  LiveConnection,
  MarketPair,
  Ticker24h,
  TickerHandlers,
} from "./market/types.ts";

const BTC: MarketPair = {
  id: "BTC/USDT",
  base: "BTC",
  quote: "USDT",
  nativeSymbol: "BTCUSDT",
  streamSymbol: "btcusdt",
};

const ETH: MarketPair = {
  id: "ETH/USDT",
  base: "ETH",
  quote: "USDT",
  nativeSymbol: "ETHUSDT",
  streamSymbol: "ethusdt",
};

function ticker(lastPrice: number): Ticker24h {
  return { lastPrice, openPrice: lastPrice - 10, changePercent: 1, volume: 4, quoteVolume: lastPrice * 4 };
}

function waitFor(predicate: () => boolean, timeoutMs = 1000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error("Timed out waiting for screener live state."));
        return;
      }
      setTimeout(tick, 10);
    };
    tick();
  });
}

function createFakeExchange(options?: {
  rest?: Record<string, Ticker24h>;
  restImpl?: () => Promise<Record<string, Ticker24h>>;
}) {
  const handlers: { current: TickerHandlers | null } = { current: null };
  let connections = 0;
  let closes = 0;
  let restCalls = 0;

  const exchange = {
    id: "binance",
    name: "Binance",
    quoteAsset: "USDT",
    async listPairs() {
      return [BTC, ETH];
    },
    async fetchCandles() {
      return [];
    },
    async fetchTicker() {
      return ticker(1);
    },
    async fetchTickers() {
      return {};
    },
    async fetchMarketTickers() {
      restCalls += 1;
      if (options?.restImpl) {
        return options.restImpl();
      }
      return options?.rest ?? { BTCUSDT: ticker(48000), ETHUSDT: ticker(2500) };
    },
    connectTickers(_pairs: MarketPair[], nextHandlers: TickerHandlers): LiveConnection {
      connections += 1;
      handlers.current = nextHandlers;
      return {
        close() {
          closes += 1;
        },
      };
    },
    connectLive() {
      return { close() {} };
    },
  } as ExchangeAdapter;

  return {
    exchange,
    handlers,
    get connections() {
      return connections;
    },
    get closes() {
      return closes;
    },
    get restCalls() {
      return restCalls;
    },
  };
}

test("screener live session loads REST quotes and applies websocket ticks", async () => {
  const fake = createFakeExchange();
  let state: ScreenerQuoteState | null = null;
  const session = createScreenerQuoteSession({
    exchangeId: "binance",
    pairs: [BTC, ETH],
    exchange: fake.exchange,
    flushMs: 0,
    refreshMs: 10_000,
    onState: (next) => {
      state = next;
    },
  });

  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48000);
  fake.handlers.current?.onOpen();
  fake.handlers.current?.onTicker("BTCUSDT", ticker(48111));
  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48111);
  assert.equal(state?.quotes["ETH/USDT"]?.lastPrice, 2500);
  assert.equal(fake.connections, 1);
  session.dispose();
  assert.equal(fake.closes, 1);
});

test("screener live session reconnects after a close and keeps REST fallback", async () => {
  let restPrice = 48000;
  const fake = createFakeExchange({
    restImpl: async () => ({ BTCUSDT: ticker(restPrice), ETHUSDT: ticker(2500) }),
  });
  let state: ScreenerQuoteState | null = null;
  const session = createScreenerQuoteSession({
    exchangeId: "binance",
    pairs: [BTC, ETH],
    exchange: fake.exchange,
    flushMs: 0,
    refreshMs: 30,
    reconnectMs: 20,
    onState: (next) => {
      state = next;
    },
  });

  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48000);
  fake.handlers.current?.onOpen();
  fake.handlers.current?.onClose();
  restPrice = 48222;
  await waitFor(() => fake.connections === 2);
  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48222);
  fake.handlers.current?.onOpen();
  fake.handlers.current?.onTicker("ETHUSDT", ticker(2600));
  await waitFor(() => state?.quotes["ETH/USDT"]?.lastPrice === 2600);
  session.dispose();
});

test("screener live session ignores ticks after dispose", async () => {
  const fake = createFakeExchange();
  let state: ScreenerQuoteState | null = null;
  const session = createScreenerQuoteSession({
    exchangeId: "binance",
    pairs: [BTC],
    exchange: fake.exchange,
    flushMs: 0,
    refreshMs: 10_000,
    onState: (next) => {
      state = next;
    },
  });

  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48000);
  const handlers = fake.handlers.current;
  session.dispose();
  handlers?.onTicker("BTCUSDT", ticker(49999));
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(state?.quotes["BTC/USDT"]?.lastPrice, 48000);
});

test("screener live session keeps only the latest ticker per symbol in one flush", async () => {
  const fake = createFakeExchange();
  let state: ScreenerQuoteState | null = null;
  let emissions = 0;
  const session = createScreenerQuoteSession({
    exchangeId: "binance",
    pairs: [BTC, ETH],
    exchange: fake.exchange,
    flushMs: 40,
    refreshMs: 10_000,
    onState: (next) => {
      emissions += 1;
      state = next;
    },
  });

  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48000);
  fake.handlers.current?.onOpen();
  const beforeTicks = emissions;
  fake.handlers.current?.onTicker("BTCUSDT", ticker(48100));
  fake.handlers.current?.onTicker("BTCUSDT", ticker(48150));
  fake.handlers.current?.onTicker("ETHUSDT", ticker(2550));
  fake.handlers.current?.onTicker("BTCUSDT", ticker(48222));
  assert.equal(state?.quotes["BTC/USDT"]?.lastPrice, 48000);
  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48222);
  assert.equal(state?.quotes["ETH/USDT"]?.lastPrice, 2550);
  assert.equal(emissions, beforeTicks + 1);
  session.dispose();
});

test("screener live session ignores unknown symbols and invalid ticker payloads", async () => {
  const fake = createFakeExchange();
  let state: ScreenerQuoteState | null = null;
  const session = createScreenerQuoteSession({
    exchangeId: "binance",
    pairs: [BTC, ETH],
    exchange: fake.exchange,
    flushMs: 0,
    refreshMs: 10_000,
    onState: (next) => {
      state = next;
    },
  });

  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48000);
  fake.handlers.current?.onOpen();
  fake.handlers.current?.onTicker("SOLUSDT", ticker(140));
  fake.handlers.current?.onTicker("BTCUSDT", { ...ticker(48000), lastPrice: Number.NaN });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(state?.quotes["BTC/USDT"]?.lastPrice, 48000);
  assert.equal(state?.quotes["SOL/USDT"], undefined);
  fake.handlers.current?.onTicker("ETHUSDT", ticker(2601));
  await waitFor(() => state?.quotes["ETH/USDT"]?.lastPrice === 2601);
  session.dispose();
});

test("screener live session does not flush pending ticks after dispose", async () => {
  const fake = createFakeExchange();
  let state: ScreenerQuoteState | null = null;
  const session = createScreenerQuoteSession({
    exchangeId: "binance",
    pairs: [BTC],
    exchange: fake.exchange,
    flushMs: 40,
    refreshMs: 10_000,
    onState: (next) => {
      state = next;
    },
  });

  await waitFor(() => state?.quotes["BTC/USDT"]?.lastPrice === 48000);
  fake.handlers.current?.onOpen();
  fake.handlers.current?.onTicker("BTCUSDT", ticker(49000));
  session.dispose();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(state?.quotes["BTC/USDT"]?.lastPrice, 48000);
});

test("screener live session uses one shared ticker connection for the catalog", async () => {
  const fake = createFakeExchange();
  const session = createScreenerQuoteSession({
    exchangeId: "binance",
    pairs: [BTC, ETH],
    exchange: fake.exchange,
    flushMs: 0,
    onState: () => {},
  });
  await waitFor(() => fake.connections === 1);
  session.dispose();
});
