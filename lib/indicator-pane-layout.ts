export const COMPACT_PANE_HEIGHT_FACTOR = 0.8;
export const RSI_PANE_HEIGHT_STORAGE_KEY = "cryptoscope.paneHeight.rsi.v1";
export const MACD_PANE_HEIGHT_STORAGE_KEY = "cryptoscope.paneHeight.macd.v1";
export const MIN_COMPACT_PANE_STRETCH = 0.3;
export const MAX_COMPACT_PANE_STRETCH = 2.5;
export const MIN_MAIN_PANE_STRETCH = 1;

const COMPACT_PANE_IDS = new Set(["rsi", "macd"]);

export type CompactPaneId = "rsi" | "macd";

export type SavedPaneHeights = {
  rsi: number | null;
  macd: number | null;
};

type PaneHeightStorage = Pick<Storage, "getItem" | "setItem">;

export function paneHeightStorageKey(id: CompactPaneId): string {
  return id === "rsi" ? RSI_PANE_HEIGHT_STORAGE_KEY : MACD_PANE_HEIGHT_STORAGE_KEY;
}

export function clampPaneHeight(value: number): number {
  return Math.min(MAX_COMPACT_PANE_STRETCH, Math.max(MIN_COMPACT_PANE_STRETCH, value));
}

export function parsePaneHeight(raw: string | null): number | null {
  if (raw == null) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return null;
  }
  return clampPaneHeight(value);
}

export function serializePaneHeight(value: number): string {
  return String(clampPaneHeight(value));
}

function clientPaneHeightStorage(): PaneHeightStorage | null {
  if (typeof window === "undefined") {
    return null;
  }
  return window.localStorage;
}

export function readSavedPaneHeights(storage: PaneHeightStorage | null = clientPaneHeightStorage()): SavedPaneHeights {
  if (!storage) {
    return { rsi: null, macd: null };
  }
  try {
    return {
      rsi: parsePaneHeight(storage.getItem(RSI_PANE_HEIGHT_STORAGE_KEY)),
      macd: parsePaneHeight(storage.getItem(MACD_PANE_HEIGHT_STORAGE_KEY)),
    };
  } catch {
    return { rsi: null, macd: null };
  }
}

export function writeSavedPaneHeight(
  id: CompactPaneId,
  value: number,
  storage: PaneHeightStorage | null = clientPaneHeightStorage(),
): void {
  if (!storage || !Number.isFinite(value)) {
    return;
  }
  try {
    storage.setItem(paneHeightStorageKey(id), serializePaneHeight(value));
  } catch {
    // Ignore quota or privacy-mode write failures.
  }
}

export function paneStretchFactors(paneCount: number): { main: number; pane: number } {
  if (paneCount <= 0) {
    return { main: 1, pane: 1 };
  }
  if (paneCount === 1) {
    return { main: 3, pane: 1 };
  }
  if (paneCount === 2) {
    return { main: 3.2, pane: 1 };
  }
  if (paneCount === 3) {
    return { main: 2.6, pane: 1 };
  }
  return { main: 2.2, pane: 1 };
}

export function paneLayoutStretches(
  paneIds: string[],
  saved: SavedPaneHeights = { rsi: null, macd: null },
): { main: number; panes: number[] } {
  const base = paneStretchFactors(paneIds.length);
  const defaultPanes = paneIds.map((id) =>
    COMPACT_PANE_IDS.has(id) ? base.pane * COMPACT_PANE_HEIGHT_FACTOR : base.pane,
  );
  const panes = paneIds.map((id, index) => {
    if (id === "rsi" && saved.rsi != null) {
      return clampPaneHeight(saved.rsi);
    }
    if (id === "macd" && saved.macd != null) {
      return clampPaneHeight(saved.macd);
    }
    return defaultPanes[index] ?? base.pane;
  });
  const defaultPaneTotal = defaultPanes.reduce((sum, stretch) => sum + stretch, 0);
  const paneTotal = panes.reduce((sum, stretch) => sum + stretch, 0);
  const defaultMain = base.main + (paneIds.length * base.pane - defaultPaneTotal);
  return {
    main: Math.max(MIN_MAIN_PANE_STRETCH, defaultMain + defaultPaneTotal - paneTotal),
    panes,
  };
}

export function chartMinHeightClass(paneCount: number): string {
  if (paneCount <= 0) {
    return "min-h-[560px]";
  }
  if (paneCount === 1) {
    return "min-h-[680px]";
  }
  if (paneCount === 2) {
    return "min-h-[760px]";
  }
  if (paneCount === 3) {
    return "min-h-[880px]";
  }
  return "min-h-[980px]";
}
