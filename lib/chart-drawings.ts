import type { OhlcvBar } from "./market-data";

export const DRAWINGS_STORAGE_PREFIX = "cryptoscope.drawings.v1";
export const FIB_FULL_WIDTH_STORAGE_KEY = "cryptoscope.fibLevelsFullWidth.v1";

export type DrawingTool =
  | "cursor"
  | "horizontal"
  | "trend"
  | "fib-retracement"
  | "fib-extension"
  | "date-range"
  | "price-range"
  | "elliott-impulse"
  | "head-shoulders"
  | "select";

export const ELLIOTT_IMPULSE_LABELS = ["1", "2", "3", "4", "5"] as const;
export const HEAD_SHOULDERS_LABELS = ["LS", "LT", "H", "RT", "RS"] as const;

export const FIB_RETRACEMENT_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;
export const FIB_EXTENSION_LEVELS = [0, 0.618, 1, 1.272, 1.618, 2, 2.618] as const;

export type DrawingAnchorCount = 0 | 1 | 2 | 3 | 5;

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

export type FibRetracementDrawing = {
  id: string;
  type: "fib-retracement";
  start: DrawingPoint;
  end: DrawingPoint;
};

export type FibExtensionDrawing = {
  id: string;
  type: "fib-extension";
  start: DrawingPoint;
  end: DrawingPoint;
  projection: DrawingPoint;
};

export type DateRangeDrawing = {
  id: string;
  type: "date-range";
  start: DrawingPoint;
  end: DrawingPoint;
};

export type PriceRangeDrawing = {
  id: string;
  type: "price-range";
  start: DrawingPoint;
  end: DrawingPoint;
};

export type ElliottImpulseDrawing = {
  id: string;
  type: "elliott-impulse";
  points: DrawingPoint[];
};

export type HeadShouldersDrawing = {
  id: string;
  type: "head-shoulders";
  points: DrawingPoint[];
};

export type ChartDrawing =
  | HorizontalDrawing
  | TrendDrawing
  | FibRetracementDrawing
  | FibExtensionDrawing
  | DateRangeDrawing
  | PriceRangeDrawing
  | ElliottImpulseDrawing
  | HeadShouldersDrawing;

export type FibLevel = {
  level: number;
  price: number;
};

export type DrawingDraft = {
  tool: DrawingTool;
  points: DrawingPoint[];
};

export type DrawingHandle =
  | { kind: "horizontal" }
  | { kind: "anchor"; index: number }
  | { kind: "move" };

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

