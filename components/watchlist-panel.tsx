"use client";

import { useEffect, useState } from "react";
import { formatChange, formatPrice, formatVolume } from "@/lib/market-data";
import { watchlistKey, type WatchlistExchangeId, type WatchlistItem } from "@/lib/market/types";
import {
  WATCHLIST_STALE_MS,
  type WatchlistQuote,
  type WatchlistSortDir,
  type WatchlistSortKey,
} from "@/lib/watchlist";

type WatchlistPanelProps = {
  items: WatchlistItem[];
  quotes: Record<string, WatchlistQuote>;
  status: Record<WatchlistExchangeId, "Connecting" | "Live" | "Disconnected">;
  error: string | null;
  query: string;
  exchangeFilter: "all" | WatchlistExchangeId;
  sortKey: WatchlistSortKey;
  sortDir: WatchlistSortDir;
  activeExchangeId: string;
  activePairId: string | null;
  onQuery: (value: string) => void;
  onExchangeFilter: (value: "all" | WatchlistExchangeId) => void;
  onSort: (key: WatchlistSortKey) => void;
  onOpen: (item: WatchlistItem) => void;
  onRemove: (item: WatchlistItem) => void;
};

function statusTone(status: string): string {
  if (status === "Live") {
    return "text-[#089981]";
  }
  if (status === "Connecting") {
    return "text-[#f0b90b]";
  }
  return "text-[#f23645]";
}

export function WatchlistPanel({
  items,
  quotes,
  status,
  error,
  query,
  exchangeFilter,
  sortKey,
  sortDir,
  activeExchangeId,
  activePairId,
  onQuery,
  onExchangeFilter,
  onSort,
  onOpen,
  onRemove,
}: WatchlistPanelProps) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b border-[#2a2e39] px-3 py-2">
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Search watchlist"
          aria-label="Search watchlist"
          className="h-8 w-full rounded-sm border border-[#2a2e39] bg-[#131722] px-2 text-xs text-[#d1d4dc] outline-none placeholder:text-[#787b86] focus:border-[#434651]"
        />
        <div className="flex flex-wrap gap-1">
          {(["all", "binance", "kraken"] as const).map((value) => {
            const selected = exchangeFilter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => onExchangeFilter(value)}
                className={`h-6 cursor-pointer rounded-sm px-2 text-[10px] font-medium uppercase ${
                  selected ? "bg-[#1e222d] text-[#e8eaed]" : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
                }`}
              >
                {value}
              </button>
            );
          })}
          <span className={`ml-auto text-[10px] uppercase ${statusTone(status.binance)}`}>BN {status.binance}</span>
          <span className={`text-[10px] uppercase ${statusTone(status.kraken)}`}>KR {status.kraken}</span>
        </div>
        {error ? <p className="text-[11px] text-[#f23645]">{error}</p> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 bg-[#0b0e11] text-[10px] tracking-wide text-[#787b86] uppercase">
            <tr>
              <th className="px-1.5 py-2 font-medium sm:px-2">
                <button type="button" onClick={() => onSort("symbol")} className="cursor-pointer hover:text-[#d1d4dc]">
                  Symbol
                  {sortKey === "symbol" ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                </button>
              </th>
              <th className="px-1.5 py-2 font-medium sm:px-2">Exchange</th>
              {(
                [
                  ["price", "Last"],
                  ["change", "24h %"],
                  ["volume", "24h Vol"],
                ] as const
              ).map(([key, label]) => (
                <th key={key} className="px-1.5 py-2 font-medium sm:px-2">
                  <button type="button" onClick={() => onSort(key)} className="cursor-pointer hover:text-[#d1d4dc]">
                    {label}
                    {sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
              <th className="px-1.5 py-2 font-medium sm:px-2"> </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-xs text-[#787b86]">
                  No watchlist pairs yet. Add markets from the screener or market table.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const quote = quotes[watchlistKey(item.exchangeId, item.pairId)];
                const stale = Boolean(quote && now > 0 && now - quote.updatedAt > WATCHLIST_STALE_MS);
                const up = (quote?.changePercent ?? 0) >= 0;
                const selected = item.exchangeId === activeExchangeId && item.pairId === activePairId;
                return (
                  <tr
                    key={watchlistKey(item.exchangeId, item.pairId)}
                    className={`border-b border-[#2a2e39] ${selected ? "bg-[#131722]" : "hover:bg-[#131722]"}`}
                  >
                    <td className="px-1.5 py-2 sm:px-2">
                      <button type="button" onClick={() => onOpen(item)} className="cursor-pointer text-left">
                        <span className="block text-xs font-medium text-[#e8eaed]">{item.pairId}</span>
                        {stale ? <span className="block text-[10px] text-[#f0b90b]">Stale</span> : null}
                      </button>
                    </td>
                    <td className="px-1.5 py-2 text-[10px] tracking-wide text-[#787b86] uppercase sm:px-2">{item.exchangeId}</td>
                    <td className="px-1.5 py-2 font-mono text-[11px] text-[#d1d4dc] sm:px-2 sm:text-xs">
                      {quote ? formatPrice(quote.lastPrice) : "—"}
                    </td>
                    <td className={`px-1.5 py-2 font-mono text-[11px] sm:px-2 sm:text-xs ${up ? "text-[#089981]" : "text-[#f23645]"}`}>
                      {quote ? formatChange(quote.changePercent) : "—"}
                    </td>
                    <td className="px-1.5 py-2 font-mono text-[11px] text-[#d1d4dc] sm:px-2 sm:text-xs">
                      {quote ? formatVolume(quote.quoteVolume) : "—"}
                    </td>
                    <td className="px-1.5 py-2 text-right sm:px-2">
                      <button
                        type="button"
                        aria-label={`Remove ${item.pairId} from watchlist`}
                        onClick={() => onRemove(item)}
                        className="cursor-pointer text-[10px] text-[#787b86] hover:text-[#f23645]"
                      >
                        <span className="sm:hidden">×</span>
                        <span className="hidden sm:inline">Remove</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
