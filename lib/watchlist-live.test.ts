import assert from "node:assert/strict";
import test from "node:test";
import { createWatchlistLiveSession } from "./watchlist-live.ts";
import {
  getWatchlistLiveSnapshot,
  resetWatchlistLiveStore,
} from "./watchlist-live-store.ts";
import type {
  ExchangeAdapter,
  LiveConnection,
  MarketPair,
  Ticker24h,
  TickerHandlers,
  WatchlistExchangeId,
  WatchlistItem,
} from "./market/types.ts";

const BTC: WatchlistItem = {
  exchangeId: "binance",
  pairId: "BTC/USDT",
  base: "BTC",
  quote: "USDT",
  nativeSymbol: "BTCUSDT",
  streamSymbol: "btcusdt",
};

const ETH: WatchlistItem = {
  exchangeId: "binance",
  pairId: "ETH/USDT",
  base: "ETH",
  quote: "USDT",
  nativeSymbol: "ETHUSDT",
  streamSymbol: "ethusdt",
};

const KRAKEN_BTC: WatchlistItem = {
  exchangeId: "kraken",
  pairId: "BTC/USD",
  base: "BTC",
  quote: "USD",
  nativeSymbol: "XXBTZUSD",
  streamSymbol: "BTC/USD",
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
        reject(new Error("Timed out waiting for watchlist live state."));
        return;
      }
      setTimeout(tick, 10);
    };
    tick();
  });
}

function createFakeExchange(id: WatchlistExchangeId, rest: Record<string, Ticker24h>) {
  const handlers: { current: TickerHandlers | null } = { current: null };
  let connections = 0;
  let closes = 0;
  let active = 0;

  const exchange = {
    id,
    name: id,
    quoteAsset: id === "kraken" ? "USD" : "USDT",
    async listPairs() {
      return [];
    },
    async fetchCandles() {
      return [];
    },
    async fetchTicker() {
      return ticker(1);
    },
    async fetchTickers() {
      return rest;
    },
    async fetchMarketTickers() {
      return rest;
    },
    connectTickers(_pairs: MarketPair[], nextHandlers: TickerHandlers): LiveConnection {
      connections += 1;
      active += 1;
      handlers.current = nextHandlers;
      return {
        close() {
          closes += 1;
          active = Math.max(0, active - 1);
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
    get active() {
      return active;
    },
  };
}

function createFakeRegistry() {
  const binance = createFakeExchange("binance", {
    BTCUSDT: ticker(48000),
    ETHUSDT: ticker(2500),
  });
  const kraken = createFakeExchange("kraken", {
    XXBTZUSD: ticker(47900),
  });
  return {
    binance,
    kraken,
    getExchange(exchangeId: WatchlistExchangeId) {
      return exchangeId === "kraken" ? kraken.exchange : binance.exchange;
    },
  };
}

test("watchlist live session publishes REST quotes and keeps one connection per exchange", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const session = createWatchlistLiveSession({
    items: [BTC, ETH, KRAKEN_BTC],
    getExchange: fake.getExchange,
    flushMs: 0,
  });

  await waitFor(() => getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice === 48000);
  assert.equal(getWatchlistLiveSnapshot().quotes["kraken:BTC/USD"]?.lastPrice, 47900);
  assert.equal(fake.binance.connections, 1);
  assert.equal(fake.kraken.connections, 1);
  assert.equal(fake.binance.active, 1);
  session.dispose();
  assert.equal(fake.binance.active, 0);
  assert.equal(fake.kraken.active, 0);
  resetWatchlistLiveStore();
});

test("watchlist live session keeps only the latest quote per symbol in one flush", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const session = createWatchlistLiveSession({
    items: [BTC, ETH],
    getExchange: fake.getExchange,
    flushMs: 40,
  });

  await waitFor(() => getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice === 48000);
  fake.binance.handlers.current?.onOpen();
  const before = getWatchlistLiveSnapshot();
  fake.binance.handlers.current?.onTicker("BTCUSDT", ticker(48100));
  fake.binance.handlers.current?.onTicker("BTCUSDT", ticker(48150));
  fake.binance.handlers.current?.onTicker("ETHUSDT", ticker(2550));
  fake.binance.handlers.current?.onTicker("BTCUSDT", ticker(48222));
  assert.equal(getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice, 48000);
  await waitFor(() => getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice === 48222);
  assert.equal(getWatchlistLiveSnapshot().quotes["binance:ETH/USDT"]?.lastPrice, 2550);
  assert.equal(before.quotes["binance:BTC/USDT"]?.lastPrice, 48000);
  session.dispose();
  resetWatchlistLiveStore();
});

test("watchlist live session ignores unknown symbols and invalid ticker payloads", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const session = createWatchlistLiveSession({
    items: [BTC, ETH],
    getExchange: fake.getExchange,
    flushMs: 0,
  });

  await waitFor(() => getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice === 48000);
  fake.binance.handlers.current?.onTicker("SOLUSDT", ticker(140));
  fake.binance.handlers.current?.onTicker("BTCUSDT", { ...ticker(48000), lastPrice: Number.NaN });
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice, 48000);
  assert.equal(getWatchlistLiveSnapshot().quotes["binance:SOL/USDT"], undefined);
  session.dispose();
  resetWatchlistLiveStore();
});

