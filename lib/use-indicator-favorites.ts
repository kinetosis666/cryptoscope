"use client";

import { useSyncExternalStore } from "react";
import type { IndicatorId } from "@/lib/indicator-engine";
import {
  INDICATOR_FAVORITES_STORAGE_KEY,
  parseIndicatorFavorites,
  serializeIndicatorFavorites,
  toggleIndicatorFavorite,
} from "@/lib/indicator-favorites";

const listeners = new Set<() => void>();
const EMPTY_FAVORITES: IndicatorId[] = [];
let memory: IndicatorId[] = EMPTY_FAVORITES;
let hydrated = false;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function readStorage(): IndicatorId[] {
  if (typeof window === "undefined") {
    return [];
  }
  return parseIndicatorFavorites(window.localStorage.getItem(INDICATOR_FAVORITES_STORAGE_KEY));
}

function hydrate() {
  if (hydrated || typeof window === "undefined") {
    return;
  }
  memory = readStorage();
  hydrated = true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): IndicatorId[] {
  hydrate();
  return memory;
}

function getServerSnapshot(): IndicatorId[] {
  return EMPTY_FAVORITES;
}

function writeFavorites(ids: IndicatorId[]) {
  memory = ids;
  hydrated = true;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(INDICATOR_FAVORITES_STORAGE_KEY, serializeIndicatorFavorites(ids));
  }
  emit();
}

export function useIndicatorFavorites() {
  const favorites = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    favorites,
    isFavorite(id: IndicatorId) {
      return favorites.includes(id);
    },
    toggle(id: IndicatorId) {
      writeFavorites(toggleIndicatorFavorite(favorites, id));
    },
  };
}
