import type { OhlcvBar } from "./market-data";

export const DRAWINGS_STORAGE_PREFIX = "cryptoscope.drawings.v1";

export type DrawingTool = "cursor" | "horizontal" | "trend" | "select";

export type DrawingPoint = {
  time: number;
  price: number;
};

export type HorizontalDrawing = {
  id: string;
  type: "horizontal";
  price: number;
};

export type TrendDrawing = {
  id: string;
  type: "trend";
  start: DrawingPoint;
  end: DrawingPoint;
};

export type ChartDrawing = HorizontalDrawing | TrendDrawing;

export type ScreenPoint = {
  x: number;
  y: number;
};

export function drawingsStorageKey(exchangeId: string, pairId: string, timeframe: string): string {
  return `${DRAWINGS_STORAGE_PREFIX}:${exchangeId}:${pairId}:${timeframe}`;
}

export function chartBarsTimeKey(bars: OhlcvBar[]): string {
  return `${bars.length}:${bars[0]?.time ?? ""}:${bars[bars.length - 1]?.time ?? ""}`;
}

function hasDrawingIdentity(exchangeId: string, pairId: string, timeframe: string): boolean {
  return exchangeId.length > 0 && pairId.length > 0 && timeframe.length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parsePoint(value: unknown): DrawingPoint | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const point = value as { time?: unknown; price?: unknown };
  if (!isFiniteNumber(point.time) || !isFiniteNumber(point.price)) {
    return null;
  }
  return { time: point.time, price: point.price };
}

export function parseDrawings(raw: string | null): ChartDrawing[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const drawings: ChartDrawing[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const row = item as {
        id?: unknown;
        type?: unknown;
        price?: unknown;
        start?: unknown;
        end?: unknown;
      };
      if (typeof row.id !== "string" || row.id.length === 0) {
        continue;
      }
      if (row.type === "horizontal" && isFiniteNumber(row.price)) {
        drawings.push({ id: row.id, type: "horizontal", price: row.price });
        continue;
      }
      if (row.type === "trend") {
        const start = parsePoint(row.start);
        const end = parsePoint(row.end);
        if (start && end) {
          drawings.push({ id: row.id, type: "trend", start, end });
        }
      }
    }
    return drawings;
  } catch {
    return [];
  }
}

export function serializeDrawings(drawings: ChartDrawing[]): string {
  return JSON.stringify(drawings);
}

export function loadDrawings(exchangeId: string, pairId: string, timeframe: string): ChartDrawing[] {
  if (typeof window === "undefined" || !hasDrawingIdentity(exchangeId, pairId, timeframe)) {
    return [];
  }
  return parseDrawings(window.localStorage.getItem(drawingsStorageKey(exchangeId, pairId, timeframe)));
}

export function saveDrawings(
  exchangeId: string,
  pairId: string,
  timeframe: string,
  drawings: ChartDrawing[],
): void {
  if (typeof window === "undefined" || !hasDrawingIdentity(exchangeId, pairId, timeframe)) {
    return;
  }
  const key = drawingsStorageKey(exchangeId, pairId, timeframe);
  if (drawings.length === 0) {
    window.localStorage.removeItem(key);
    return;
  }
  window.localStorage.setItem(key, serializeDrawings(drawings));
}

export function createDrawingId(): string {
  return `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function removeDrawingById(drawings: ChartDrawing[], id: string | null | undefined): ChartDrawing[] {
  if (!id) {
    return drawings;
  }
  return drawings.filter((drawing) => drawing.id !== id);
}

export function isChartOverlayTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-chart-overlay]") !== null;
}

export function interpolateTime(bars: OhlcvBar[], logical: number): number | null {
  if (bars.length === 0 || !Number.isFinite(logical)) {
    return null;
  }
  if (bars.length === 1) {
    return bars[0]?.time ?? null;
  }
  const lastIndex = bars.length - 1;
  const first = bars[0];
  const second = bars[1];
  const last = bars[lastIndex];
  const previous = bars[lastIndex - 1];
  if (!first || !second || !last || !previous) {
    return null;
  }
  if (logical <= 0) {
    return first.time + logical * (second.time - first.time);
  }
  if (logical >= lastIndex) {
    return last.time + (logical - lastIndex) * (last.time - previous.time);
  }
  const leftIndex = Math.floor(logical);
  const rightIndex = Math.ceil(logical);
  const left = bars[leftIndex];
  const right = bars[rightIndex];
  if (!left || !right) {
    return null;
  }
  if (leftIndex === rightIndex) {
    return left.time;
  }
  return left.time + (logical - leftIndex) * (right.time - left.time);
}

export function timeToLogical(bars: OhlcvBar[], time: number): number | null {
  if (bars.length === 0 || !Number.isFinite(time)) {
    return null;
  }
  if (bars.length === 1) {
    return 0;
  }
  const first = bars[0];
  const second = bars[1];
  const lastIndex = bars.length - 1;
  const last = bars[lastIndex];
  const previous = bars[lastIndex - 1];
  if (!first || !second || !last || !previous) {
    return null;
  }
  if (time <= first.time) {
    const span = second.time - first.time || 1;
    return (time - first.time) / span;
  }
  if (time >= last.time) {
    const span = last.time - previous.time || 1;
    return lastIndex + (time - last.time) / span;
  }
  let low = 0;
  let high = lastIndex;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const bar = bars[mid];
    if (!bar) {
      return null;
    }
    if (bar.time === time) {
      return mid;
    }
    if (bar.time < time) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const left = bars[high];
  const right = bars[low];
  if (!left || !right) {
    return null;
  }
  const span = right.time - left.time || 1;
  return high + (time - left.time) / span;
}

export function distanceToSegment(point: ScreenPoint, start: ScreenPoint, end: ScreenPoint): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq));
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}
