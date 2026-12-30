"use client";

import { memo, useMemo, type CSSProperties } from "react";
import { MarketList } from "@/components/market-list";
import { WatchlistPanel } from "@/components/watchlist-panel";
import type { MarketSortDir, MarketSortKey } from "@/lib/market/catalog";
import type { ExchangeId, MarketPair, Ticker24h, WatchlistExchangeId, WatchlistItem } from "@/lib/market/types";
import type { MarketDataStore } from "@/lib/use-market-data";
import { useWatchlistLiveConnection, useWatchlistLiveSnapshot } from "@/lib/use-watchlist";
import {
  filterWatchlist,
  sortWatchlist,
  watchlistSortUsesQuotes,
  type WatchlistQuote,
  type WatchlistSortDir,
  type WatchlistSortKey,
} from "@/lib/watchlist";

const EMPTY_WATCHLIST_QUOTES: Record<string, WatchlistQuote> = {};

export type RightPanelTab = "markets" | "watchlist";

type MarketPanelProps = {
  tab: RightPanelTab;
  exchangeName: string;
  markets: MarketPair[];
  marketCount: number;
  quotes: Record<string, Ticker24h>;
  loading: boolean;
  error: string | null;
  query: string;
  quoteFilter: string;
  quoteOptions: string[];
  sortKey: MarketSortKey;
  sortDir: MarketSortDir;
  activePairId: string | null;
  marketStore: MarketDataStore;
  watchlistItems: WatchlistItem[];
  watchQuery: string;
  watchExchange: "all" | WatchlistExchangeId;
  watchSortKey: WatchlistSortKey;
  watchSortDir: WatchlistSortDir;
  exchangeId: ExchangeId;
  width: number;
  isFavorite?: (pairId: string) => boolean;
  onToggleFavorite?: (pair: MarketPair) => void;
  onTab: (tab: RightPanelTab) => void;
  onQuery: (value: string) => void;
  onQuoteFilter: (value: string) => void;
  onSort: (key: MarketSortKey) => void;
  onSelect: (pairId: string) => void;
  onWatchQuery: (value: string) => void;
  onWatchExchange: (value: "all" | WatchlistExchangeId) => void;
  onWatchSort: (key: WatchlistSortKey) => void;
  onWatchOpen: (item: WatchlistItem) => void;
  onWatchRemove: (item: WatchlistItem) => void;
};

function WatchlistLivePanel({
  watchlistItems,
  watchQuery,
  watchExchange,
  watchSortKey,
  watchSortDir,
  exchangeId,
  activePairId,
  onWatchQuery,
  onWatchExchange,
  onWatchSort,
  onWatchOpen,
  onWatchRemove,
}: Pick<
  MarketPanelProps,
  | "watchlistItems"
  | "watchQuery"
  | "watchExchange"
  | "watchSortKey"
  | "watchSortDir"
  | "exchangeId"
  | "activePairId"
  | "onWatchQuery"
  | "onWatchExchange"
  | "onWatchSort"
  | "onWatchOpen"
  | "onWatchRemove"
>) {
  const watchLive = useWatchlistLiveSnapshot();
  const filteredItems = useMemo(
    () => filterWatchlist(watchlistItems, watchQuery, watchExchange),
    [watchExchange, watchQuery, watchlistItems],
  );
  const quotesForSort = watchlistSortUsesQuotes(watchSortKey) ? watchLive.quotes : EMPTY_WATCHLIST_QUOTES;
  const watchItems = useMemo(
    () => sortWatchlist(filteredItems, quotesForSort, watchSortKey, watchSortDir),
    [filteredItems, quotesForSort, watchSortDir, watchSortKey],
  );

  return (
    <WatchlistPanel
      items={watchItems}
      quotes={watchLive.quotes}
      status={watchLive.status}
      error={watchLive.error}
      query={watchQuery}
      exchangeFilter={watchExchange}
      sortKey={watchSortKey}
      sortDir={watchSortDir}
      activeExchangeId={exchangeId}
      activePairId={activePairId}
      onQuery={onWatchQuery}
      onExchangeFilter={onWatchExchange}
      onSort={onWatchSort}
      onOpen={onWatchOpen}
      onRemove={onWatchRemove}
    />
  );
}

