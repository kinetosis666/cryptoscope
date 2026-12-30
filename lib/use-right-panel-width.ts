"use client";

import { useSyncExternalStore } from "react";
import {
  clampRightPanelWidth,
  parseRightPanelWidth,
  RIGHT_PANEL_DEFAULT_WIDTH,
  RIGHT_PANEL_MAX_WIDTH,
  RIGHT_PANEL_MIN_WIDTH,
  RIGHT_PANEL_STORAGE_KEY,
  rightPanelBounds,
  serializeRightPanelWidth,
} from "@/lib/right-panel";

const listeners = new Set<() => void>();
let preferredWidth = RIGHT_PANEL_DEFAULT_WIDTH;
let hydrated = false;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function clampPreferred(width: number): number {
  if (!Number.isFinite(width)) {
    return RIGHT_PANEL_DEFAULT_WIDTH;
  }
  return Math.min(RIGHT_PANEL_MAX_WIDTH, Math.max(RIGHT_PANEL_MIN_WIDTH, Math.round(width)));
}

function hydrate() {
  if (hydrated || typeof window === "undefined") {
    return;
  }
  preferredWidth = clampPreferred(
    parseRightPanelWidth(window.localStorage.getItem(RIGHT_PANEL_STORAGE_KEY)),
  );
  hydrated = true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== "undefined" && listeners.size === 1) {
    window.addEventListener("resize", emit);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined" && listeners.size === 0) {
      window.removeEventListener("resize", emit);
    }
  };
}

function getWidthSnapshot(): number {
  hydrate();
  return preferredWidth;
}

function getWidthServerSnapshot(): number {
  return RIGHT_PANEL_DEFAULT_WIDTH;
}

function getViewportSnapshot(): number {
  return window.innerWidth;
}

function getViewportServerSnapshot(): number {
  return 1440;
}

function persist(next: number) {
  preferredWidth = clampPreferred(next);
  hydrated = true;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(RIGHT_PANEL_STORAGE_KEY, serializeRightPanelWidth(preferredWidth));
  }
  emit();
}

export function useRightPanelWidth(collapsed: boolean) {
  const preferred = useSyncExternalStore(subscribe, getWidthSnapshot, getWidthServerSnapshot);
  const viewport = useSyncExternalStore(subscribe, getViewportSnapshot, getViewportServerSnapshot);
  const bounds = rightPanelBounds(viewport, collapsed);
  const width = clampRightPanelWidth(preferred, viewport, collapsed);

  return {
    width,
    min: bounds.min,
    max: bounds.max,
    setWidth(next: number) {
      persist(clampRightPanelWidth(next, viewport, collapsed));
    },
  };
}
