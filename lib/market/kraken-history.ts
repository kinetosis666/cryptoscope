import { INTERVAL_SECONDS } from "./candles";
import type { Timeframe } from "../market-data";

/** Public REST OHLC returns at most this many completed candles. */
export const KRAKEN_OHLC_COMMITTED_LIMIT = 720;

/**
 * Official downloadable OHLCVT archives exist, but CryptoScope does not import
 * them yet. Keep this flag false until a verified local import is implemented.
 */
export const KRAKEN_OHLCVT_IMPORT_CONFIGURED = false;

export const KRAKEN_OHLCVT_SOURCE = {
  supportArticle:
    "https://support.kraken.com/articles/360047124832-downloadable-historical-ohlcvt-open-high-low-close-volume-trades-data",
  fullArchiveParts: [
    "https://assets.kraken.com/marketing/institutions/Kraken_OHLCVT_Full.zip.part00",
    "https://assets.kraken.com/marketing/institutions/Kraken_OHLCVT_Full.zip.part01",
    "https://assets.kraken.com/marketing/institutions/Kraken_OHLCVT_Full.zip.part02",
    "https://assets.kraken.com/marketing/institutions/Kraken_OHLCVT_Full.zip.part03",
    "https://assets.kraken.com/marketing/institutions/Kraken_OHLCVT_Full.zip.part04",
  ],
  csvColumns: ["timestamp", "open", "high", "low", "close", "volume", "trades"] as const,
  intervalsMinutes: [1, 5, 15, 60, 240, 720, 1440] as const,
} as const;

export function krakenPublicHistorySeconds(timeframe: Timeframe): number {
  return KRAKEN_OHLC_COMMITTED_LIMIT * INTERVAL_SECONDS[timeframe];
}

export function krakenPublicHistorySpanLabel(timeframe: Timeframe): string {
  const seconds = krakenPublicHistorySeconds(timeframe);
  if (seconds < 86400) {
    const hours = seconds / 3600;
    return hours === 1 ? "1 hour" : `${trimNumber(hours)} hours`;
  }
  const days = seconds / 86400;
  return days === 1 ? "1 day" : `${trimNumber(days)} days`;
}

export function krakenReachedPublicOhlcWindow(barCount: number): boolean {
  return barCount >= KRAKEN_OHLC_COMMITTED_LIMIT;
}

export function krakenHistoryLimitNote(options: {
  pairId: string;
  timeframe: Timeframe;
  barCount?: number;
  exhausted: boolean;
}): string {
  const importNote = KRAKEN_OHLCVT_IMPORT_CONFIGURED
    ? "Older candles can be loaded from the configured OHLCVT import."
    : "An OHLCVT import is not set up.";
  const span = krakenPublicHistorySpanLabel(options.timeframe);

  if (
    options.exhausted &&
    options.barCount != null &&
    options.barCount > 0 &&
    !krakenReachedPublicOhlcWindow(options.barCount)
  ) {
    return `Kraken returned ${options.barCount} public OHLC candles for ${options.pairId} ${options.timeframe}. This is the start of available public history for this market. Older candles are not available from the public OHLC endpoint. ${importNote}`;
  }

  return `Kraken public OHLC shows the latest 720 completed ${options.timeframe} candles plus the current candle (about ${span}). Older candles are not available from this endpoint. ${importNote}`;
}

function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
}