function MarketPanelView({
  tab,
  exchangeName,
  markets,
  marketCount,
  quotes,
  loading,
  error,
  query,
  quoteFilter,
  quoteOptions,
  sortKey,
  sortDir,
  activePairId,
  marketStore,
  watchlistItems,
  watchQuery,
  watchExchange,
  watchSortKey,
  watchSortDir,
  exchangeId,
  width,
  isFavorite,
  onToggleFavorite,
  onTab,
  onQuery,
  onQuoteFilter,
  onSort,
  onSelect,
  onWatchQuery,
  onWatchExchange,
  onWatchSort,
  onWatchOpen,
  onWatchRemove,
}: MarketPanelProps) {
  useWatchlistLiveConnection(watchlistItems);
  const watchCount = useMemo(
    () => filterWatchlist(watchlistItems, watchQuery, watchExchange).length,
    [watchExchange, watchQuery, watchlistItems],
  );

  return (
    <aside
      className="flex max-h-[480px] w-full shrink-0 flex-col overflow-hidden border-t border-[#2a2e39] lg:max-h-none lg:w-[var(--cs-right-panel-width)] lg:min-h-0 lg:border-t-0 lg:border-l"
      style={{ "--cs-right-panel-width": `${width}px` } as CSSProperties}
    >
      <div className="flex h-9 items-center justify-between border-b border-[#2a2e39] px-3">
        <div className="flex gap-1" role="tablist" aria-label="Right panel">
          {(
            [
              ["markets", "Markets"],
              ["watchlist", "Watchlist"],
            ] as const
          ).map(([id, label]) => {
            const selected = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onTab(id)}
                className={`h-6 cursor-pointer rounded-sm px-2 text-[11px] font-medium tracking-wide uppercase ${
                  selected ? "bg-[#1e222d] text-[#e8eaed]" : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <span className="text-[10px] text-[#787b86]">
          {tab === "markets" ? `${markets.length} / ${marketCount}` : `${watchCount} / ${watchlistItems.length}`}
        </span>
      </div>
      {tab === "markets" ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-col gap-2 border-b border-[#2a2e39] px-3 py-2">
            <input
              value={query}
              onChange={(event) => onQuery(event.target.value)}
              placeholder={`Search ${exchangeName} markets`}
              aria-label="Search exchange markets"
              className="h-8 w-full rounded-sm border border-[#2a2e39] bg-[#131722] px-2 text-xs text-[#d1d4dc] outline-none placeholder:text-[#787b86] focus:border-[#434651]"
            />
            <select
              value={quoteFilter}
              onChange={(event) => onQuoteFilter(event.target.value)}
              aria-label="Market quote currency"
              className="h-8 w-full cursor-pointer rounded-sm border border-[#2a2e39] bg-[#131722] px-2 text-xs text-[#d1d4dc] outline-none"
            >
              <option value="ALL">All quotes</option>
              {quoteOptions.map((quote) => (
                <option key={quote} value={quote}>
                  {quote}
                </option>
              ))}
            </select>
            {error ? <p className="text-[11px] text-[#f23645]">{error}</p> : null}
          </div>
          <MarketList
            markets={markets}
            activePairId={activePairId}
            quotes={quotes}
            marketStore={marketStore}
            loading={loading}
            sortKey={sortKey}
            sortDir={sortDir}
            onSort={onSort}
            onSelect={onSelect}
            isFavorite={isFavorite}
            onToggleFavorite={onToggleFavorite}
          />
        </div>
      ) : (
        <WatchlistLivePanel
          watchlistItems={watchlistItems}
          watchQuery={watchQuery}
          watchExchange={watchExchange}
          watchSortKey={watchSortKey}
          watchSortDir={watchSortDir}
          exchangeId={exchangeId}
          activePairId={activePairId}
          onWatchQuery={onWatchQuery}
          onWatchExchange={onWatchExchange}
          onWatchSort={onWatchSort}
          onWatchOpen={onWatchOpen}
          onWatchRemove={onWatchRemove}
        />
      )}
    </aside>
  );
}

export const MarketPanel = memo(MarketPanelView);
