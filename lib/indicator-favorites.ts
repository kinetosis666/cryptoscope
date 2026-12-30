import { isIndicatorId } from "./indicator-catalog";
import type { IndicatorId } from "./indicator-engine";

export const INDICATOR_FAVORITES_STORAGE_KEY = "cryptoscope.indicatorFavorites.v1";

export function parseIndicatorFavorites(raw: string | null): IndicatorId[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const unique = new Set<IndicatorId>();
    for (const item of parsed) {
      if (typeof item === "string" && isIndicatorId(item)) {
        unique.add(item);
      }
    }
    return [...unique];
  } catch {
    return [];
  }
}

export function serializeIndicatorFavorites(ids: readonly IndicatorId[]): string {
  return JSON.stringify(ids);
}

export function toggleIndicatorFavorite(
  favorites: readonly IndicatorId[],
  id: IndicatorId,
): IndicatorId[] {
  return favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id];
}
