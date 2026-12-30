"use client";

import { useEffect, useMemo } from "react";
import { MarketChart } from "@/components/market-chart";
import type { EnabledIndicators } from "@/lib/indicators";
import { formatChange, formatPrice, type ChartType, type Timeframe } from "@/lib/market-data";
import { rangeStartTime, visibleRangeForChart, type ChartRangeId } from "@/lib/market/history";
import type { ExchangeId } from "@/lib/market/types";
import {
  useMarketHistoryActions,
  useMarketSnapshot,
  useMarketTicker,
  type MarketDataStore,
} from "@/lib/use-market-data";

function statusTone(status: string): string {
  if (status === "Live") {
    return "text-[#089981]";
  }
  if (status === "Connecting") {
    return "text-[#f0b90b]";
  }
  return "text-[#f23645]";
}

export function ChartPriceHeader({
  store,
  pairLabel,
  exchangeName,
  nativeSymbol,
}: {
  store: MarketDataStore;
  pairLabel: string;
  exchangeName: string;
  nativeSymbol: string | null;
}) {
  const ticker = useMarketTicker(store);
  const positive = (ticker.change ?? 0) >= 0;
  return (
    <div className="flex items-end gap-3 border-b border-[#2a2e39] px-3 py-2">
      <div>
        <p className="text-[10px] tracking-wide text-[#787b86] uppercase">{pairLabel}</p>
        <p className="font-mono text-xl leading-6 font-semibold text-[#e8eaed]">
          {ticker.price === null ? "—" : formatPrice(ticker.price)}
        </p>
      </div>
      <p className={`pb-0.5 font-mono text-sm font-medium ${positive ? "text-[#089981]" : "text-[#f23645]"}`}>
        {ticker.change === null ? "—" : formatChange(ticker.change)}
        <span className="ml-1 text-[10px] font-normal text-[#787b86]">24h</span>
      </p>
      <p className="mb-0.5 hidden text-[10px] text-[#787b86] sm:block">
        {nativeSymbol ? `${exchangeName} · ${nativeSymbol}` : "Loading markets"}
      </p>
    </div>
  );
}

export function LiveMarketStatus({ store }: { store: MarketDataStore }) {
  const ticker = useMarketTicker(store);
  return (
    <span className={`text-[10px] font-medium tracking-wide uppercase ${statusTone(ticker.status)}`}>
      {ticker.status}
    </span>
  );
}

export function ChartWorkspace({
  store,
  chartRange,
  chartType,
  showGrid,
  enabledIndicators,
  exchangeId,
  exchangeName,
  pairId,
  pairLabel,
  nativeSymbol,
  timeframe,
  catalogLoading,
  catalogError,
}: {
  store: MarketDataStore;
  chartRange: ChartRangeId | null;
  chartType: ChartType;
  showGrid: boolean;
  enabledIndicators: EnabledIndicators;
  exchangeId: ExchangeId;
  exchangeName: string;
  pairId: string;
  pairLabel: string;
  nativeSymbol: string | null;
  timeframe: Timeframe;
  catalogLoading: boolean;
  catalogError: string | null;
}) {
  const snapshot = useMarketSnapshot(store);
  const { loadOlderHistory, ensureHistoryFrom } = useMarketHistoryActions(store);
  const bars = snapshot.bars;
  const firstBarTime = bars[0]?.time;
  const lastBarTime = bars[bars.length - 1]?.time;
  const visibleTimeRange = useMemo(
    () => visibleRangeForChart(bars, chartRange),
    // Range uses only the first and last candle times, not live OHLC values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chartRange, firstBarTime, lastBarTime],
  );
  const loading = catalogLoading || snapshot.loading;

  useEffect(() => {
    if (!chartRange || snapshot.loading || lastBarTime === undefined || snapshot.historyExhausted) {
      return;
    }
    void ensureHistoryFrom(rangeStartTime(chartRange, lastBarTime));
  }, [
    chartRange,
    ensureHistoryFrom,
    lastBarTime,
    snapshot.historyExhausted,
    snapshot.historyKey,
    snapshot.loading,
  ]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <MarketChart
        bars={bars}
        chartType={chartType}
        showGrid={showGrid}
        historyKey={snapshot.historyKey}
        historyRevision={snapshot.historyRevision}
        visibleTimeRange={visibleTimeRange}
        historyLoading={snapshot.historyLoading}
        historyExhausted={snapshot.historyExhausted}
        historyError={snapshot.historyError}
        onNeedOlderHistory={() => {
          void loadOlderHistory();
        }}
        enabledIndicators={enabledIndicators}
        exchangeId={exchangeId}
        pairId={pairId}
        timeframe={timeframe}
        loading={loading}
      />
      {loading ? (
        <div className="absolute inset-0 z-10 grid place-items-center bg-[#0b0e11]/80 text-xs text-[#d1d4dc]">
          {catalogLoading
            ? `Loading ${exchangeName} markets…`
            : `Loading ${nativeSymbol ?? pairLabel} candles…`}
        </div>
      ) : null}
      {catalogError || (snapshot.error && bars.length === 0) ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 rounded-sm border border-[#2a2e39] bg-[#131722] px-3 py-2 text-xs text-[#f23645]">
          {catalogError ?? snapshot.error}
        </div>
      ) : null}
      {!loading &&
      (snapshot.historyLoading ||
        snapshot.historyError ||
        snapshot.historyNote ||
        (snapshot.error && bars.length > 0)) ? (
        <div
          className={`pointer-events-none absolute bottom-3 left-12 z-10 max-w-[min(100%-4rem,28rem)] rounded-sm border border-[#2a2e39] bg-[#131722]/90 px-2 py-1 text-[10px] ${
            snapshot.historyError || (snapshot.error && bars.length > 0)
              ? "text-[#f23645]"
              : "text-[#d1d4dc]"
          }`}
        >
          {snapshot.historyLoading
            ? "Loading older candles…"
            : (snapshot.historyError ??
              (snapshot.error && bars.length > 0 ? snapshot.error : snapshot.historyNote))}
        </div>
      ) : null}
    </div>
  );
}
