"use client";

import { useEffect, useRef, useState } from "react";
import {
  applyKlineUpdate,
  BINANCE_WS_BASE,
  BINANCE_WS_FALLBACK,
  changeFromOpen,
  fetchKlines,
  fetchTicker24h,
  klineStreamUrl,
  LIVE_SYMBOL,
  normalizeKlineEvent,
} from "@/lib/binance";
import type { OhlcvBar, Timeframe } from "@/lib/market-data";

export type ConnectionStatus = "Connecting" | "Live" | "Disconnected";

type LiveMarketState = {
  bars: OhlcvBar[];
  price: number | null;
  change: number | null;
  loading: boolean;
  error: string | null;
  status: ConnectionStatus;
  historyKey: string;
};

const INITIAL_STATE: LiveMarketState = {
  bars: [],
  price: null,
  change: null,
  loading: true,
  error: null,
  status: "Connecting",
  historyKey: "idle",
};

function backoffMs(attempt: number): number {
  const base = Math.min(30_000, 1000 * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 250);
  return base + jitter;
}

export function useBinanceKlines(timeframe: Timeframe): LiveMarketState {
  const [state, setState] = useState<LiveMarketState>(INITIAL_STATE);
  const sessionRef = useRef(0);

  useEffect(() => {
    const session = sessionRef.current + 1;
    sessionRef.current = session;

    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let abort: AbortController | null = null;
    let attempt = 0;
    let historyReady = false;
    let pendingCandles: OhlcvBar[] = [];
    let openPrice: number | null = null;
    let usingFallbackWs = false;

    const isCurrent = () => !cancelled && sessionRef.current === session;

    const clearReconnect = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const closeSocket = () => {
      if (!socket) {
        return;
      }
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
      }
      socket = null;
    };

    const publishCandle = (candle: OhlcvBar) => {
      setState((current) => {
        const bars = applyKlineUpdate(current.bars, candle);
        const price = candle.close;
        const change =
          openPrice === null ? current.change : changeFromOpen(price, openPrice);
        return {
          ...current,
          bars,
          price,
          change,
          loading: false,
          error: null,
        };
      });
    };

    const scheduleReconnect = () => {
      if (!isCurrent() || reconnectTimer !== null) {
        return;
      }
      setState((current) => ({
        ...current,
        status: current.bars.length > 0 ? "Disconnected" : "Connecting",
      }));
      const delay = backoffMs(attempt);
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        void startSession(true);
      }, delay);
    };

    const connectSocket = () => {
      if (!isCurrent()) {
        return;
      }
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        return;
      }

      closeSocket();
      const base = usingFallbackWs ? BINANCE_WS_FALLBACK : BINANCE_WS_BASE;
      const nextSocket = new WebSocket(klineStreamUrl(LIVE_SYMBOL, timeframe, base));
      socket = nextSocket;

      nextSocket.onopen = () => {
        if (!isCurrent() || socket !== nextSocket) {
          nextSocket.close();
          return;
        }
        attempt = 0;
        setState((current) => ({
          ...current,
          status: "Live",
          error: current.bars.length > 0 ? null : current.error,
        }));
      };

      nextSocket.onmessage = (event) => {
        if (!isCurrent() || socket !== nextSocket) {
          return;
        }
        try {
          const payload = JSON.parse(String(event.data)) as unknown;
          const candle = normalizeKlineEvent(payload, timeframe);
          if (!candle) {
            return;
          }
          if (!historyReady) {
            pendingCandles.push(candle);
            return;
          }
          publishCandle(candle);
        } catch {
          // Ignore malformed public stream payloads and keep the last good candle.
        }
      };

      nextSocket.onerror = () => {
        if (!isCurrent() || socket !== nextSocket) {
          return;
        }
        setState((current) => ({
          ...current,
          status: current.bars.length > 0 ? "Disconnected" : "Connecting",
        }));
      };

      nextSocket.onclose = () => {
        if (!isCurrent() || socket !== nextSocket) {
          return;
        }
        socket = null;
        if (!usingFallbackWs) {
          usingFallbackWs = true;
        }
        scheduleReconnect();
      };
    };

    const startSession = async (isReconnect: boolean) => {
      if (!isCurrent()) {
        return;
      }

      abort?.abort();
      abort = new AbortController();
      if (isReconnect) {
        closeSocket();
      }
      historyReady = false;
      pendingCandles = [];

      setState((current) => ({
        ...current,
        loading: current.bars.length === 0,
        error: null,
        status: "Connecting",
      }));

      try {
        const [bars, ticker] = await Promise.all([
          fetchKlines(LIVE_SYMBOL, timeframe, abort.signal),
          fetchTicker24h(LIVE_SYMBOL, abort.signal).catch(() => null),
        ]);

        if (!isCurrent()) {
          return;
        }

        openPrice = ticker?.openPrice ?? null;
        let nextBars = bars;
        for (const candle of pendingCandles) {
          nextBars = applyKlineUpdate(nextBars, candle);
        }
        pendingCandles = [];
        historyReady = true;

        const last = nextBars[nextBars.length - 1];
        const price = last?.close ?? ticker?.lastPrice ?? null;
        const change =
          price !== null && openPrice !== null
            ? changeFromOpen(price, openPrice)
            : (ticker?.changePercent ?? null);

        setState({
          bars: nextBars,
          price,
          change,
          loading: false,
          error: nextBars.length === 0 ? "Binance returned no BTCUSDT candles." : null,
          status: socket?.readyState === WebSocket.OPEN ? "Live" : "Connecting",
          historyKey: `${LIVE_SYMBOL}:${timeframe}:${Date.now()}`,
        });

        if (!isReconnect || !socket || socket.readyState !== WebSocket.OPEN) {
          connectSocket();
        }
      } catch (error) {
        if (!isCurrent() || abort.signal.aborted) {
          return;
        }
        const message = error instanceof Error ? error.message : "Unable to load Binance market data.";
        setState((current) => ({
          ...current,
          loading: false,
          error: message,
          status: "Disconnected",
        }));
        scheduleReconnect();
      }
    };

    void startSession(false);

    return () => {
      cancelled = true;
      abort?.abort();
      clearReconnect();
      closeSocket();
    };
  }, [timeframe]);

  return state;
}
