export const RIGHT_PANEL_STORAGE_KEY = "cryptoscope.rightPanel.width.v1";
export const RIGHT_PANEL_DEFAULT_WIDTH = 230;
export const RIGHT_PANEL_MIN_WIDTH = 200;
export const RIGHT_PANEL_MAX_WIDTH = 360;
export const RIGHT_PANEL_SPLITTER_WIDTH = 6;
export const RIGHT_PANEL_CHART_MIN_WIDTH = 320;
export const RIGHT_PANEL_SCREENER_WIDTH = 200;
export const RIGHT_PANEL_SCREENER_COLLAPSED_WIDTH = 46;
export const RIGHT_PANEL_KEYBOARD_STEP = 16;

export type RightPanelBounds = {
  min: number;
  max: number;
};

export function rightPanelBounds(viewportWidth: number, screenerCollapsed: boolean): RightPanelBounds {
  const screenerWidth = screenerCollapsed
    ? RIGHT_PANEL_SCREENER_COLLAPSED_WIDTH
    : RIGHT_PANEL_SCREENER_WIDTH;
  const available = Math.floor(
    viewportWidth - screenerWidth - RIGHT_PANEL_SPLITTER_WIDTH - RIGHT_PANEL_CHART_MIN_WIDTH,
  );
  const max = Math.max(0, Math.min(RIGHT_PANEL_MAX_WIDTH, available));
  const min = Math.min(RIGHT_PANEL_MIN_WIDTH, max);
  return { min, max };
}

export function clampRightPanelWidth(
  width: number,
  viewportWidth: number,
  screenerCollapsed: boolean,
): number {
  const { min, max } = rightPanelBounds(viewportWidth, screenerCollapsed);
  if (!Number.isFinite(width)) {
    return Math.min(max, Math.max(min, RIGHT_PANEL_DEFAULT_WIDTH));
  }
  return Math.min(max, Math.max(min, Math.round(width)));
}

export function parseRightPanelWidth(raw: string | null): number {
  if (raw === null || raw.trim() === "") {
    return RIGHT_PANEL_DEFAULT_WIDTH;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return RIGHT_PANEL_DEFAULT_WIDTH;
  }
  return parsed;
}

export function serializeRightPanelWidth(width: number): string {
  return String(Math.round(width));
}
