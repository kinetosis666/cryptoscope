import {
  INDICATOR_IDS,
  INDICATOR_REGISTRY,
  type IndicatorCategory,
  type IndicatorId,
  type IndicatorSpec,
} from "./indicator-engine";
import type { EnabledIndicators } from "./indicators";

export const INDICATOR_CATALOG_CATEGORIES = [
  "all",
  "favorites",
  "trend",
  "momentum",
  "volatility",
  "volume",
] as const;

export type IndicatorCatalogCategory = (typeof INDICATOR_CATALOG_CATEGORIES)[number];

export const INDICATOR_CATALOG_CATEGORY_LABELS: Record<IndicatorCatalogCategory, string> = {
  all: "All",
  favorites: "Favorites",
  trend: "Trend",
  momentum: "Momentum",
  volatility: "Volatility",
  volume: "Volume",
};

export function isIndicatorId(value: string): value is IndicatorId {
  return (INDICATOR_IDS as readonly string[]).includes(value);
}

export function indicatorPlacementLabel(placement: IndicatorSpec["placement"]): string {
  return placement === "overlay" ? "Main chart" : "Separate panel";
}

export function indicatorParamSummary(spec: IndicatorSpec): string {
  return spec.params.map((param) => `${param.label} ${param.defaultValue}`).join(" · ");
}

export function activeIndicatorSpecs(enabled: EnabledIndicators): IndicatorSpec[] {
  return INDICATOR_REGISTRY.filter((indicator) => enabled[indicator.id]);
}

export function toggleIndicatorEnabled(
  enabled: EnabledIndicators,
  id: IndicatorId,
): EnabledIndicators {
  return {
    ...enabled,
    [id]: !enabled[id],
  };
}

export function filterIndicatorCatalog(
  query: string,
  category: IndicatorCatalogCategory,
  favorites: readonly IndicatorId[],
): IndicatorSpec[] {
  const normalized = query.trim().toLowerCase();
  const favoriteSet = new Set(favorites);
  return INDICATOR_REGISTRY.filter((indicator) => {
    if (category === "favorites" && !favoriteSet.has(indicator.id)) {
      return false;
    }
    if (category !== "all" && category !== "favorites" && indicator.category !== category) {
      return false;
    }
    if (!normalized) {
      return true;
    }
    return (
      indicator.label.toLowerCase().includes(normalized) ||
      indicator.description.toLowerCase().includes(normalized) ||
      indicator.id.toLowerCase().includes(normalized) ||
      indicator.category.toLowerCase().includes(normalized)
    );
  });
}

export function catalogCategoryCount(
  category: IndicatorCatalogCategory,
  favorites: readonly IndicatorId[],
): number {
  return filterIndicatorCatalog("", category, favorites).length;
}

export type { IndicatorCategory };
