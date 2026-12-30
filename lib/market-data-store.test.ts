import assert from "node:assert/strict";
import test from "node:test";
import { createMarketDataStore } from "./market-data-store.ts";

test("market data store keeps a stable ticker snapshot when values are unchanged", () => {
  const store = createMarketDataStore();
  const first = store.getTickerSnapshot();
  const second = store.getTickerSnapshot();
  const firstVisible = store.getSnapshot();
  const secondVisible = store.getSnapshot();
  assert.equal(first, second);
  assert.equal(firstVisible, secondVisible);
  assert.equal(first.historyKey, "binance:pending:1h");
  store.dispose();
});

test("market data store notifies subscribers on target changes and stops after dispose", () => {
  const store = createMarketDataStore();
  let calls = 0;
  const unsubscribe = store.subscribe(() => {
    calls += 1;
  });

  store.setTarget("binance", null, "1m");
  assert.equal(calls, 1);
  assert.equal(store.getSnapshot().loading, true);
  assert.match(store.getSnapshot().historyKey, /binance:pending:1m/);

  unsubscribe();
  store.setTarget("binance", null, "15m");
  assert.equal(calls, 1);

  store.dispose();
  store.setTarget("kraken", null, "1h");
  assert.equal(calls, 1);
});

test("market data store restarts after dispose so a remount can set a new target", () => {
  const store = createMarketDataStore();
  store.setTarget("binance", null, "1m");
  store.dispose();

  let calls = 0;
  store.subscribe(() => {
    calls += 1;
  });
  store.setTarget("binance", null, "5m");
  assert.equal(calls, 1);
  assert.match(store.getSnapshot().historyKey, /binance:pending:5m/);
  store.dispose();
});

test("market data store normalizes the daily alias 1d to 1D", () => {
  const store = createMarketDataStore();
  store.setTarget("binance", null, "1d" as "1D");
  assert.match(store.getSnapshot().historyKey, /binance:pending:1D/);
  store.dispose();
});
