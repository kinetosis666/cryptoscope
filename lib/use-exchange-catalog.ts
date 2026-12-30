"use client";

import { useEffect, useState } from "react";
import { getExchange, loadExchangePairs, pickDefaultPair } from "@/lib/market/registry";
import type { ExchangeId, MarketPair, Ticker24h } from "@/lib/market/types";

type CatalogState = {
  pairs: MarketPair[];
  loading: boolean;
  error: string | null;
};

export function useExchangeCatalog(exchangeId: ExchangeId): CatalogState {
  const [state, setState] = useState<CatalogState & { exchangeId: ExchangeId }>({
    exchangeId,
    pairs: [],
    loading: true,
    error: null,
  });

  useEffect(() => {
    const abort = new AbortController();

    void loadExchangePairs(exchangeId, abort.signal)
      .then((pairs) => {
        if (abort.signal.aborted) {
          return;
        }
        setState({
          exchangeId,
          pairs,
          loading: false,
          error: pairs.length === 0 ? "No spot markets are available on this exchange." : null,
        });
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) {
          return;
        }
        setState({
          exchangeId,
          pairs: [],
          loading: false,
          error: error instanceof Error ? error.message : "Unable to load markets.",
        });
      });

    return () => abort.abort();
  }, [exchangeId]);

  if (state.exchangeId !== exchangeId) {
    return { pairs: [], loading: true, error: null };
  }

  return state;
}

export function useVisibleQuotes(exchangeId: ExchangeId, pairs: MarketPair[]) {
  const [quotes, setQuotes] = useState<Record<string, Ticker24h>>({});
  const quoteKey = `${exchangeId}:${pairs.map((pair) => pair.nativeSymbol).join(",")}`;

  useEffect(() => {
    if (pairs.length === 0) {
      return;
    }

    const abort = new AbortController();
    const exchange = getExchange(exchangeId);
    const missing = pairs.filter((pair) => !quotes[pair.id]).slice(0, 24);

    if (missing.length === 0) {
      return;
    }

    void Promise.all(
      missing.map(async (pair) => {
        try {
          const ticker = await exchange.fetchTicker(pair, abort.signal);
          return [pair.id, ticker] as const;
        } catch {
          return null;
        }
      }),
    ).then((rows) => {
      if (abort.signal.aborted) {
        return;
      }
      setQuotes((current) => {
        const next = { ...current };
        for (const row of rows) {
          if (row) {
            next[row[0]] = row[1];
          }
        }
        return next;
      });
    });

    return () => abort.abort();
    // quotes is read to skip already loaded tickers; quoteKey captures the visible market set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exchangeId, quoteKey]);

  return quotes;
}

export function resolveActivePair(pairs: MarketPair[], pairId: string): MarketPair | null {
  return pairs.find((pair) => pair.id === pairId) ?? pickDefaultPair(pairs, pairId);
}
