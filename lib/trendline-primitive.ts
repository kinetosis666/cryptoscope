import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import {
  dateRangeMeasurement,
  drawingAnchors,
  drawingFibLevels,
  drawingTimeRange,
  fibExtensionLevels,
  fibLabelX,
  fibRetracementLevels,
  formatFibLevel,
  headShouldersNeckline,
  isMeasureDrawing,
  isMeasureTool,
  isPatternDrawing,
  isPatternTool,
  measureLabelOrigin,
  patternLabelSide,
  patternLabels,
  priceRangeMeasurement,
  timeToLogical,
  visibleFibLabelMask,
  type ChartDrawing,
  type DrawingPoint,
  type DrawingTool,
  type FibLevel,
} from "./chart-drawings";
import { formatChange, formatPrice } from "./market-data";
import type { OhlcvBar } from "./market-data";

type RenderPolyline = {
  points: DrawingPoint[];
  labels: string[];
  neckline: { start: DrawingPoint; end: DrawingPoint } | null;
  selected: boolean;
  preview: boolean;
};

type RenderFib = {
  anchors: DrawingPoint[];
  levels: FibLevel[];
  from: number;
  to: number;
  selected: boolean;
  preview: boolean;
  fullWidth: boolean;
};

function drawChipLabel(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  baseline: CanvasTextBaseline,
): number {
  context.font = "11px ui-sans-serif, system-ui, sans-serif";
  context.textBaseline = baseline;
  const width = context.measureText(text).width;
  const height = 12;
  const top = baseline === "bottom" ? y - height : baseline === "top" ? y : y - height / 2;
  context.fillStyle = "rgba(19, 23, 34, 0.88)";
  context.fillRect(x - 2, top - 1, width + 4, height + 2);
  context.fillStyle = color;
  context.fillText(text, x, y);
  return width;
}

type RenderMeasure = {
  tool: "date-range" | "price-range";
  start: DrawingPoint;
  end: DrawingPoint;
  label: string;
  selected: boolean;
  preview: boolean;
};

export type DrawingPreview = {
  tool: DrawingTool;
  points: DrawingPoint[];
};

class TrendlineRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly source: TrendlinePrimitive) {}

  draw(target: CanvasRenderingTarget2D): void {
    const chart = this.source.chart;
    const series = this.source.series;
    if (!chart || !series) {
      return;
    }

    target.useMediaCoordinateSpace(({ context }) => {
      const pane = chart.paneSize(0);
      for (const fib of this.source.renderFibs()) {
        const startX = this.source.timeToX(fib.from);
        const endX = this.source.timeToX(fib.to);
        if (startX === null || endX === null) {
          continue;
        }
        const left = fib.fullWidth ? 0 : Math.min(startX, endX);
        const right = fib.fullWidth ? pane.width : Math.max(startX, endX);
        const color = fib.selected ? "#f0b90b" : fib.preview ? "#7aa2ff" : "#5b8def";
        const levelYs = fib.levels.map((level) => series.priceToCoordinate(level.price) ?? Number.NaN);
        const showLabel = visibleFibLabelMask(levelYs);
        context.save();
        context.strokeStyle = color;
        context.fillStyle = color;
        context.lineWidth = fib.selected ? 1.5 : 1;
        context.font = "11px ui-sans-serif, system-ui, sans-serif";
        for (let index = 0; index < fib.levels.length; index += 1) {
          const level = fib.levels[index]!;
          const y = levelYs[index];
          if (y === null || !Number.isFinite(y)) {
            continue;
          }
          context.setLineDash(fib.preview ? [5, 4] : []);
          context.beginPath();
          context.moveTo(left, y);
          context.lineTo(right, y);
          context.stroke();
          if (!showLabel[index]) {
            continue;
          }
          const label = `${formatFibLevel(level.level)}  ${formatPrice(level.price)}`;
          context.setLineDash([]);
          const labelWidth = context.measureText(label).width;
          const labelX = fib.fullWidth
            ? 4
            : fibLabelX(left, right, labelWidth, pane.width);
          drawChipLabel(context, label, labelX, y - 2, color, "bottom");
        }
        context.restore();
      }

      for (const measure of this.source.renderMeasures()) {
        const start = this.source.toScreen(measure.start);
        const end = this.source.toScreen(measure.end);
        if (!start || !end) {
          continue;
        }
        const left = Math.min(start.x, end.x);
        const right = Math.max(start.x, end.x);
        const top = Math.min(start.y, end.y);
        const bottom = Math.max(start.y, end.y);
        const color = measure.selected ? "#f0b90b" : measure.preview ? "#7aa2ff" : "#5b8def";
        context.save();
        context.strokeStyle = color;
        context.fillStyle = measure.selected ? "rgba(240, 185, 11, 0.12)" : "rgba(91, 141, 239, 0.12)";
        context.lineWidth = measure.selected ? 1.5 : 1.25;
        context.setLineDash(measure.preview ? [5, 4] : []);
        context.fillRect(left, top, Math.max(right - left, 1), Math.max(bottom - top, 1));
        context.strokeRect(left, top, Math.max(right - left, 1), Math.max(bottom - top, 1));
        context.setLineDash([]);
        context.font = "11px ui-sans-serif, system-ui, sans-serif";
        const labelWidth = context.measureText(measure.label).width;
        const labelOrigin = measureLabelOrigin(left, top, bottom, labelWidth, pane.width, pane.height);
        drawChipLabel(context, measure.label, labelOrigin.x, labelOrigin.y, color, "bottom");
        if (measure.selected || measure.preview) {
          for (const point of [start, end]) {
            context.fillStyle = "#0b0e11";
            context.strokeStyle = measure.selected ? "#f0b90b" : "#7aa2ff";
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(point.x, point.y, 4, 0, Math.PI * 2);
            context.fill();
            context.stroke();
          }
        }
        context.restore();
      }

      for (const line of this.source.renderPolylines()) {
        const screen = line.points.map((point) => this.source.toScreen(point));
        if (screen.some((point) => point === null) || screen.length < 2) {
          continue;
        }
        const points = screen as Array<{ x: number; y: number }>;
        context.save();
        context.strokeStyle = line.selected ? "#f0b90b" : line.preview ? "#7aa2ff" : "#5b8def";
        context.lineWidth = line.selected ? 2.5 : 1.75;
        context.setLineDash(line.preview ? [5, 4] : []);
        context.beginPath();
        context.moveTo(points[0]!.x, points[0]!.y);
        for (let index = 1; index < points.length; index += 1) {
          context.lineTo(points[index]!.x, points[index]!.y);
        }
        context.stroke();
        if (line.neckline) {
          const neckStart = this.source.toScreen(line.neckline.start);
          const neckEnd = this.source.toScreen(line.neckline.end);
          if (neckStart && neckEnd) {
            context.beginPath();
            context.moveTo(neckStart.x, neckStart.y);
            context.lineTo(neckEnd.x, neckEnd.y);
            context.stroke();
          }
        }
        if (line.labels.length > 0) {
          const labelColor = line.selected ? "#f0b90b" : line.preview ? "#7aa2ff" : "#5b8def";
          for (let index = 0; index < points.length; index += 1) {
            const label = line.labels[index];
            if (!label) {
              continue;
            }
            const side = patternLabelSide(points, index);
            const point = points[index]!;
            context.font = "11px ui-sans-serif, system-ui, sans-serif";
            const labelWidth = context.measureText(label).width;
            const labelX = Math.min(
              Math.max(point.x + 6, 4),
              Math.max(4, pane.width - labelWidth - 4),
            );
            const labelY = side === "above" ? point.y - 8 : point.y + 8;
            drawChipLabel(
              context,
              label,
              labelX,
              labelY,
              labelColor,
              side === "above" ? "bottom" : "top",
            );
          }
        }
        if (line.selected || line.preview) {
          for (const point of points) {
            context.fillStyle = "#0b0e11";
            context.strokeStyle = line.selected ? "#f0b90b" : "#7aa2ff";
            context.lineWidth = 1.5;
            context.beginPath();
            context.arc(point.x, point.y, 4, 0, Math.PI * 2);
            context.fill();
            context.stroke();
          }
        }
        context.restore();
      }

      const horizontal = this.source.horizontalPreview;
      if (horizontal !== null) {
        const y = series.priceToCoordinate(horizontal);
        if (y !== null) {
          context.save();
          context.strokeStyle = "#7aa2ff";
          context.lineWidth = 1.5;
          context.setLineDash([5, 4]);
          context.beginPath();
          context.moveTo(0, y);
          context.lineTo(chart.paneSize(0).width, y);
          context.stroke();
          context.restore();
        }
      }
    });
  }
}