function parsePointList(value: unknown, count: number): DrawingPoint[] | null {
  if (!Array.isArray(value) || value.length !== count) {
    return null;
  }
  const points: DrawingPoint[] = [];
  for (const item of value) {
    const point = parsePoint(item);
    if (!point) {
      return null;
    }
    points.push(point);
  }
  return points;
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
        projection?: unknown;
        points?: unknown;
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
        continue;
      }
      if (row.type === "fib-retracement") {
        const start = parsePoint(row.start);
        const end = parsePoint(row.end);
        if (start && end) {
          drawings.push({ id: row.id, type: "fib-retracement", start, end });
        }
        continue;
      }
      if (row.type === "fib-extension") {
        const start = parsePoint(row.start);
        const end = parsePoint(row.end);
        const projection = parsePoint(row.projection);
        if (start && end && projection) {
          drawings.push({ id: row.id, type: "fib-extension", start, end, projection });
        }
        continue;
      }
      if (row.type === "date-range" || row.type === "price-range") {
        const start = parsePoint(row.start);
        const end = parsePoint(row.end);
        if (start && end) {
          drawings.push({ id: row.id, type: row.type, start, end });
        }
        continue;
      }
      if (row.type === "elliott-impulse" || row.type === "head-shoulders") {
        const points = parsePointList(row.points, 5);
        if (points) {
          drawings.push({ id: row.id, type: row.type, points });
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

export function requiredAnchorCount(tool: DrawingTool): DrawingAnchorCount {
  if (tool === "horizontal") {
    return 1;
  }
  if (
    tool === "trend" ||
    tool === "fib-retracement" ||
    tool === "date-range" ||
    tool === "price-range"
  ) {
    return 2;
  }
  if (tool === "fib-extension") {
    return 3;
  }
  if (tool === "elliott-impulse" || tool === "head-shoulders") {
    return 5;
  }
  return 0;
}

export function fibRetracementPrice(startPrice: number, endPrice: number, level: number): number {
  return endPrice + (startPrice - endPrice) * level;
}

export function fibExtensionPrice(
  startPrice: number,
  endPrice: number,
  projectionPrice: number,
  level: number,
): number {
  return projectionPrice + (endPrice - startPrice) * level;
}

export function fibRetracementLevels(start: DrawingPoint, end: DrawingPoint): FibLevel[] {
  return FIB_RETRACEMENT_LEVELS.map((level) => ({
    level,
    price: fibRetracementPrice(start.price, end.price, level),
  }));
}

export function fibExtensionLevels(
  start: DrawingPoint,
  end: DrawingPoint,
  projection: DrawingPoint,
): FibLevel[] {
  return FIB_EXTENSION_LEVELS.map((level) => ({
    level,
    price: fibExtensionPrice(start.price, end.price, projection.price, level),
  }));
}

export function drawingFibLevels(drawing: ChartDrawing): FibLevel[] {
  if (drawing.type === "fib-retracement") {
    return fibRetracementLevels(drawing.start, drawing.end);
  }
  if (drawing.type === "fib-extension") {
    return fibExtensionLevels(drawing.start, drawing.end, drawing.projection);
  }
  return [];
}

export function drawingTimeRange(drawing: ChartDrawing): { from: number; to: number } | null {
  const anchors = drawingAnchors(drawing);
  if (anchors.length === 0) {
    return null;
  }
  const times = anchors.map((anchor) => anchor.time);
  return { from: Math.min(...times), to: Math.max(...times) };
}

export function formatFibLevel(level: number): string {
  return Number.isInteger(level) ? String(level) : String(level);
}

export function isPlacementTool(tool: DrawingTool): boolean {
  return requiredAnchorCount(tool) > 0;
}

export function isMeasureDrawing(
  drawing: ChartDrawing,
): drawing is DateRangeDrawing | PriceRangeDrawing {
  return drawing.type === "date-range" || drawing.type === "price-range";
}

export function isMeasureTool(tool: DrawingTool): tool is "date-range" | "price-range" {
  return tool === "date-range" || tool === "price-range";
}

export function dateRangeDurationSeconds(start: DrawingPoint, end: DrawingPoint): number {
  return Math.abs(end.time - start.time);
}

export function formatDateRangeDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const restSeconds = total % 60;
  const parts: string[] = [];
  if (days > 0) {
    parts.push(`${days}d`);
  }
  if (hours > 0) {
    parts.push(`${hours}h`);
  }
  if (minutes > 0) {
    parts.push(`${minutes}m`);
  }
  if (restSeconds > 0 && days === 0) {
    parts.push(`${restSeconds}s`);
  }
  return parts.length > 0 ? parts.join(" ") : "0s";
}

export function countLoadedBarsBetween(
  bars: OhlcvBar[],
  startTime: number,
  endTime: number,
): number {
  const from = Math.min(startTime, endTime);
  const to = Math.max(startTime, endTime);
  let count = 0;
  for (const bar of bars) {
    if (bar.time >= from && bar.time <= to) {
      count += 1;
    }
  }
  return count;
}

export function dateRangeMeasurement(
  start: DrawingPoint,
  end: DrawingPoint,
  bars: OhlcvBar[],
): { durationSeconds: number; durationLabel: string; barCount: number } {
  const durationSeconds = dateRangeDurationSeconds(start, end);
  return {
    durationSeconds,
    durationLabel: formatDateRangeDuration(durationSeconds),
    barCount: countLoadedBarsBetween(bars, start.time, end.time),
  };
}

export function priceRangeDelta(startPrice: number, endPrice: number): number {
  return endPrice - startPrice;
}

export function priceRangePercent(startPrice: number, endPrice: number): number | null {
  if (!Number.isFinite(startPrice) || startPrice === 0 || !Number.isFinite(endPrice)) {
    return null;
  }
  return ((endPrice - startPrice) / startPrice) * 100;
}

export function priceRangeTicks(
  delta: number,
  tickSize: number | null | undefined,
): number | null {
  if (tickSize == null || !Number.isFinite(tickSize) || tickSize <= 0 || !Number.isFinite(delta)) {
    return null;
  }
  return delta / tickSize;
}

export function priceRangeMeasurement(
  start: DrawingPoint,
  end: DrawingPoint,
  tickSize: number | null | undefined = null,
): { delta: number; percent: number | null; ticks: number | null } {
  const delta = priceRangeDelta(start.price, end.price);
  return {
    delta,
    percent: priceRangePercent(start.price, end.price),
    ticks: priceRangeTicks(delta, tickSize),
  };
}

export function isPatternDrawing(
  drawing: ChartDrawing,
): drawing is ElliottImpulseDrawing | HeadShouldersDrawing {
  return drawing.type === "elliott-impulse" || drawing.type === "head-shoulders";
}

export function isPatternTool(tool: DrawingTool): tool is "elliott-impulse" | "head-shoulders" {
  return tool === "elliott-impulse" || tool === "head-shoulders";
}

export function patternLabels(type: "elliott-impulse" | "head-shoulders"): readonly string[] {
  return type === "elliott-impulse" ? ELLIOTT_IMPULSE_LABELS : HEAD_SHOULDERS_LABELS;
}

export function headShouldersNeckline(
  points: DrawingPoint[],
): { start: DrawingPoint; end: DrawingPoint } | null {
  const start = points[1];
  const end = points[3];
  if (!start || !end) {
    return null;
  }
  return { start, end };
}

export function drawingAnchors(drawing: ChartDrawing): DrawingPoint[] {
  if (
    drawing.type === "trend" ||
    drawing.type === "fib-retracement" ||
    drawing.type === "date-range" ||
    drawing.type === "price-range"
  ) {
    return [drawing.start, drawing.end];
  }
  if (drawing.type === "fib-extension") {
    return [drawing.start, drawing.end, drawing.projection];
  }
  if (drawing.type === "elliott-impulse" || drawing.type === "head-shoulders") {
    return drawing.points;
  }
  return [];
}

function translatePoint(point: DrawingPoint, deltaTime: number, deltaPrice: number): DrawingPoint {
  return { time: point.time + deltaTime, price: point.price + deltaPrice };
}

export function appendDraftPoint(
  draft: DrawingDraft | null,
  tool: DrawingTool,
  point: DrawingPoint,
): DrawingDraft {
  const points = draft && draft.tool === tool ? [...draft.points, point] : [point];
  return { tool, points };
}

export function isDraftComplete(draft: DrawingDraft | null): boolean {
  if (!draft) {
    return false;
  }
  const required = requiredAnchorCount(draft.tool);
  return required > 0 && draft.points.length >= required;
}

export function drawingFromDraft(draft: DrawingDraft | null, id: string): ChartDrawing | null {
  if (!draft || !isDraftComplete(draft)) {
    return null;
  }
  if (draft.tool === "horizontal") {
    const price = draft.points[0]?.price;
    if (price == null || !Number.isFinite(price)) {
      return null;
    }
    return { id, type: "horizontal", price };
  }
  if (draft.tool === "trend") {
    const start = draft.points[0];
    const end = draft.points[1];
    if (!start || !end) {
      return null;
    }
    return { id, type: "trend", start, end };
  }
  if (draft.tool === "fib-retracement") {
    const start = draft.points[0];
    const end = draft.points[1];
    if (!start || !end) {
      return null;
    }
    return { id, type: "fib-retracement", start, end };
  }
  if (draft.tool === "date-range" || draft.tool === "price-range") {
    const start = draft.points[0];
    const end = draft.points[1];
    if (!start || !end) {
      return null;
    }
    return { id, type: draft.tool, start, end };
  }
  if (draft.tool === "fib-extension") {
    const start = draft.points[0];
    const end = draft.points[1];
    const projection = draft.points[2];
    if (!start || !end || !projection) {
      return null;
    }
    return { id, type: "fib-extension", start, end, projection };
  }
  if (draft.tool === "elliott-impulse" || draft.tool === "head-shoulders") {
    if (draft.points.length < 5 || draft.points.some((point) => !point)) {
      return null;
    }
    return { id, type: draft.tool, points: draft.points.slice(0, 5) };
  }
  return null;
}

export function previewDraftPoints(
  draft: DrawingDraft | null,
  previewPoint: DrawingPoint | null,
): DrawingPoint[] | null {
  if (!draft || draft.points.length === 0 || !previewPoint || !isPlacementTool(draft.tool)) {
    return null;
  }
  if (draft.tool === "horizontal") {
    return null;
  }
  return [...draft.points, previewPoint];
}

export function translateDrawing(
  drawing: ChartDrawing,
  deltaTime: number,
  deltaPrice: number,
): ChartDrawing {
  if (drawing.type === "horizontal") {
    return { ...drawing, price: drawing.price + deltaPrice };
  }
  if (drawing.type === "fib-extension") {
    return {
      ...drawing,
      start: translatePoint(drawing.start, deltaTime, deltaPrice),
      end: translatePoint(drawing.end, deltaTime, deltaPrice),
      projection: translatePoint(drawing.projection, deltaTime, deltaPrice),
    };
  }
  if (drawing.type === "elliott-impulse" || drawing.type === "head-shoulders") {
    return {
      ...drawing,
      points: drawing.points.map((point) => translatePoint(point, deltaTime, deltaPrice)),
    };
  }
  return {
    ...drawing,
    start: translatePoint(drawing.start, deltaTime, deltaPrice),
    end: translatePoint(drawing.end, deltaTime, deltaPrice),
  };
}

export function moveDrawingAnchor(
  drawing: ChartDrawing,
  index: number,
  point: DrawingPoint,
): ChartDrawing {
  if (drawing.type === "horizontal") {
    return { ...drawing, price: point.price };
  }
  if (drawing.type === "fib-extension") {
    if (index === 0) {
      return { ...drawing, start: point };
    }
    if (index === 1) {
      return { ...drawing, end: point };
    }
    if (index === 2) {
      return { ...drawing, projection: point };
    }
    return drawing;
  }
  if (drawing.type === "elliott-impulse" || drawing.type === "head-shoulders") {
    if (index < 0 || index >= drawing.points.length) {
      return drawing;
    }
    return {
      ...drawing,
      points: drawing.points.map((current, currentIndex) => (currentIndex === index ? point : current)),
    };
  }
  if (index === 0) {
    return { ...drawing, start: point };
  }
  if (index === 1) {
    return { ...drawing, end: point };
  }
  return drawing;
}

export function parseFibFullWidth(raw: string | null): boolean {
  return raw === "1";
}

export function serializeFibFullWidth(enabled: boolean): string {
  return enabled ? "1" : "0";
}

export function loadFibFullWidth(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return parseFibFullWidth(window.localStorage.getItem(FIB_FULL_WIDTH_STORAGE_KEY));
}

export function saveFibFullWidth(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  window.localStorage.setItem(FIB_FULL_WIDTH_STORAGE_KEY, serializeFibFullWidth(enabled));
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") {
    return false;
  }
  const node = target as {
    tagName?: string;
    isContentEditable?: boolean;
    closest?: (selector: string) => unknown;
  };
  if (node.tagName === "INPUT" || node.tagName === "TEXTAREA" || node.tagName === "SELECT") {
    return true;
  }
  if (node.isContentEditable) {
    return true;
  }
  return typeof node.closest === "function" && node.closest("[contenteditable='true']") != null;
}

