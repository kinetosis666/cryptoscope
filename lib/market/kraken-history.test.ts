import assert from "node:assert/strict";
import test from "node:test";
import {
  KRAKEN_OHLC_COMMITTED_LIMIT,
  KRAKEN_OHLCVT_IMPORT_CONFIGURED,
  KRAKEN_OHLCVT_SOURCE,
  krakenHistoryLimitNote,
  krakenPublicHistorySpanLabel,
  krakenReachedPublicOhlcWindow,
} from "./kraken-history.ts";

test("Kraken public OHLC window stays at 720 completed candles", () => {
  assert.equal(KRAKEN_OHLC_COMMITTED_LIMIT, 720);
  assert.equal(krakenReachedPublicOhlcWindow(719), false);
  assert.equal(krakenReachedPublicOhlcWindow(720), true);
  assert.equal(krakenReachedPublicOhlcWindow(721), true);
});

test("Kraken public history span follows the selected timeframe", () => {
  assert.equal(krakenPublicHistorySpanLabel("1m"), "12 hours");
  assert.equal(krakenPublicHistorySpanLabel("5m"), "2.5 days");
  assert.equal(krakenPublicHistorySpanLabel("15m"), "7.5 days");
  assert.equal(krakenPublicHistorySpanLabel("1h"), "30 days");
  assert.equal(krakenPublicHistorySpanLabel("4h"), "120 days");
  assert.equal(krakenPublicHistorySpanLabel("1D"), "720 days");
});

test("Kraken history notes distinguish the public window from a missing OHLCVT import", () => {
  assert.equal(KRAKEN_OHLCVT_IMPORT_CONFIGURED, false);

  const windowNote = krakenHistoryLimitNote({
    pairId: "BTC/USD",
    timeframe: "1h",
    barCount: 721,
    exhausted: true,
  });
  assert.match(windowNote, /720 completed 1h candles/);
  assert.match(windowNote, /about 30 days/);
  assert.match(windowNote, /Older candles are not available from this endpoint/);
  assert.match(windowNote, /OHLCVT import is not set up/);

  const shortNote = krakenHistoryLimitNote({
    pairId: "BTC/USD",
    timeframe: "1D",
    barCount: 40,
    exhausted: true,
  });
  assert.match(shortNote, /returned 40 public OHLC candles/);
  assert.match(shortNote, /start of available public history/);
  assert.match(shortNote, /OHLCVT import is not set up/);
});

test("documented OHLCVT source stays the official Kraken download, not a live import", () => {
  assert.match(KRAKEN_OHLCVT_SOURCE.supportArticle, /support\.kraken\.com/);
  assert.equal(KRAKEN_OHLCVT_SOURCE.fullArchiveParts.length, 5);
  assert.deepEqual(KRAKEN_OHLCVT_SOURCE.csvColumns, [
    "timestamp",
    "open",
    "high",
    "low",
    "close",
    "volume",
    "trades",
  ]);
  assert.deepEqual(KRAKEN_OHLCVT_SOURCE.intervalsMinutes, [1, 5, 15, 60, 240, 720, 1440]);
});
