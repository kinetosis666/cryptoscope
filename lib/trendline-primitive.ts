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
import { timeToLogical, type DrawingPoint, type TrendDrawing } from "./chart-drawings";
import type { OhlcvBar } from "./market-data";

type TrendPreview = {
  start: DrawingPoint;
  end: DrawingPoint;
};

type RenderLine = {
  start: DrawingPoint;
  end: DrawingPoint;
  selected: boolean;
  preview: boolean;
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
      for (const line of this.source.renderLines()) {
        const start = this.source.toScreen(line.start);
        const end = this.source.toScreen(line.end);
        if (!start || !end) {
          continue;
        }
        context.save();
        context.strokeStyle = line.selected ? "#f0b90b" : line.preview ? "#7aa2ff" : "#5b8def";
        context.lineWidth = line.selected ? 2.5 : 1.75;
        context.setLineDash(line.preview ? [5, 4] : []);
        context.beginPath();
        context.moveTo(start.x, start.y);
        context.lineTo(end.x, end.y);
        context.stroke();
        if (line.selected || line.preview) {
          for (const point of [start, end]) {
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
  private drawings: TrendDrawing[] = [];
  private selectedId: string | null = null;
  private preview: TrendPreview | null = null;
  private bars: OhlcvBar[] = [];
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

  setState(drawings: TrendDrawing[], selectedId: string | null, preview: TrendPreview | null, bars: OhlcvBar[]): void {
    this.drawings = drawings;
    this.selectedId = selectedId;
    this.preview = preview;
    this.bars = bars;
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

  renderLines(): RenderLine[] {
    const lines: RenderLine[] = this.drawings.map((drawing) => ({
      start: drawing.start,
      end: drawing.end,
      selected: drawing.id === this.selectedId,
      preview: false,
    }));
    if (this.preview) {
      lines.push({
        start: this.preview.start,
        end: this.preview.end,
        selected: false,
        preview: true,
      });
    }
    return lines;
  }
}