export function patternLabelSide(
  points: ReadonlyArray<ScreenPoint>,
  index: number,
): "above" | "below" {
  const point = points[index];
  if (!point) {
    return "above";
  }
  const neighborYs = [points[index - 1]?.y, points[index + 1]?.y].filter(
    (value): value is number => value != null,
  );
  if (neighborYs.length === 0) {
    return "above";
  }
  const average = neighborYs.reduce((sum, value) => sum + value, 0) / neighborYs.length;
  return point.y <= average ? "above" : "below";
}

export function visibleFibLabelMask(levelYs: readonly number[], minGap = 12): boolean[] {
  const mask = levelYs.map((y) => Number.isFinite(y));
  const indexed = levelYs
    .map((y, index) => ({ y, index }))
    .filter((item) => Number.isFinite(item.y))
    .sort((left, right) => left.y - right.y);
  if (indexed.length <= 2) {
    return mask;
  }
  const keep = new Set<number>([indexed[0]!.index, indexed[indexed.length - 1]!.index]);
  let lastY = indexed[0]!.y;
  const lastExtremeY = indexed[indexed.length - 1]!.y;
  for (let index = 1; index < indexed.length - 1; index += 1) {
    const item = indexed[index]!;
    if (item.y - lastY >= minGap && lastExtremeY - item.y >= minGap) {
      keep.add(item.index);
      lastY = item.y;
    }
  }
  return levelYs.map((y, index) => Number.isFinite(y) && keep.has(index));
}

export function fibLabelX(
  left: number,
  right: number,
  labelWidth: number,
  paneWidth: number,
  padding = 4,
): number {
  const span = Math.max(0, right - left);
  const maxX = Math.max(padding, paneWidth - labelWidth - padding);
  if (span >= labelWidth + padding * 2) {
    return Math.min(Math.max(left + padding, padding), maxX);
  }
  const rightOutside = right + padding;
  if (rightOutside + labelWidth <= paneWidth - padding) {
    return rightOutside;
  }
  const leftOutside = left - padding - labelWidth;
  if (leftOutside >= padding) {
    return leftOutside;
  }
  return Math.min(Math.max(left + padding, padding), maxX);
}

export function measureLabelOrigin(
  left: number,
  top: number,
  bottom: number,
  labelWidth: number,
  paneWidth: number,
  paneHeight: number,
): { x: number; y: number } {
  const padding = 4;
  let x = left + padding;
  if (x + labelWidth > paneWidth - padding) {
    x = Math.max(padding, paneWidth - padding - labelWidth);
  }
  let y = top - padding;
  if (y < 12) {
    y = Math.min(paneHeight - padding, bottom + 14);
  }
  return { x, y };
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
