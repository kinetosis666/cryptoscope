"use client";

import { memo, useEffect, useRef, useState } from "react";
import { formatChange, formatPrice, formatVolume } from "@/lib/market-data";
import type { MarketSortDir, MarketSortKey } from "@/lib/market/catalog";
import type { MarketPair, Ticker24h } from "@/lib/market/types";
import { useMarketTicker, type MarketDataStore } from "@/lib/use-market-data";

const ROW_HEIGHT = 44;
const OVERSCAN = 8;

type MarketListProps = {
  markets: MarketPair[];
  activePairId: string | null;
  quotes: Record<string, Ticker24h>;
  marketStore: MarketDataStore;
  loading: boolean;
  sortKey: MarketSortKey;
  sortDir: MarketSortDir;
  onSort: (key: MarketSortKey) => void;
  onSelect: (pairId: string) => void;
  isFavorite?: (pairId: string) => boolean;
  onToggleFavorite?: (pair: MarketPair) => void;
};

const SORTS: Array<{ key: MarketSortKey; label: string }> = [
  { key: "symbol", label: "Pair" },
  { key: "price", label: "Last" },
  { key: "change", label: "24h %" },
  { key: "volume", label: "24h Vol" },
];

function StaticMarketQuote({ quote }: { quote: Ticker24h | undefined }) {
  const rowChange = quote?.changePercent ?? null;
  const up = (rowChange ?? 0) >= 0;
  return (
    <>
      <span className="text-right font-mono text-[11px] text-[#d1d4dc]">
        {quote?.lastPrice == null ? "—" : formatPrice(quote.lastPrice)}
      </span>
      <span className={`text-right font-mono text-[11px] ${up ? "text-[#089981]" : "text-[#f23645]"}`}>
        {rowChange === null ? "—" : formatChange(rowChange)}
      </span>
    </>
  );
}

function SelectedMarketQuote({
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
    <>
      <span className="text-right font-mono text-[11px] text-[#d1d4dc]">
        {rowPrice === null ? "—" : formatPrice(rowPrice)}
      </span>
      <span className={`text-right font-mono text-[11px] ${up ? "text-[#089981]" : "text-[#f23645]"}`}>
        {rowChange === null ? "—" : formatChange(rowChange)}
      </span>
    </>
  );
}

function MarketListView({
  markets,
  activePairId,
  quotes,
  marketStore,
  loading,
  sortKey,
  sortDir,
  onSort,
  onSelect,
  isFavorite,
  onToggleFavorite,
}: MarketListProps) {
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

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid grid-cols-[28px_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.7fr)_minmax(0,0.8fr)] border-b border-[#2a2e39] px-2 py-1.5 text-[10px] tracking-wide text-[#787b86] uppercase">
        <span />
        {SORTS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onSort(item.key)}
            className={`cursor-pointer text-left hover:text-[#d1d4dc] ${item.key === "symbol" ? "" : "text-right"}`}
          >
            {item.label}
            {sortKey === item.key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
          </button>
        ))}
      </div>
      {loading && markets.length === 0 ? (
        <p className="px-3 py-4 text-xs text-[#787b86]">Loading markets…</p>
      ) : markets.length === 0 ? (
        <p className="px-3 py-4 text-xs text-[#787b86]">No markets match that search.</p>
      ) : (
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
                  className={`absolute right-0 left-0 grid w-full grid-cols-[28px_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.7fr)_minmax(0,0.8fr)] items-center border-b border-[#2a2e39] px-2 hover:bg-[#131722] ${
                    selected ? "bg-[#131722]" : ""
                  }`}
                  style={{ top: (start + index) * ROW_HEIGHT, height: ROW_HEIGHT }}
                >
                  {onToggleFavorite ? (
                    <button
                      type="button"
                      aria-label={
                        isFavorite?.(market.id) ? `Remove ${market.id} from watchlist` : `Add ${market.id} to watchlist`
                      }
                      onClick={() => onToggleFavorite(market)}
                      className={`cursor-pointer text-sm ${isFavorite?.(market.id) ? "text-[#f0b90b]" : "text-[#787b86] hover:text-[#d1d4dc]"}`}
                    >
                      {isFavorite?.(market.id) ? "★" : "☆"}
                    </button>
                  ) : (
                    <span />
                  )}
                  <button type="button" onClick={() => onSelect(market.id)} className="min-w-0 cursor-pointer text-left">
                    <span className="block truncate text-xs font-medium text-[#e8eaed]">{market.id}</span>
                    <span className="block truncate text-[10px] text-[#787b86]">{market.nativeSymbol}</span>
                  </button>
                  {selected ? (
                    <SelectedMarketQuote store={marketStore} quote={quote} />
                  ) : (
                    <StaticMarketQuote quote={quote} />
                  )}
                  <span className="text-right font-mono text-[11px] text-[#d1d4dc]">
                    {quote ? formatVolume(quote.quoteVolume) : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export const MarketList = memo(MarketListView);
