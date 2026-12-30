"use client";

import { useEffect, useState } from "react";
import { NEWS_REFRESH_MS, resolveNewsRefreshMs, type NewsSnapshot } from "@/lib/news";

type NewsState = NewsSnapshot & {
  loading: boolean;
};

const EMPTY_STATE: NewsState = {
  items: [],
  sources: [],
  categories: [],
  updatedAt: 0,
  stale: false,
  refreshMs: NEWS_REFRESH_MS,
  error: null,
  loading: false,
};

export function useNews(enabled: boolean): NewsState {
  const [state, setState] = useState<NewsState>(EMPTY_STATE);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let cancelled = false;
    const abort = new AbortController();
    const refreshMs = resolveNewsRefreshMs(process.env.NEXT_PUBLIC_NEWS_REFRESH_MS);

    const load = async () => {
      setState((current) => ({ ...current, loading: current.items.length === 0 }));
      try {
        const response = await fetch("/api/news", { signal: abort.signal, cache: "no-store" });
        const payload = (await response.json()) as NewsSnapshot;
        if (cancelled) {
          return;
        }
        setState({
          items: Array.isArray(payload.items) ? payload.items : [],
          sources: Array.isArray(payload.sources) ? payload.sources : [],
          categories: Array.isArray(payload.categories) ? payload.categories : [],
          updatedAt: payload.updatedAt ?? 0,
          stale: Boolean(payload.stale),
          refreshMs: payload.refreshMs ?? refreshMs,
          error:
            payload.items?.length > 0
              ? (payload.error ?? null)
              : (payload.error ?? "Official announcements are unavailable."),
          loading: false,
        });
      } catch (caught) {
        if (cancelled || abort.signal.aborted) {
          return;
        }
        setState((current) => ({
          ...current,
          loading: false,
          error: caught instanceof Error ? caught.message : "Official announcements could not be loaded.",
        }));
      }
    };

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, refreshMs);

    return () => {
      cancelled = true;
      abort.abort();
      window.clearInterval(timer);
    };
  }, [enabled]);

  return state;
}
