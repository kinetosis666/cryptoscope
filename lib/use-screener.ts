"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ExchangeId, MarketPair, Ticker24h } from "@/lib/market/types";
import {
  parseScreenerCollapsed,
  SCREENER_STORAGE_KEY,
  serializeScreenerCollapsed,
} from "@/lib/screener";
import { createScreenerQuoteSession } from "@/lib/screener-live";
import {
  emptyScreenerQuoteState,
  screenerPairKey,
  visibleScreenerQuoteState,
  type ScreenerQuoteState,
} from "@/lib/screener-quotes";

type ScreenerMarketState = {
  quotes: Record<string, Ticker24h>;
  loading: boolean;
  error: string | null;
};

const listeners = new Set<() => void>();
let collapsed = false;
let hydrated = false;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function hydrate() {
  if (hydrated || typeof window === "undefined") {
    return;
  }
  collapsed = parseScreenerCollapsed(window.localStorage.getItem(SCREENER_STORAGE_KEY));
  hydrated = true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): boolean {
  hydrate();
  return collapsed;
}

function getServerSnapshot(): boolean {
  return false;
}

export function useScreenerCollapsed() {
  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    collapsed: value,
    setCollapsed(next: boolean) {
      collapsed = next;
      hydrated = true;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SCREENER_STORAGE_KEY, serializeScreenerCollapsed(next));
      }
      emit();
    },
  };
}

export function useScreenerQuotes(exchangeId: ExchangeId, pairs: MarketPair[]): ScreenerMarketState {
  const pairKey = screenerPairKey(exchangeId, pairs);
  const [state, setState] = useState<ScreenerQuoteState>(() =>
    emptyScreenerQuoteState(pairKey, pairs.length > 0),
  );

  useEffect(() => {
    if (pairs.length === 0) {
      return;
    }

    const session = createScreenerQuoteSession({
      exchangeId,
      pairs,
      onState: setState,
    });
    return () => session.dispose();
    // pairKey captures the current exchange catalog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exchangeId, pairKey]);

  return visibleScreenerQuoteState(state, exchangeId, pairs);
}
