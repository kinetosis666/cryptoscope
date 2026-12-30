"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Newspaper, Search, X } from "lucide-react";
import { resolveLocalTimeZone } from "@/lib/chart-time";
import {
  NEWS_SOURCES,
  filterNewsItems,
  isAllowedHttpsUrl,
  newsSourceById,
  type NewsItem,
  type NewsSourceId,
} from "@/lib/news";
import { useNews } from "@/lib/use-news";

function formatNewsTime(publishedAt: number | null): string {
  if (!publishedAt) {
    return "Time unavailable";
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: resolveLocalTimeZone(),
  }).format(publishedAt);
}

function safeArticleUrl(item: NewsItem): string | null {
  const source = newsSourceById(item.sourceId);
  if (!source) {
    return null;
  }
  return isAllowedHttpsUrl(item.url, source.articleHosts) ? item.url : null;
}

export function CryptoNews() {
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sourceId, setSourceId] = useState<NewsSourceId | "all">("all");
  const [category, setCategory] = useState("all");
  const news = useNews(open);
  const visible = useMemo(
    () => filterNewsItems(news.items, { query, sourceId, category }),
    [news.items, query, sourceId, category],
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }
      if (panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        aria-label="Crypto News"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-xs text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
      >
        <Newspaper className="h-4 w-4" />
        <span className="hidden sm:inline">Crypto News</span>
        <span className="sm:hidden">News</span>
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Crypto News"
          className="absolute top-9 right-0 z-30 flex max-h-[min(70vh,32rem)] w-[min(24rem,calc(100vw-1.5rem))] flex-col rounded-sm border border-[#2a2e39] bg-[#131722] shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-[#2a2e39] px-3 py-2">
            <div>
              <p className="text-xs font-medium text-[#e8eaed]">Crypto News</p>
              <p className="text-[10px] text-[#787b86]">Official SEC and Federal Reserve announcements</p>
            </div>
            <button
              type="button"
              aria-label="Close crypto news"
              onClick={() => setOpen(false)}
              className="grid h-6 w-6 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="border-b border-[#2a2e39] px-3 py-2">
            <label className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-[#787b86]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search headlines or sources"
                aria-label="Search official announcements"
                className="h-7 w-full rounded-sm border border-[#2a2e39] bg-[#0b0e11] pr-2 pl-7 text-xs text-[#d1d4dc] outline-none placeholder:text-[#787b86] focus:border-[#434651]"
              />
            </label>
            <div className="mt-2 flex flex-wrap gap-1">
              <FilterChip selected={sourceId === "all"} onClick={() => setSourceId("all")} label="All sources" />
              {NEWS_SOURCES.map((source) => (
                <FilterChip
                  key={source.id}
                  selected={sourceId === source.id}
                  onClick={() => setSourceId(source.id)}
                  label={source.name}
                />
              ))}
            </div>
            {news.categories.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1">
                <FilterChip selected={category === "all"} onClick={() => setCategory("all")} label="All topics" />
                {news.categories.map((item) => (
                  <FilterChip
                    key={item}
                    selected={category === item}
                    onClick={() => setCategory(item)}
                    label={item}
                  />
                ))}
              </div>
            ) : null}
          </div>

          {news.error ? (
            <p className="border-b border-[#2a2e39] px-3 py-2 text-[11px] leading-4 text-[#f0b90b]">{news.error}</p>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto">
            {news.loading ? (
              <p className="px-3 py-4 text-xs text-[#787b86]">Loading headlines…</p>
            ) : visible.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[#787b86]">
                {news.items.length === 0 ? "No headlines are available." : "No headlines match that filter."}
              </p>
            ) : (
              <ul>
                {visible.map((item) => {
                  const href = safeArticleUrl(item);
                  return (
                    <li key={item.id} className="border-b border-[#2a2e39] px-3 py-2 last:border-b-0">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          referrerPolicy="no-referrer"
                          className="text-xs leading-5 text-[#d1d4dc] hover:text-[#e8eaed]"
                        >
                          {item.title}
                        </a>
                      ) : (
                        <p className="text-xs leading-5 text-[#d1d4dc]">{item.title}</p>
                      )}
                      <p className="mt-1 flex flex-wrap gap-x-2 text-[10px] text-[#787b86]">
                        <span>{item.sourceName}</span>
                        <span>{formatNewsTime(item.publishedAt)}</span>
                        {item.category ? <span>{item.category}</span> : null}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <p className="border-t border-[#2a2e39] px-3 py-2 text-[10px] leading-4 text-[#787b86]">
            Sources: SEC and Federal Reserve Board. This list shows official announcements and original links, not full
            crypto news coverage.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function FilterChip({
  selected,
  onClick,
  label,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`h-6 cursor-pointer rounded-sm px-1.5 text-[10px] font-medium ${
        selected ? "bg-[#1e222d] text-[#e8eaed]" : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
      }`}
    >
      {label}
    </button>
  );
}
