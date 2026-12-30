"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  PanelLeftClose,
  PanelLeftOpen,
  ScanSearch,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { formatChange, formatPrice } from "@/lib/market-data";
import { EXCHANGES } from "@/lib/market/registry";
import type { ScreenerMarket } from "@/lib/market/match-top-coins";
import type { ExchangeId, MarketPair, Ticker24h } from "@/lib/market/types";
import type { ScreenerMode } from "@/lib/screener";
import { useMarketTicker, type MarketDataStore } from "@/lib/use-market-data";

const ROW_HEIGHT = 36;
const OVERSCAN = 10;

type ScreenerPanelProps = {
  collapsed: boolean;
  mobileOpen: boolean;
  exchangeId: ExchangeId;
  query: string;
  quoteFilter: string;
  quoteOptions: string[];
  mode: ScreenerMode;
  markets: ScreenerMarket[];
  quotes: Record<string, Ticker24h>;
  loading: boolean;
  error: string | null;
  universeNote: string | null;
  updatedLabel: string | null;
  emptyLabel: string;
  activePairId: string | null;
  marketStore: MarketDataStore;
  isFavorite?: (pairId: string) => boolean;
  onToggleFavorite?: (pair: MarketPair) => void;
  onCollapsed: (collapsed: boolean) => void;
  onMobileOpen: (open: boolean) => void;
  onExchange: (exchangeId: ExchangeId) => void;
  onQuery: (value: string) => void;
  onQuoteFilter: (value: string) => void;
  onMode: (mode: ScreenerMode) => void;
  onSelect: (pairId: string) => void;
};

const MODES: Array<{ id: ScreenerMode; label: string; title: string; icon: typeof TrendingUp }> = [
  { id: "gainers", label: "Gainers", title: "Top Gainers", icon: TrendingUp },
  { id: "losers", label: "Losers", title: "Top Losers", icon: TrendingDown },
  { id: "active", label: "Active", title: "Most Active", icon: Activity },
];

export function ScreenerPanel({
  collapsed,
  mobileOpen,
  exchangeId,
  query,
  quoteFilter,
  quoteOptions,
  mode,
  markets,
  quotes,
  loading,
  error,
  universeNote,
  updatedLabel,
  emptyLabel,
  activePairId,
  marketStore,
  isFavorite,
  onToggleFavorite,
  onCollapsed,
  onMobileOpen,
  onExchange,
  onQuery,
  onQuoteFilter,
  onMode,
  onSelect,
}: ScreenerPanelProps) {
  const expanded = mobileOpen || !collapsed;

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close screener"
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => onMobileOpen(false)}
        />
      ) : null}
      <aside
        className={`flex shrink-0 flex-col border-[#2a2e39] bg-[#0b0e11] ${
          mobileOpen
            ? "fixed inset-y-0 left-0 z-40 w-[200px] border-r lg:static lg:z-auto"
            : "hidden lg:flex"
        } ${collapsed && !mobileOpen ? "lg:w-[46px]" : "lg:w-[200px]"}`}
      >
        {expanded ? (
          <ExpandedScreener
            exchangeId={exchangeId}
            query={query}
            quoteFilter={quoteFilter}
            quoteOptions={quoteOptions}
            mode={mode}
            markets={markets}
            quotes={quotes}
            loading={loading}
            error={error}
            universeNote={universeNote}
            updatedLabel={updatedLabel}
            emptyLabel={emptyLabel}
            activePairId={activePairId}
            marketStore={marketStore}
            isFavorite={isFavorite}
            onToggleFavorite={onToggleFavorite}
            onCollapse={() => {
              onCollapsed(true);
              onMobileOpen(false);
            }}
            onExchange={onExchange}
            onQuery={onQuery}
            onQuoteFilter={onQuoteFilter}
            onMode={onMode}
            onSelect={(pairId) => {
              onSelect(pairId);
              onMobileOpen(false);
            }}
          />
        ) : (
          <CollapsedScreener
            mode={mode}
            onExpand={() => onCollapsed(false)}
            onMode={(next) => {
              onMode(next);
              onCollapsed(false);
            }}
          />
        )}
      </aside>
    </>
  );
}

