"use client";

import { useEffect, useRef, useState } from "react";
import { Search, Star, X } from "lucide-react";
import {
  INDICATOR_CATALOG_CATEGORIES,
  INDICATOR_CATALOG_CATEGORY_LABELS,
  activeIndicatorSpecs,
  catalogCategoryCount,
  filterIndicatorCatalog,
  indicatorParamSummary,
  indicatorPlacementLabel,
  type IndicatorCatalogCategory,
} from "@/lib/indicator-catalog";
import type { IndicatorId } from "@/lib/indicator-engine";
import type { EnabledIndicators } from "@/lib/indicators";
import { useIndicatorFavorites } from "@/lib/use-indicator-favorites";

type IndicatorCatalogProps = {
  open: boolean;
  enabledIndicators: EnabledIndicators;
  onToggle: (id: IndicatorId) => void;
  onClose: () => void;
};

export function IndicatorCatalog({
  open,
  enabledIndicators,
  onToggle,
  onClose,
}: IndicatorCatalogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<IndicatorCatalogCategory>("all");
  const favorites = useIndicatorFavorites();
  const visible = filterIndicatorCatalog(query, category, favorites.favorites);
  const active = activeIndicatorSpecs(enabledIndicators);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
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
      const trigger = panelRef.current?.parentElement?.querySelector("[data-indicator-catalog-trigger]");
      if (trigger?.contains(target)) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Indicator catalog"
      className="absolute top-8 left-0 z-30 flex w-[320px] max-w-[calc(100vw-1.5rem)] flex-col rounded-sm border border-[#2a2e39] bg-[#131722] shadow-lg"
    >
      <div className="flex items-center justify-between border-b border-[#2a2e39] px-3 py-2">
        <div>
          <p className="text-xs font-medium text-[#e8eaed]">Indicators</p>
          <p className="text-[10px] text-[#787b86]">{active.length} active</p>
        </div>
        <button
          type="button"
          aria-label="Close indicator catalog"
          onClick={onClose}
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
            placeholder="Search indicators"
            aria-label="Search indicators"
            className="h-7 w-full rounded-sm border border-[#2a2e39] bg-[#0b0e11] pr-2 pl-7 text-xs text-[#d1d4dc] outline-none placeholder:text-[#787b86] focus:border-[#434651]"
          />
        </label>
        <div className="mt-2 flex flex-wrap gap-1">
          {INDICATOR_CATALOG_CATEGORIES.map((item) => {
            const selected = category === item;
            return (
              <button
                key={item}
                type="button"
                aria-pressed={selected}
                onClick={() => setCategory(item)}
                className={`h-6 cursor-pointer rounded-sm px-1.5 text-[10px] font-medium ${
                  selected
                    ? "bg-[#1e222d] text-[#e8eaed]"
                    : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
                }`}
              >
                {INDICATOR_CATALOG_CATEGORY_LABELS[item]}
                <span className="ml-1 text-[#787b86]">{catalogCategoryCount(item, favorites.favorites)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {active.length > 0 ? (
        <div className="flex flex-wrap gap-1 border-b border-[#2a2e39] px-3 py-2">
          {active.map((indicator) => (
            <button
              key={indicator.id}
              type="button"
              onClick={() => onToggle(indicator.id)}
              className="h-6 cursor-pointer rounded-sm border border-[#2a2e39] px-1.5 text-[10px] text-[#d1d4dc] hover:bg-[#1e222d]"
            >
              {indicator.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="max-h-64 overflow-y-auto py-1">
        {visible.length === 0 ? (
          <p className="px-3 py-4 text-center text-[11px] text-[#787b86]">No indicators match this filter.</p>
        ) : (
          visible.map((indicator) => {
            const enabled = enabledIndicators[indicator.id];
            const favorite = favorites.isFavorite(indicator.id);
            return (
              <div
                key={indicator.id}
                className="flex items-start gap-2 px-3 py-2 hover:bg-[#161a22]"
              >
                <button
                  type="button"
                  aria-label={favorite ? `Remove ${indicator.label} from favorites` : `Add ${indicator.label} to favorites`}
                  aria-pressed={favorite}
                  onClick={() => favorites.toggle(indicator.id)}
                  className="mt-0.5 grid h-5 w-5 shrink-0 cursor-pointer place-items-center text-[#787b86] hover:text-[#f0b90b]"
                >
                  <Star className={`h-3.5 w-3.5 ${favorite ? "fill-[#f0b90b] text-[#f0b90b]" : ""}`} />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: indicator.outputs[0]?.color ?? "#787b86" }}
                    />
                    <p className="truncate text-xs text-[#d1d4dc]">{indicator.label}</p>
                    <span className="ml-auto shrink-0 text-[10px] text-[#787b86]">
                      {indicatorPlacementLabel(indicator.placement)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] leading-4 text-[#787b86]">{indicator.description}</p>
                  <p className="text-[10px] text-[#5d606b]">{indicatorParamSummary(indicator)}</p>
                </div>
                <label className="mt-0.5 flex shrink-0 cursor-pointer items-center">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => onToggle(indicator.id)}
                    aria-label={`${enabled ? "Disable" : "Enable"} ${indicator.label}`}
                    className="accent-[#089981]"
                  />
                </label>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