class TrendlinePaneView implements IPrimitivePaneView {
  private readonly paneRenderer: TrendlineRenderer;

  constructor(source: TrendlinePrimitive) {
    this.paneRenderer = new TrendlineRenderer(source);
  }

  zOrder() {
    return "top" as const;
  }

  renderer(): IPrimitivePaneRenderer {
    return this.paneRenderer;
  }
}

export class TrendlinePrimitive implements ISeriesPrimitive<Time> {
  chart: IChartApiBase<Time> | null = null;
  series: ISeriesApi<SeriesType, Time> | null = null;
  horizontalPreview: number | null = null;
  private requestUpdate: (() => void) | null = null;
  private drawings: ChartDrawing[] = [];
  private selectedId: string | null = null;
  private preview: DrawingPreview | null = null;
  private bars: OhlcvBar[] = [];
  private tickSize: number | null = null;
  private fibFullWidth = false;
  private readonly paneView = new TrendlinePaneView(this);

  attached(param: SeriesAttachedParameter<Time, SeriesType>): void {
    this.chart = param.chart;
    this.series = param.series;
    this.requestUpdate = param.requestUpdate;
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this.requestUpdate = null;
  }

  updateAllViews(): void {
    // Coordinates are resolved at draw time from the current viewport.
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  setState(
    drawings: ChartDrawing[],
    selectedId: string | null,
    preview: DrawingPreview | null,
    bars: OhlcvBar[],
    tickSize: number | null = null,
    fibFullWidth = false,
  ): void {
    this.drawings = drawings;
    this.selectedId = selectedId;
    this.preview = preview;
    this.bars = bars;
    this.tickSize = tickSize;
    this.fibFullWidth = fibFullWidth;
    this.requestUpdate?.();
  }

  setHorizontalPreview(price: number | null): void {
    this.horizontalPreview = price;
    this.requestUpdate?.();
  }

  toScreen(point: DrawingPoint): { x: number; y: number } | null {
    if (!this.chart || !this.series) {
      return null;
    }
    const logical = timeToLogical(this.bars, point.time);
    if (logical === null) {
      return null;
    }
    const x = this.chart.timeScale().logicalToCoordinate(logical as Logical);
    const y = this.series.priceToCoordinate(point.price);
    if (x === null || y === null) {
      return null;
    }
    return { x, y };
  }

  timeToX(time: number): number | null {
    if (!this.chart) {
      return null;
    }
    const logical = timeToLogical(this.bars, time);
    if (logical === null) {
      return null;
    }
    return this.chart.timeScale().logicalToCoordinate(logical as Logical);
  }

  renderPolylines(): RenderPolyline[] {
    const lines: RenderPolyline[] = this.drawings
      .filter((drawing) => drawing.type !== "horizontal" && !isMeasureDrawing(drawing))
      .map((drawing) => ({
        points: drawingAnchors(drawing),
        labels: isPatternDrawing(drawing) ? [...patternLabels(drawing.type)] : [],
        neckline: drawing.type === "head-shoulders" ? headShouldersNeckline(drawing.points) : null,
        selected: drawing.id === this.selectedId,
        preview: false,
      }));
    if (
      this.preview &&
      this.preview.points.length >= 2 &&
      this.preview.tool !== "horizontal" &&
      !isMeasureTool(this.preview.tool)
    ) {
      const previewTool = this.preview.tool;
      lines.push({
        points: this.preview.points,
        labels: isPatternTool(previewTool) ? [...patternLabels(previewTool)] : [],
        neckline:
          previewTool === "head-shoulders" ? headShouldersNeckline(this.preview.points) : null,
        selected: false,
        preview: true,
      });
    }
    return lines;
  }

  renderMeasures(): RenderMeasure[] {
    const measures: RenderMeasure[] = [];
    for (const drawing of this.drawings) {
      if (!isMeasureDrawing(drawing)) {
        continue;
      }
      measures.push({
        tool: drawing.type,
        start: drawing.start,
        end: drawing.end,
        label: this.measureLabel(drawing.type, drawing.start, drawing.end),
        selected: drawing.id === this.selectedId,
        preview: false,
      });
    }
    const preview = this.preview;
    if (preview && isMeasureTool(preview.tool) && preview.points.length >= 2) {
      const start = preview.points[0]!;
      const end = preview.points[1]!;
      measures.push({
        tool: preview.tool,
        start,
        end,
        label: this.measureLabel(preview.tool, start, end),
        selected: false,
        preview: true,
      });
    }
    return measures;
  }

  private measureLabel(
    tool: "date-range" | "price-range",
    start: DrawingPoint,
    end: DrawingPoint,
  ): string {
    if (tool === "date-range") {
      const measurement = dateRangeMeasurement(start, end, this.bars);
      const barsLabel = measurement.barCount === 1 ? "1 bar" : `${measurement.barCount} bars`;
      return `${measurement.durationLabel} · ${barsLabel}`;
    }
    const measurement = priceRangeMeasurement(start, end, this.tickSize);
    const sign = measurement.delta > 0 ? "+" : measurement.delta < 0 ? "-" : "";
    const deltaLabel = `${sign}${formatPrice(Math.abs(measurement.delta))}`;
    const percentLabel =
      measurement.percent == null ? null : formatChange(measurement.percent);
    const ticksLabel =
      measurement.ticks == null
        ? null
        : `${measurement.ticks > 0 ? "+" : ""}${Number.isInteger(measurement.ticks) ? measurement.ticks : measurement.ticks.toFixed(2)} ticks`;
    return [deltaLabel, percentLabel, ticksLabel].filter((part) => part !== null).join(" · ");
  }

  renderFibs(): RenderFib[] {
    const fibs: RenderFib[] = [];
    for (const drawing of this.drawings) {
      const levels = drawingFibLevels(drawing);
      const range = drawingTimeRange(drawing);
      if (levels.length === 0 || !range) {
        continue;
      }
      fibs.push({
        anchors: drawingAnchors(drawing),
        levels,
        from: range.from,
        to: range.to,
        selected: drawing.id === this.selectedId,
        preview: false,
        fullWidth: this.fibFullWidth,
      });
    }
    const preview = this.preview;
    if (!preview) {
      return fibs;
    }
    if (preview.tool === "fib-retracement" && preview.points.length >= 2) {
      const start = preview.points[0]!;
      const end = preview.points[1]!;
      fibs.push({
        anchors: [start, end],
        levels: fibRetracementLevels(start, end),
        from: Math.min(start.time, end.time),
        to: Math.max(start.time, end.time),
        selected: false,
        preview: true,
        fullWidth: this.fibFullWidth,
      });
    }
    if (preview.tool === "fib-extension" && preview.points.length >= 3) {
      const start = preview.points[0]!;
      const end = preview.points[1]!;
      const projection = preview.points[2]!;
      fibs.push({
        anchors: [start, end, projection],
        levels: fibExtensionLevels(start, end, projection),
        from: Math.min(start.time, end.time, projection.time),
        to: Math.max(start.time, end.time, projection.time),
        selected: false,
        preview: true,
        fullWidth: this.fibFullWidth,
      });
    }
    return fibs;
  }
}
