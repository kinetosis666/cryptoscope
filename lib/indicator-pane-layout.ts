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