test("watchlist live session reconnects once after repeated close and error events", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const session = createWatchlistLiveSession({
    items: [BTC],
    getExchange: fake.getExchange,
    flushMs: 0,
    reconnectMs: 20,
  });

  await waitFor(() => fake.binance.connections === 1);
  const first = fake.binance.handlers.current;
  first?.onOpen();
  first?.onError();
  first?.onClose();
  first?.onClose();
  first?.onError();
  await waitFor(() => fake.binance.connections === 2);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(fake.binance.connections, 2);
  assert.equal(fake.binance.active, 1);
  session.dispose();
  resetWatchlistLiveStore();
});

test("watchlist live session dispose cancels a pending reconnect timer", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const session = createWatchlistLiveSession({
    items: [BTC],
    getExchange: fake.getExchange,
    flushMs: 0,
    reconnectMs: 40,
  });

  await waitFor(() => fake.binance.connections === 1);
  fake.binance.handlers.current?.onClose();
  session.dispose();
  await new Promise((resolve) => setTimeout(resolve, 70));
  assert.equal(fake.binance.connections, 1);
  resetWatchlistLiveStore();
});

test("watchlist live session exchange switch cancels a pending reconnect timer", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const first = createWatchlistLiveSession({
    items: [BTC],
    getExchange: fake.getExchange,
    flushMs: 0,
    reconnectMs: 40,
  });

  await waitFor(() => fake.binance.connections === 1);
  fake.binance.handlers.current?.onClose();
  first.dispose();

  const second = createWatchlistLiveSession({
    items: [KRAKEN_BTC],
    getExchange: fake.getExchange,
    flushMs: 0,
    reconnectMs: 40,
  });
  await waitFor(() => fake.kraken.connections === 1);
  await new Promise((resolve) => setTimeout(resolve, 70));
  assert.equal(fake.binance.connections, 1);
  assert.equal(fake.binance.active, 0);
  assert.equal(fake.kraken.connections, 1);
  assert.equal(fake.kraken.active, 1);
  second.dispose();
  resetWatchlistLiveStore();
});

test("watchlist live session does not publish pending quotes after dispose", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const session = createWatchlistLiveSession({
    items: [BTC],
    getExchange: fake.getExchange,
    flushMs: 40,
  });

  await waitFor(() => getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice === 48000);
  fake.binance.handlers.current?.onTicker("BTCUSDT", ticker(49000));
  session.dispose();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice, 48000);
  resetWatchlistLiveStore();
});

test("watchlist live session prunes quotes when membership changes", async () => {
  resetWatchlistLiveStore();
  const fake = createFakeRegistry();
  const first = createWatchlistLiveSession({
    items: [BTC, KRAKEN_BTC],
    getExchange: fake.getExchange,
    flushMs: 0,
  });
  await waitFor(() => getWatchlistLiveSnapshot().quotes["kraken:BTC/USD"]?.lastPrice === 47900);
  first.dispose();

  const second = createWatchlistLiveSession({
    items: [BTC],
    getExchange: fake.getExchange,
    flushMs: 0,
  });
  assert.equal(getWatchlistLiveSnapshot().quotes["binance:BTC/USDT"]?.lastPrice, 48000);
  assert.equal(getWatchlistLiveSnapshot().quotes["kraken:BTC/USD"], undefined);
  second.dispose();
  resetWatchlistLiveStore();
});
