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
