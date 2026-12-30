"use client";

import { useEffect, useState } from "react";
import { TOP_COINS_CACHE_MS, type RankedCoin, type TopCoinsSnapshot } from "@/lib/market/top-coins";

type TopCoinsState = {
  coins: RankedCoin[];
  updatedAt: number;
  source: string;
  stale: boolean;
  loading: boolean;
  error: string | null;
};

export function useTopCoins(): TopCoinsState {
  const [state, setState] = useState<TopCoinsState>({
    coins: [],
    updatedAt: 0,
    source: "CoinPaprika",
    stale: false,
    loading: true,
    error: null,
  });

  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();

    const load = async () => {
      try {
        const response = await fetch("/api/market/top-coins", { signal: abort.signal, cache: "no-store" });
        const payload = (await response.json()) as TopCoinsSnapshot;
        if (cancelled) {
          return;
        }
        setState({
          coins: Array.isArray(payload.coins) ? payload.coins : [],
          updatedAt: payload.updatedAt ?? 0,
          source: payload.source ?? "CoinPaprika",
          stale: Boolean(payload.stale),
          loading: false,
          error:
            payload.coins?.length > 0
              ? payload.stale
                ? (payload.error ?? "Using cached market-cap ranking.")
                : null
              : (payload.error ?? "Market-cap ranking is unavailable."),
        });
      } catch (caught) {
        if (cancelled || abort.signal.aborted) {
          return;
        }
        setState((current) => ({
          ...current,
          loading: false,
          error: caught instanceof Error ? caught.message : "Unable to load market-cap rankings.",
        }));
      }
    };

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, TOP_COINS_CACHE_MS);

    return () => {
      cancelled = true;
      abort.abort();
      window.clearInterval(timer);
    };
  }, []);

  return state;
}
