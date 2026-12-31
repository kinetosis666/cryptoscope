import type { ExchangeId, MarketPair, Ticker24h } from "./market/types";

export type ScreenerQuoteState = {
  pairKey: string;
  quotes: Record<string, Ticker24h>;
  loading: boolean;
  error: string | null;
};

export function screenerPairKey(exchangeId: ExchangeId, pairs: Array<Pick<MarketPair, "nativeSymbol">>): string {
  return `${exchangeId}:${pairs.map((pair) => pair.nativeSymbol).join(",")}`;
}

export function emptyScreenerQuoteState(pairKey: string, loading: boolean): ScreenerQuoteState {
  return {
    pairKey,
    quotes: {},
    loading,
    error: null,
  };
}

export function visibleScreenerQuoteState(
  state: ScreenerQuoteState,
  exchangeId: ExchangeId,
  pairs: Array<Pick<MarketPair, "nativeSymbol">>,
): Omit<ScreenerQuoteState, "pairKey"> {
  const pairKey = screenerPairKey(exchangeId, pairs);
  if (state.pairKey !== pairKey) {
    return {
      quotes: {},
      loading: pairs.length > 0,
      error: null,
    };
  }
  return {
    quotes: state.quotes,
    loading: state.loading,
    error: state.error,
  };
}

export function screenerQuoteStateOnSuccess(
  pairKey: string,
  quotes: Record<string, Ticker24h>,
): ScreenerQuoteState {
  return {
    pairKey,
    quotes,
    loading: false,
    error: null,
  };
}

export function screenerQuoteStateOnError(
  current: ScreenerQuoteState,
  pairKey: string,
  error: string,
): ScreenerQuoteState {
  if (current.pairKey !== pairKey) {
    return {
      pairKey,
      quotes: {},
      loading: false,
      error,
    };
  }
  return {
    ...current,
    loading: false,
    error,
  };
}

export function shouldApplyScreenerQuoteResult(activePairKey: string, resultPairKey: string): boolean {
  return activePairKey === resultPairKey;
}

export function mergeScreenerQuote(previous: Ticker24h | undefined, incoming: Ticker24h): Ticker24h {
  const lastPrice = incoming.lastPrice;
  const openPrice =
    incoming.openPrice > 0 ? incoming.openPrice : previous?.openPrice && previous.openPrice > 0 ? previous.openPrice : lastPrice;
  const changePercent = Number.isFinite(incoming.changePercent)
    ? incoming.changePercent
    : openPrice === 0
      ? 0
      : ((lastPrice - openPrice) / openPrice) * 100;
  const volume = incoming.volume > 0 ? incoming.volume : (previous?.volume ?? incoming.volume);
  const quoteVolume = incoming.quoteVolume > 0 ? incoming.quoteVolume : (previous?.quoteVolume ?? incoming.quoteVolume);
  return {
    lastPrice,
    openPrice,
    changePercent,
    volume,
    quoteVolume,
  };
}

export function applyScreenerTicker(
  quotes: Record<string, Ticker24h>,
  pairId: string,
  ticker: Ticker24h,
): Record<string, Ticker24h> {
  return {
    ...quotes,
    [pairId]: mergeScreenerQuote(quotes[pairId], ticker),
  };
}

export function applyScreenerTickers(
  quotes: Record<string, Ticker24h>,
  updates: ReadonlyMap<string, Ticker24h>,
): Record<string, Ticker24h> {
  if (updates.size === 0) {
    return quotes;
  }
  const next = { ...quotes };
  for (const [pairId, ticker] of updates) {
    next[pairId] = mergeScreenerQuote(quotes[pairId], ticker);
  }
  return next;
}

export function isUsableScreenerTicker(ticker: Ticker24h): boolean {
  return Number.isFinite(ticker.lastPrice);
}