function CollapsedScreener({
  mode,
  onExpand,
  onMode,
}: {
  mode: ScreenerMode;
  onExpand: () => void;
  onMode: (mode: ScreenerMode) => void;
}) {
  return (
    <div className="flex h-full flex-col items-center gap-1 border-r border-[#2a2e39] py-2">
      <button
        type="button"
        title="Open screener"
        aria-label="Open screener"
        onClick={onExpand}
        className="grid h-8 w-8 cursor-pointer place-items-center rounded-sm text-[#d1d4dc] hover:bg-[#1e222d]"
      >
        <PanelLeftOpen className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Screener"
        aria-label="Screener"
        onClick={onExpand}
        className="grid h-8 w-8 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
      >
        <ScanSearch className="h-4 w-4" />
      </button>
      {MODES.map((item) => {
        const Icon = item.icon;
        const selected = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={item.title}
            aria-label={item.title}
            aria-pressed={selected}
            onClick={() => onMode(item.id)}
            className={`grid h-8 w-8 cursor-pointer place-items-center rounded-sm ${
              selected ? "bg-[#1e222d] text-[#e8eaed]" : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
            }`}
          >
            <Icon className="h-4 w-4" />
          </button>
        );
      })}
    </div>
  );
}

function ExpandedScreener({
  exchangeId,
  query,
  quoteFilter,
  quoteOptions,
  mode,
  markets,
  quotes,
  loading,
  error,
  universeNote,
  updatedLabel,
  emptyLabel,
  activePairId,
  marketStore,
  isFavorite,
  onToggleFavorite,
  onCollapse,
  onExchange,
  onQuery,
  onQuoteFilter,
  onMode,
  onSelect,
}: Omit<ScreenerPanelProps, "collapsed" | "mobileOpen" | "onCollapsed" | "onMobileOpen"> & {
  onCollapse: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col border-r border-[#2a2e39]">
      <div className="flex h-9 items-center justify-between border-b border-[#2a2e39] px-2">
        <span className="text-[10px] font-medium tracking-wide text-[#787b86] uppercase">Screener</span>
        <button
          type="button"
          title="Collapse screener"
          aria-label="Collapse screener"
          onClick={onCollapse}
          className="grid h-6 w-6 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
        >
          <PanelLeftClose className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex flex-col gap-1.5 border-b border-[#2a2e39] px-2 py-1.5">
        <select
          value={exchangeId}
          onChange={(event) => onExchange(event.target.value as ExchangeId)}
          aria-label="Screener exchange"
          className="h-7 w-full cursor-pointer rounded-sm border border-[#2a2e39] bg-[#131722] px-1.5 text-[11px] text-[#d1d4dc] outline-none"
        >
          {EXCHANGES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <label className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-1.5 h-3 w-3 -translate-y-1/2 text-[#787b86]" />
          <input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Search pairs"
            aria-label="Search screener pairs"
            className="h-7 w-full rounded-sm border border-[#2a2e39] bg-[#131722] pr-1.5 pl-6 text-[11px] text-[#d1d4dc] outline-none placeholder:text-[#787b86]"
          />
        </label>
        <select
          value={quoteFilter}
          onChange={(event) => onQuoteFilter(event.target.value)}
          aria-label="Quote currency"
          className="h-7 w-full cursor-pointer rounded-sm border border-[#2a2e39] bg-[#131722] px-1.5 text-[11px] text-[#d1d4dc] outline-none"
        >
          <option value="ALL">All quotes</option>
          {quoteOptions.map((quote) => (
            <option key={quote} value={quote}>
              {quote}
            </option>
          ))}
        </select>
        <div className="flex gap-0.5" role="tablist" aria-label="Screener mode">
          {MODES.map((item) => {
            const selected = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                title={item.title}
                onClick={() => onMode(item.id)}
                className={`h-6 flex-1 cursor-pointer rounded-sm text-[10px] font-medium ${
                  selected ? "bg-[#1e222d] text-[#e8eaed]" : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      {error ? <p className="px-2 py-1 text-[10px] text-[#f23645]">{error}</p> : null}
      {universeNote ? <p className="px-2 py-1 text-[10px] leading-4 text-[#787b86]">{universeNote}</p> : null}
      <ScreenerList
        markets={markets}
        quotes={quotes}
        loading={loading}
        emptyLabel={emptyLabel}
        activePairId={activePairId}
        marketStore={marketStore}
        isFavorite={isFavorite}
        onToggleFavorite={onToggleFavorite}
        onSelect={onSelect}
      />
      {updatedLabel ? (
        <p className="border-t border-[#2a2e39] px-2 py-1 text-[10px] leading-4 text-[#c5c8d0]">
          {updatedLabel}{" "}
          <a href="https://coinpaprika.com/" target="_blank" rel="noreferrer" className="underline hover:text-[#d1d4dc]">
            Powered by CoinPaprika
          </a>
        </p>
      ) : (
        <p className="border-t border-[#2a2e39] px-2 py-1 text-[10px] leading-4 text-[#c5c8d0]">
          <a href="https://coinpaprika.com/" target="_blank" rel="noreferrer" className="underline hover:text-[#d1d4dc]">
            Powered by CoinPaprika
          </a>
        </p>
      )}
    </div>
  );
}

function StaticScreenerQuote({ quote }: { quote: Ticker24h | undefined }) {
  const rowChange = quote?.changePercent ?? null;
  const up = (rowChange ?? 0) >= 0;
  return (
    <span className="shrink-0 text-right">
      <span className="block font-mono text-[10px] leading-3 text-[#d1d4dc]">
        {quote?.lastPrice == null ? "—" : formatPrice(quote.lastPrice)}
      </span>
      <span className={`block font-mono text-[10px] leading-3 ${up ? "text-[#089981]" : "text-[#f23645]"}`}>
        {rowChange === null ? "—" : formatChange(rowChange)}
      </span>
    </span>
  );
}

function SelectedScreenerQuote({
  store,
  quote,
}: {
  store: MarketDataStore;
  quote: Ticker24h | undefined;
}) {
  const ticker = useMarketTicker(store);
  const rowPrice = ticker.price ?? quote?.lastPrice ?? null;
  const rowChange = ticker.change ?? quote?.changePercent ?? null;
  const up = (rowChange ?? 0) >= 0;
  return (
    <span className="shrink-0 text-right">
      <span className="block font-mono text-[10px] leading-3 text-[#d1d4dc]">
        {rowPrice === null ? "—" : formatPrice(rowPrice)}
      </span>
      <span className={`block font-mono text-[10px] leading-3 ${up ? "text-[#089981]" : "text-[#f23645]"}`}>
        {rowChange === null ? "—" : formatChange(rowChange)}
      </span>
    </span>
  );
}

function ScreenerList({
  markets,
  quotes,
  loading,
  emptyLabel,
  activePairId,
  marketStore,
  isFavorite,
  onToggleFavorite,
  onSelect,
}: {
  markets: ScreenerMarket[];
  quotes: Record<string, Ticker24h>;
  loading: boolean;
  emptyLabel: string;
  activePairId: string | null;
  marketStore: MarketDataStore;
  isFavorite?: (pairId: string) => boolean;
  onToggleFavorite?: (pair: MarketPair) => void;
  onSelect: (pairId: string) => void;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(480);

  useEffect(() => {
    const node = listRef.current;
    if (!node) {
      return;
    }
    const updateHeight = () => {
      if (node.clientHeight > 0) {
        setViewportHeight(node.clientHeight);
      }
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, [loading, markets.length]);

  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const end = Math.min(markets.length, start + visibleCount);
  const visible = markets.slice(start, end);

  if (loading && markets.length === 0) {
    return <p className="px-2 py-3 text-[11px] text-[#787b86]">Loading markets…</p>;
  }

  if (markets.length === 0) {
    return <p className="px-2 py-3 text-[11px] text-[#787b86]">{emptyLabel}</p>;
  }

  return (
    <div
      ref={listRef}
      className="min-h-0 flex-1 overflow-y-auto"
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <div className="relative" style={{ height: markets.length * ROW_HEIGHT }}>
        {visible.map((market, index) => {
          const selected = market.id === activePairId;
          const quote = quotes[market.id];
          return (
            <div
              key={market.id}
              className={`absolute right-0 left-0 flex w-full items-center gap-1 border-b border-[#2a2e39] px-1.5 hover:bg-[#131722] ${
                selected ? "bg-[#1e222d]" : ""
              }`}
              style={{ top: (start + index) * ROW_HEIGHT, height: ROW_HEIGHT }}
            >
              {onToggleFavorite ? (
                <button
                  type="button"
                  aria-label={isFavorite?.(market.id) ? `Remove ${market.id} from watchlist` : `Add ${market.id} to watchlist`}
                  onClick={() => onToggleFavorite(market)}
                  className={`cursor-pointer text-[11px] ${isFavorite?.(market.id) ? "text-[#f0b90b]" : "text-[#787b86] hover:text-[#d1d4dc]"}`}
                >
                  {isFavorite?.(market.id) ? "★" : "☆"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onSelect(market.id)}
                className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-1 text-left"
              >
              <span className="min-w-0 truncate text-[11px] font-medium text-[#e8eaed]">
                <span className="mr-1 text-[10px] text-[#787b86]">#{market.rank}</span>
                {market.id}
              </span>
              {selected ? (
                <SelectedScreenerQuote store={marketStore} quote={quote} />
              ) : (
                <StaticScreenerQuote quote={quote} />
              )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
