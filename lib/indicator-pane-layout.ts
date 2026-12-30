export const COMPACT_PANE_HEIGHT_FACTOR = 0.8;

const COMPACT_PANE_IDS = new Set(["rsi", "macd"]);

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

export function paneLayoutStretches(paneIds: string[]): { main: number; panes: number[] } {
  const base = paneStretchFactors(paneIds.length);
  const panes = paneIds.map((id) =>
    COMPACT_PANE_IDS.has(id) ? base.pane * COMPACT_PANE_HEIGHT_FACTOR : base.pane,
  );
  const freed = panes.reduce((sum, stretch) => sum + (base.pane - stretch), 0);
  return {
    main: base.main + freed,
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
