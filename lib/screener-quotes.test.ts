import assert from "node:assert/strict";
import test from "node:test";
import type { Ticker24h } from "./market/types.ts";
import {
  emptyScreenerQuoteState,
  screenerPairKey,
  screenerQuoteStateOnError,
  screenerQuoteStateOnSuccess,
  shouldApplyScreenerQuoteResult,
  visibleScreenerQuoteState,
  mergeScreenerQuote,
  applyScreenerTickers,
  isUsableScreenerTicker,
} from "./screener-quotes.ts";

const binancePairs = [{ nativeSymbol: "BTCUSDT" }, { nativeSymbol: "ETHUSDT" }];
const krakenPairs = [{ nativeSymbol: "XBTUSDT" }, { nativeSymbol: "ETHUSDT" }];

const binanceQuotes: Record<string, Ticker24h> = {
  "BTC/USDT": { lastPrice: 48000, openPrice: 47000, changePercent: 2, volume: 10, quoteVolume: 480000 },
};

function ticker(lastPrice: number): Ticker24h {
  return { lastPrice, openPrice: lastPrice, changePercent: 0, volume: 1, quoteVolume: lastPrice };
}

test("screener quotes disappear immediately after an exchange change", () => {
  const loaded = screenerQuoteStateOnSuccess(screenerPairKey("binance", binancePairs), binanceQuotes);
  const visible = visibleScreenerQuoteState(loaded, "kraken", krakenPairs);

  assert.deepEqual(visible.quotes, {});
  assert.equal(visible.loading, true);
  assert.equal(visible.error, null);
});

test("failed screener request after an exchange change does not restore previous quotes", () => {
  const previous = screenerQuoteStateOnSuccess(screenerPairKey("binance", binancePairs), binanceQuotes);
  const krakenKey = screenerPairKey("kraken", krakenPairs);
  const failed = screenerQuoteStateOnError(previous, krakenKey, "Unable to load screener markets.");
  const visible = visibleScreenerQuoteState(failed, "kraken", krakenPairs);

  assert.deepEqual(failed.quotes, {});
  assert.deepEqual(visible.quotes, {});
  assert.equal(visible.error, "Unable to load screener markets.");
});

test("failed screener refresh on the same exchange keeps the current quotes", () => {
  const pairKey = screenerPairKey("binance", binancePairs);
  const loaded = screenerQuoteStateOnSuccess(pairKey, binanceQuotes);
  const failed = screenerQuoteStateOnError(loaded, pairKey, "Unable to load screener markets.");

  assert.equal(failed.quotes["BTC/USDT"]?.lastPrice, 48000);
  assert.equal(failed.error, "Unable to load screener markets.");
});

test("late screener responses from the previous exchange are ignored", async () => {
  const binanceKey = screenerPairKey("binance", binancePairs);
  const krakenKey = screenerPairKey("kraken", krakenPairs);
  let current = emptyScreenerQuoteState(binanceKey, true);

  let resolveBinance!: (quotes: Record<string, Ticker24h>) => void;
  const binanceLoad = new Promise<Record<string, Ticker24h>>((resolve) => {
    resolveBinance = resolve;
  });

  const apply = (pairKey: string, quotes: Record<string, Ticker24h>) => {
    if (!shouldApplyScreenerQuoteResult(current.pairKey, pairKey)) {
      return;
    }
    current = screenerQuoteStateOnSuccess(pairKey, quotes);
  };

  const pendingBinance = binanceLoad.then((quotes) => apply(binanceKey, quotes));
  current = emptyScreenerQuoteState(krakenKey, true);
  apply(krakenKey, { "BTC/USDT": ticker(48111) });
  resolveBinance(binanceQuotes);
  await pendingBinance;

  assert.equal(current.pairKey, krakenKey);
  assert.equal(current.quotes["BTC/USDT"]?.lastPrice, 48111);
  assert.equal(visibleScreenerQuoteState(current, "kraken", krakenPairs).quotes["BTC/USDT"]?.lastPrice, 48111);
});

test("applyScreenerTickers copies the quotes object once for several symbols", () => {
  const current = {
    "BTC/USDT": ticker(48000),
    "ETH/USDT": ticker(2500),
  };
  const next = applyScreenerTickers(
    current,
    new Map([
      ["BTC/USDT", ticker(48111)],
      ["ETH/USDT", ticker(2600)],
    ]),
  );
  assert.equal(next["BTC/USDT"]?.lastPrice, 48111);
  assert.equal(next["ETH/USDT"]?.lastPrice, 2600);
  assert.equal(current["BTC/USDT"]?.lastPrice, 48000);
  assert.equal(applyScreenerTickers(current, new Map()), current);
});

test("isUsableScreenerTicker rejects non-finite last prices", () => {
  assert.equal(isUsableScreenerTicker(ticker(48000)), true);
  assert.equal(isUsableScreenerTicker({ ...ticker(48000), lastPrice: Number.NaN }), false);
});

test("mergeScreenerQuote keeps previous 24h stats when a live tick only updates price", () => {
  const previous = { lastPrice: 48000, openPrice: 47000, changePercent: 2.1, volume: 12, quoteVolume: 576000 };
  const merged = mergeScreenerQuote(previous, {
    lastPrice: 48150,
    openPrice: 0,
    changePercent: Number.NaN,
    volume: 0,
    quoteVolume: 0,
  });
  assert.equal(merged.lastPrice, 48150);
  assert.equal(merged.openPrice, 47000);
  assert.equal(merged.volume, 12);
  assert.equal(merged.quoteVolume, 576000);
});
