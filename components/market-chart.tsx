"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { IChartApi, IPriceLine, ISeriesApi, Logical, MouseEventParams, UTCTimestamp } from "lightweight-charts";
import { ChartDrawingToolbar } from "@/components/chart-drawing-toolbar";
import { enableMainChartAutoScale } from "@/lib/chart-autoscale";
import {
  appendDraftPoint,
  chartBarsTimeKey,
  createDrawingId,
  distanceToSegment,
  drawingAnchors,
  drawingFibLevels,
  drawingFromDraft,
  drawingTimeRange,
  headShouldersNeckline,
  isMeasureDrawing,
  interpolateTime,
  isChartOverlayTarget,
  isEditableKeyboardTarget,
  isPlacementTool,
  loadDrawings,
  loadFibFullWidth,
  saveFibFullWidth,
  moveDrawingAnchor,
  previewDraftPoints,
  removeDrawingById,
  saveDrawings,
  timeToLogical,
  translateDrawing,
  type ChartDrawing,
  type DrawingDraft,
  type DrawingHandle,
  type DrawingPoint,
  type DrawingTool,
} from "@/lib/chart-drawings";
import { TrendlinePrimitive } from "@/lib/trendline-primitive";
import { paneIndicatorSpecs } from "@/lib/indicator-engine";
import {
  paneLayoutStretches,
  readSavedPaneHeights,
  writeSavedPaneHeight,
} from "@/lib/indicator-pane-layout";
import {
  nextIndicatorSeries,
  type IndicatorOutputSeries,
  type IndicatorSeriesState,
} from "@/lib/indicator-series";
import {
  type EnabledIndicators,
  type HistogramPoint,
  type IndicatorPoint,
} from "@/lib/indicators";
import {
  canLoadOlderHistory,
  CHART_RIGHT_OFFSET,
  chartViewportAction,
  initialVisibleLogicalRange,
  olderHistoryRequestKey,
  prependShift,
  shiftVisibleLogicalRange,
  shouldRequestOlderHistory,
} from "@/lib/market/history";
import { formatChartCrosshairTime, formatChartTickMark } from "@/lib/chart-time";
import {
  formatPrice,
  formatVolume,
  type ChartType,
  type OhlcvBar,
} from "@/lib/market-data";

type ChartsModule = typeof import("lightweight-charts");

type MarketChartProps = {
  bars: OhlcvBar[];
  chartType: ChartType;
  showGrid: boolean;
  historyKey: string;
  enabledIndicators: EnabledIndicators;
  exchangeId: string;
  pairId: string;
  timeframe: string;
  loading?: boolean;
  historyRevision?: number;
  visibleTimeRange?: { from: number; to: number } | null;
  historyLoading?: boolean;
  historyExhausted?: boolean;
  historyError?: string | null;
  onNeedOlderHistory?: () => void;
};

type DragState =
  | { kind: "horizontal"; id: string }
  | { kind: "anchor"; id: string; index: number }
  | { kind: "move"; id: string; origin: DrawingPoint; drawing: ChartDrawing };

const UP = "#089981";
const DOWN = "#f23645";
function volumePoint(bar: OhlcvBar) {
  return {
    time: bar.time as UTCTimestamp,
    value: bar.volume,
    color: bar.close >= bar.open ? "rgba(8, 153, 129, 0.45)" : "rgba(242, 54, 69, 0.45)",
  };
}

function candlePoint(bar: OhlcvBar) {
  return {
    time: bar.time as UTCTimestamp,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
  };
}

function linePoint(bar: OhlcvBar) {
  return {
    time: bar.time as UTCTimestamp,
    value: bar.close,
  };
}

function indicatorLinePoint(point: IndicatorPoint) {
  return {
    time: point.time as UTCTimestamp,
    value: point.value,
  };
}

function histogramPoint(point: HistogramPoint) {
  return {
    time: point.time as UTCTimestamp,
    value: point.value,
    color: point.color,
  };
}

function formatMaybe(value: number | null): string {
  return value === null ? "—" : formatPrice(value);
}

const HIT_LINE_PX = 7;
const HIT_HANDLE_PX = 9;

function pointToDrawing(
  chart: IChartApi,
  series: ISeriesApi<"Candlestick"> | ISeriesApi<"Line">,
  bars: OhlcvBar[],
  x: number,
  y: number,
): DrawingPoint | null {
  const logical = chart.timeScale().coordinateToLogical(x);
  const price = series.coordinateToPrice(y);
  if (logical === null || price === null) {
    return null;
  }
  const time = interpolateTime(bars, logical);
  if (time === null) {
    return null;
  }
  return { time, price };
}

function drawingToScreen(
  chart: IChartApi,
  series: ISeriesApi<"Candlestick"> | ISeriesApi<"Line">,
  bars: OhlcvBar[],
  point: DrawingPoint,
): { x: number; y: number } | null {
  const logical = timeToLogical(bars, point.time);
  if (logical === null) {
    return null;
  }
  const x = chart.timeScale().logicalToCoordinate(logical as Logical);
  const y = series.priceToCoordinate(point.price);
  if (x === null || y === null) {
    return null;
  }
  return { x, y };
}

export function MarketChart({
  bars,
  chartType,
  showGrid,
  historyKey,
  enabledIndicators,
  exchangeId,
  pairId,
  timeframe,
  loading = false,
  historyRevision = 0,
  visibleTimeRange = null,
  historyLoading = false,
  historyExhausted = false,
  historyError = null,
  onNeedOlderHistory,
}: MarketChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const readyRef = useRef<Promise<IChartApi> | null>(null);
  const libRef = useRef<ChartsModule | null>(null);
  const priceSeriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Line"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const indicatorSeriesRef = useRef<Map<string, ISeriesApi<"Line">>>(new Map());
  const paneSeriesRef = useRef<Map<string, ISeriesApi<"Line"> | ISeriesApi<"Histogram">>>(new Map());
  const paneIdsRef = useRef<string[]>([]);
  const barsRef = useRef(bars);
  const appliedHistoryKeyRef = useRef<string | null>(null);
  const appliedChartTypeRef = useRef<ChartType | null>(null);
  const appliedIndicatorHistoryKeyRef = useRef<string | null>(null);
  const appliedPaneLayoutRef = useRef<string | null>(null);
  const appliedHistoryRevisionRef = useRef(0);
  const appliedFirstTimeRef = useRef<number | null>(null);
  const appliedIndicatorRevisionRef = useRef(0);
  const appliedPaneRevisionRef = useRef(0);
  const appliedVisibleRangeKeyRef = useRef<string | null>(null);
  const onNeedOlderHistoryRef = useRef(onNeedOlderHistory);
  const historyLoadingRef = useRef(historyLoading);
  const historyExhaustedRef = useRef(historyExhausted);
  const historyErrorRef = useRef(historyError);
  const historyKeyRef = useRef(historyKey);
  const timeframeRef = useRef(timeframe);
  const requestedHistoryKeyRef = useRef<string | null>(null);
  const retryAfterErrorRef = useRef(false);
  const leftEdgeActiveRef = useRef(false);
  const [trackedBars, setTrackedBars] = useState(bars);
  const [hover, setHover] = useState<OhlcvBar | null>(null);
  const drawingKey = `${exchangeId}:${pairId}:${timeframe}`;
  const [trackedDrawingKey, setTrackedDrawingKey] = useState(drawingKey);
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [tool, setTool] = useState<DrawingTool>("cursor");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const [previewPoint, setPreviewPoint] = useState<DrawingPoint | null>(null);
  const [fibFullWidth, setFibFullWidth] = useState(false);
  const [seriesEpoch, setSeriesEpoch] = useState(0);
  const [priceScaleWidth, setPriceScaleWidth] = useState(0);
  const drawingsRef = useRef(drawings);
  const toolRef = useRef(tool);
  const selectedIdRef = useRef(selectedId);
  const draftPointsRef = useRef(draftPoints);
  const fibFullWidthRef = useRef(fibFullWidth);
  const dragRef = useRef<DragState | null>(null);
  const priceLinesRef = useRef<Map<string, IPriceLine>>(new Map());
  const primitiveRef = useRef<TrendlinePrimitive | null>(null);

  const indicatorSeriesKey = `${historyKey}:${historyRevision}`;
  const [indicatorCache, setIndicatorCache] = useState<IndicatorSeriesState | null>(null);
  const indicatorStep = useMemo(
    () => nextIndicatorSeries(indicatorCache, bars, enabledIndicators, indicatorSeriesKey),
    [bars, enabledIndicators, indicatorCache, indicatorSeriesKey],
  );
  if (indicatorStep.state !== indicatorCache) {
    setIndicatorCache(indicatorStep.state);
  }
  const overlaySeries = useMemo(
    () =>
      indicatorStep.series.series.filter(
        (item) => item.placement === "overlay" && item.kind === "line",
      ),
    [indicatorStep.series],
  );
  const paneResults = indicatorStep.series.panes;
  const paneLayoutKey = `${paneIndicatorSpecs()
    .map((indicator) => (enabledIndicators[indicator.id] ? indicator.id : "off"))
    .join(":")}:${historyKey}`;
  const visibleRangeKey = visibleTimeRange
    ? `${historyKey}:${visibleTimeRange.from}:${visibleTimeRange.to}`
    : null;
  const barsTimeKey = chartBarsTimeKey(bars);
  const visibleTimeRangeRef = useRef(visibleTimeRange);

  if (trackedBars !== bars) {
    setTrackedBars(bars);
    if (hover && bars[bars.length - 1]?.time !== hover.time) {
      setHover(null);
    }
  }

  const replaceDraftPoints = (points: DrawingPoint[]) => {
    draftPointsRef.current = points;
    setDraftPoints(points);
  };

  if (trackedDrawingKey !== drawingKey) {
    setTrackedDrawingKey(drawingKey);
    setDrawings([]);
    setSelectedId(null);
    setDraftPoints([]);
    setPreviewPoint(null);
  }

  const persistDrawings = (next: ChartDrawing[]) => {
    setDrawings(next);
    drawingsRef.current = next;
    saveDrawings(exchangeId, pairId, timeframe, next);
  };

  const lastBar = bars[bars.length - 1];
  const hoveredLive =
    hover && lastBar && hover.time === lastBar.time ? lastBar : hover;
  const activeBar = hoveredLive ?? lastBar;
  const change = activeBar ? activeBar.close - activeBar.open : 0;
  const changeTone = change >= 0 ? "text-[#089981]" : "text-[#f23645]";
  const showLegend = !loading && bars.length > 0;
  const activeBarTime = activeBar
    ? formatChartCrosshairTime(activeBar.time, {
        timeframe,
        locale: typeof navigator === "undefined" ? "en-US" : navigator.language,
      })
    : null;

  useEffect(() => {
    paneIdsRef.current = paneResults.map((pane) => pane.indicatorId);
  }, [paneResults]);

  useEffect(() => {
    barsRef.current = bars;
  }, [bars]);

  useEffect(() => {
    timeframeRef.current = timeframe;
  }, [timeframe]);

  useEffect(() => {
    visibleTimeRangeRef.current = visibleTimeRange;
  }, [visibleTimeRange]);

  useEffect(() => {
    onNeedOlderHistoryRef.current = onNeedOlderHistory;
  }, [onNeedOlderHistory]);

  useEffect(() => {
    historyLoadingRef.current = historyLoading;
    historyExhaustedRef.current = historyExhausted;
    historyErrorRef.current = historyError;
    historyKeyRef.current = historyKey;
  }, [historyError, historyExhausted, historyKey, historyLoading]);

  useEffect(() => {
    requestedHistoryKeyRef.current = null;
    retryAfterErrorRef.current = false;
    leftEdgeActiveRef.current = false;
  }, [historyKey]);

  useEffect(() => {
    drawingsRef.current = drawings;
    toolRef.current = tool;
    selectedIdRef.current = selectedId;
    draftPointsRef.current = draftPoints;
    fibFullWidthRef.current = fibFullWidth;
  }, [draftPoints, drawings, fibFullWidth, selectedId, tool]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setFibFullWidth(loadFibFullWidth());
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setDrawings(loadDrawings(exchangeId, pairId, timeframe));
      setSelectedId(null);
      replaceDraftPoints([]);
      setPreviewPoint(null);
      dragRef.current = null;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [drawingKey, exchangeId, pairId, timeframe]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    let cancelled = false;
    let chart: IChartApi | null = null;
    let observer: ResizeObserver | null = null;
    let resizeSaveFrame = 0;
    let paneResizeActive = false;

    const isPaneResizeHandle = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) {
        return false;
      }
      const cursor = window.getComputedStyle(target).cursor;
      if (cursor === "row-resize") {
        return true;
      }
      const parent = target.parentElement;
      return parent != null && window.getComputedStyle(parent).cursor === "row-resize";
    };

    const saveCompactPaneHeights = () => {
      const current = chartRef.current;
      if (!current) {
        return;
      }
      const panes = current.panes();
      const saved = readSavedPaneHeights();
      const defaults = paneLayoutStretches(paneIdsRef.current);
      paneIdsRef.current.forEach((id, index) => {
        if (id !== "rsi" && id !== "macd") {
          return;
        }
        const stretch = panes[index + 1]?.getStretchFactor();
        if (typeof stretch !== "number" || !Number.isFinite(stretch)) {
          return;
        }
        const previous = saved[id] ?? defaults.panes[index] ?? null;
        if (previous != null && Math.abs(previous - stretch) < 0.001) {
          return;
        }
        writeSavedPaneHeight(id, stretch);
      });
    };

    const handlePaneResizeStart = (event: PointerEvent) => {
      paneResizeActive = isPaneResizeHandle(event.target);
    };

    const handlePaneResizeEnd = () => {
      if (!paneResizeActive) {
        return;
      }
      paneResizeActive = false;
      window.cancelAnimationFrame(resizeSaveFrame);
      resizeSaveFrame = window.requestAnimationFrame(() => {
        saveCompactPaneHeights();
      });
    };
    let resolveReady: (chart: IChartApi) => void = () => {};
    let rejectReady: (reason?: unknown) => void = () => {};
    const ready = new Promise<IChartApi>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    readyRef.current = ready;

    const handleCrosshair = (param: MouseEventParams) => {
      if (typeof param.time !== "number") {
        setHover(null);
        return;
      }
      const match = barsRef.current.find((bar) => bar.time === param.time);
      setHover(match ?? null);
    };

    const handleResize = (entries: ResizeObserverEntry[]) => {
      const entry = entries[0];
      if (!entry || !chart) {
        return;
      }
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      if (width > 0 && height > 0) {
        chart.resize(width, height);
        setPriceScaleWidth(chart.priceScale("right").width());
      }
    };

    void (async () => {
      const lib = await import("lightweight-charts");
      if (cancelled || !containerRef.current) {
        return;
      }

      const { ColorType, CrosshairMode, createChart } = lib;
      libRef.current = lib;
      chart = createChart(container, {
        width: container.clientWidth,
        height: container.clientHeight,
        autoSize: false,
        layout: {
          background: { type: ColorType.Solid, color: "#0b0e11" },
          textColor: "#787b86",
          fontSize: 11,
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          panes: {
            separatorColor: "#2a2e39",
            separatorHoverColor: "#434651",
          },
        },
        grid: {
          vertLines: { color: "#1e222d" },
          horzLines: { color: "#1e222d" },
        },
        crosshair: {
          mode: CrosshairMode.Normal,
          vertLine: { color: "#4c525e", labelBackgroundColor: "#2a2e39" },
          horzLine: { color: "#4c525e", labelBackgroundColor: "#2a2e39" },
        },
        rightPriceScale: {
          borderColor: "#2a2e39",
        },
        localization: {
          locale: navigator.language,
          timeFormatter: (time: unknown) =>
            formatChartCrosshairTime(time, {
              timeframe: timeframeRef.current,
              locale: navigator.language,
            }) ?? "",
        },
        timeScale: {
          borderColor: "#2a2e39",
          rightOffset: 6,
          timeVisible: true,
          secondsVisible: false,
          tickMarkFormatter: (time: unknown, tickMarkType: number, locale: string) =>
            formatChartTickMark(time, tickMarkType, locale, {
              timeframe: timeframeRef.current,
            }),
        },
        handleScroll: true,
        handleScale: true,
      });
      chartRef.current = chart;
      chart.subscribeCrosshairMove(handleCrosshair);
      container.addEventListener("pointerdown", handlePaneResizeStart);
      window.addEventListener("pointerup", handlePaneResizeEnd);
      window.addEventListener("pointercancel", handlePaneResizeEnd);
      chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (!range || !onNeedOlderHistoryRef.current) {
          return;
        }
        if (!shouldRequestOlderHistory(range, barsRef.current.length)) {
          if (leftEdgeActiveRef.current && historyErrorRef.current) {
            retryAfterErrorRef.current = true;
          }
          leftEdgeActiveRef.current = false;
          requestedHistoryKeyRef.current = null;
          return;
        }

        leftEdgeActiveRef.current = true;
        const oldestTime = barsRef.current[0]?.time ?? null;
        const requestKey = olderHistoryRequestKey(historyKeyRef.current, oldestTime);
        if (
          !canLoadOlderHistory({
            loading: historyLoadingRef.current,
            exhausted: historyExhaustedRef.current,
            error: historyErrorRef.current,
            oldestTime,
            requestedOldestTime: requestedHistoryKeyRef.current === requestKey ? oldestTime : null,
            retryAfterError: retryAfterErrorRef.current,
          })
        ) {
          return;
        }

        requestedHistoryKeyRef.current = requestKey;
        retryAfterErrorRef.current = false;
        onNeedOlderHistoryRef.current();
      });
      resolveReady(chart);

      observer = new ResizeObserver(handleResize);
      observer.observe(container);
      handleResize([
        {
          contentRect: container.getBoundingClientRect(),
        } as ResizeObserverEntry,
      ]);
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.cancelAnimationFrame(resizeSaveFrame);
      container.removeEventListener("pointerdown", handlePaneResizeStart);
      window.removeEventListener("pointerup", handlePaneResizeEnd);
      window.removeEventListener("pointercancel", handlePaneResizeEnd);
      if (chart) {
        chart.unsubscribeCrosshairMove(handleCrosshair);
        chart.remove();
      } else {
        rejectReady(new Error("Chart disposed before it was created."));
      }
      chartRef.current = null;
      priceSeriesRef.current = null;
      volumeSeriesRef.current = null;
      priceLinesRef.current = new Map();
      primitiveRef.current = null;
      indicatorSeriesRef.current = new Map();
      paneSeriesRef.current = new Map();
      libRef.current = null;
      readyRef.current = null;
      appliedHistoryKeyRef.current = null;
      appliedChartTypeRef.current = null;
      appliedIndicatorHistoryKeyRef.current = null;
      appliedPaneLayoutRef.current = null;
      appliedHistoryRevisionRef.current = 0;
      appliedFirstTimeRef.current = null;
      appliedIndicatorRevisionRef.current = 0;
      appliedPaneRevisionRef.current = 0;
      appliedVisibleRangeKeyRef.current = null;
    };
  }, []);

  useEffect(() => {
    const pending = readyRef.current;
    if (!pending) {
      return;
    }

    let cancelled = false;

    void pending
      .then((chart) => {
        if (cancelled || chartRef.current !== chart) {
          return;
        }
        const lib = libRef.current;
        if (!lib) {
          return;
        }

        const viewportAction = chartViewportAction({
          historyKeyChanged:
            appliedHistoryKeyRef.current !== historyKey ||
            !priceSeriesRef.current ||
            !volumeSeriesRef.current,
          chartTypeChanged: appliedChartTypeRef.current !== chartType,
          historyExpanded: appliedHistoryRevisionRef.current !== historyRevision,
        });
        const needsFullReload = viewportAction === "reset-initial";
        const historyExpanded = viewportAction === "preserve";

        if (!needsFullReload && historyExpanded && priceSeriesRef.current && volumeSeriesRef.current) {
          const previousRange = chart.timeScale().getVisibleLogicalRange();
          const previousTimeRange = chart.timeScale().getVisibleRange();
          const previousFirst = appliedFirstTimeRef.current;
          volumeSeriesRef.current.setData(bars.map(volumePoint));
          if (chartType === "candles") {
            priceSeriesRef.current.setData(bars.map(candlePoint));
          } else {
            priceSeriesRef.current.setData(bars.map(linePoint));
          }
          const shift = prependShift(bars, previousFirst);
          if (previousRange && shift > 0) {
            chart.timeScale().setVisibleLogicalRange(shiftVisibleLogicalRange(previousRange, shift));
          } else if (
            previousTimeRange &&
            typeof previousTimeRange.from === "number" &&
            typeof previousTimeRange.to === "number"
          ) {
            chart.timeScale().setVisibleRange({
              from: previousTimeRange.from as UTCTimestamp,
              to: previousTimeRange.to as UTCTimestamp,
            });
          }
          appliedHistoryRevisionRef.current = historyRevision;
          appliedFirstTimeRef.current = bars[0]?.time ?? null;
          const restoredRange = chart.timeScale().getVisibleLogicalRange();
          const oldestTime = bars[0]?.time ?? null;
          const requestKey = olderHistoryRequestKey(historyKey, oldestTime);
          if (
            onNeedOlderHistoryRef.current &&
            shouldRequestOlderHistory(restoredRange, bars.length) &&
            canLoadOlderHistory({
              loading: false,
              exhausted: historyExhaustedRef.current,
              error: historyErrorRef.current,
              oldestTime,
              requestedOldestTime: requestedHistoryKeyRef.current === requestKey ? oldestTime : null,
              retryAfterError: retryAfterErrorRef.current,
            })
          ) {
            requestedHistoryKeyRef.current = requestKey;
            retryAfterErrorRef.current = false;
            onNeedOlderHistoryRef.current();
          }
          return;
        }

        if (!needsFullReload) {
          const last = bars[bars.length - 1];
          if (!last || !priceSeriesRef.current || !volumeSeriesRef.current) {
            return;
          }
          volumeSeriesRef.current.update(volumePoint(last));
          if (chartType === "candles") {
            priceSeriesRef.current.update(candlePoint(last));
          } else {
            priceSeriesRef.current.update(linePoint(last));
          }
          appliedFirstTimeRef.current = bars[0]?.time ?? appliedFirstTimeRef.current;
          return;
        }

        if (priceSeriesRef.current) {
          chart.removeSeries(priceSeriesRef.current);
          priceSeriesRef.current = null;
          priceLinesRef.current = new Map();
          primitiveRef.current = null;
        }
        if (volumeSeriesRef.current) {
          chart.removeSeries(volumeSeriesRef.current);
          volumeSeriesRef.current = null;
        }

        if (bars.length === 0) {
          appliedHistoryKeyRef.current = historyKey;
          appliedChartTypeRef.current = chartType;
          return;
        }

        const volumeSeries = chart.addSeries(lib.HistogramSeries, {
          priceScaleId: "volume",
          priceFormat: { type: "volume" },
          priceLineVisible: false,
          lastValueVisible: false,
        });
        volumeSeries.setData(bars.map(volumePoint));
        volumeSeriesRef.current = volumeSeries;

        const priceSeries =
          chartType === "candles"
            ? chart.addSeries(lib.CandlestickSeries, {
                upColor: UP,
                downColor: DOWN,
                borderUpColor: UP,
                borderDownColor: DOWN,
                wickUpColor: UP,
                wickDownColor: DOWN,
              })
            : chart.addSeries(lib.LineSeries, {
                color: "#f0b90b",
                lineWidth: 2,
                priceLineColor: "#f0b90b",
              });

        if (chartType === "candles") {
          priceSeries.setData(bars.map(candlePoint));
        } else {
          priceSeries.setData(bars.map(linePoint));
        }
        priceSeriesRef.current = priceSeries;
        setSeriesEpoch((value) => value + 1);

        const applyInitialViewport = () => {
          chart.priceScale("right").applyOptions({
            autoScale: true,
            scaleMargins: { top: 0.08, bottom: 0.24 },
            borderColor: "#2a2e39",
          });
          chart.priceScale("volume").applyOptions({
            scaleMargins: { top: 0.78, bottom: 0 },
            borderVisible: false,
          });
          chart.timeScale().applyOptions({
            timeVisible: bars.length > 1 && bars[1].time - bars[0].time < 86400,
            secondsVisible: false,
            rightOffset: CHART_RIGHT_OFFSET,
          });
          const range = visibleTimeRangeRef.current;
          if (range) {
            chart.timeScale().setVisibleRange({
              from: range.from as UTCTimestamp,
              to: range.to as UTCTimestamp,
            });
            appliedVisibleRangeKeyRef.current = `${historyKey}:${range.from}:${range.to}`;
            return;
          }
          appliedVisibleRangeKeyRef.current = null;
          const logicalRange = initialVisibleLogicalRange(bars.length, timeframe);
          if (logicalRange) {
            chart.timeScale().setVisibleLogicalRange(logicalRange);
          } else {
            chart.timeScale().fitContent();
          }
        };
        applyInitialViewport();
        window.requestAnimationFrame(() => {
          if (!cancelled && chartRef.current === chart) {
            applyInitialViewport();
          }
        });
        appliedHistoryKeyRef.current = historyKey;
        appliedChartTypeRef.current = chartType;
        appliedHistoryRevisionRef.current = historyRevision;
        appliedFirstTimeRef.current = bars[0]?.time ?? null;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [bars, chartType, historyKey, historyRevision, timeframe, visibleRangeKey]);

  useEffect(() => {
    const pending = readyRef.current;
    if (!pending) {
      return;
    }

    let cancelled = false;

    void pending
      .then((chart) => {
        if (cancelled || chartRef.current !== chart) {
          return;
        }
        const lib = libRef.current;
        if (!lib) {
          return;
        }

        const needsFullReload =
          appliedIndicatorHistoryKeyRef.current !== historyKey ||
          appliedIndicatorRevisionRef.current !== historyRevision;

        const activeOverlayIds = new Set(overlaySeries.map((item) => item.id));
        for (const [id, series] of indicatorSeriesRef.current) {
          if (!activeOverlayIds.has(id)) {
            chart.removeSeries(series);
            indicatorSeriesRef.current.delete(id);
          }
        }

        for (const output of overlaySeries) {
          const existing = indicatorSeriesRef.current.get(output.id);
          const series =
            existing ??
            chart.addSeries(lib.LineSeries, {
              color: output.color,
              lineWidth: 2,
              priceScaleId: "right",
              priceLineVisible: false,
              lastValueVisible: true,
              crosshairMarkerVisible: false,
              title: output.label,
            });
          indicatorSeriesRef.current.set(output.id, series);

          if (needsFullReload || !existing) {
            series.setData(output.points.map(indicatorLinePoint));
            continue;
          }

          const last = output.points[output.points.length - 1];
          if (last) {
            series.update(indicatorLinePoint(last));
          }
        }

        appliedIndicatorHistoryKeyRef.current = historyKey;
        appliedIndicatorRevisionRef.current = historyRevision;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [enabledIndicators, historyKey, historyRevision, overlaySeries]);

  useEffect(() => {
    const pending = readyRef.current;
    if (!pending) {
      return;
    }

    let cancelled = false;

    void pending
      .then((chart) => {
        if (cancelled || chartRef.current !== chart) {
          return;
        }
        const lib = libRef.current;
        if (!lib) {
          return;
        }

        const rebuild = appliedPaneLayoutRef.current !== paneLayoutKey;

        const clearPaneSeries = () => {
          for (const series of paneSeriesRef.current.values()) {
            chart.removeSeries(series);
          }
          paneSeriesRef.current.clear();
        };

        const paneSeriesInRenderOrder = (series: IndicatorOutputSeries[]) => [
          ...series.filter((item) => item.kind === "histogram"),
          ...series.filter((item) => item.kind === "line"),
        ];

        if (rebuild) {
          clearPaneSeries();
          while (chart.panes().length > 1) {
            chart.removePane(chart.panes().length - 1);
          }

          let nextPane = 1;
          for (const pane of paneResults) {
            chart.addPane();
            let hostSeries: ISeriesApi<"Line"> | null = null;
            for (const output of paneSeriesInRenderOrder(pane.series)) {
              if (output.kind === "histogram") {
                const histogramSeries = chart.addSeries(
                  lib.HistogramSeries,
                  {
                    priceLineVisible: false,
                    lastValueVisible: false,
                    title: output.label,
                  },
                  nextPane,
                );
                histogramSeries.setData(output.points.map(histogramPoint));
                paneSeriesRef.current.set(output.id, histogramSeries);
                continue;
              }

              const scale = pane.scale;
              const lineSeries = chart.addSeries(
                lib.LineSeries,
                {
                  color: output.color,
                  lineWidth: 2,
                  priceLineVisible: false,
                  lastValueVisible: true,
                  title: output.label,
                  ...(scale
                    ? {
                        autoscaleInfoProvider: () => ({
                          priceRange: { minValue: scale.min, maxValue: scale.max },
                        }),
                      }
                    : {}),
                },
                nextPane,
              );
              lineSeries.setData(output.points.map(indicatorLinePoint));
              paneSeriesRef.current.set(output.id, lineSeries);
              hostSeries ??= lineSeries;
            }
            if (hostSeries) {
              for (const line of pane.referenceLines) {
                hostSeries.createPriceLine({
                  price: line.price,
                  color: line.color,
                  lineWidth: 1,
                  lineStyle: lib.LineStyle.Dashed,
                  axisLabelVisible: true,
                  title: line.title,
                });
              }
            }
            nextPane += 1;
          }

          const paneIds = paneResults.map((pane) => pane.indicatorId);
          paneIdsRef.current = paneIds;
          const panes = chart.panes();
          const stretch = paneLayoutStretches(paneIds, readSavedPaneHeights());
          panes[0]?.setStretchFactor(stretch.main);
          for (let index = 1; index < panes.length; index += 1) {
            panes[index]?.setStretchFactor(stretch.panes[index - 1] ?? 1);
          }
          appliedPaneLayoutRef.current = paneLayoutKey;
          appliedPaneRevisionRef.current = historyRevision;
          return;
        }

        if (appliedPaneRevisionRef.current !== historyRevision) {
          for (const pane of paneResults) {
            for (const output of pane.series) {
              const series = paneSeriesRef.current.get(output.id);
              if (!series) {
                continue;
              }
              if (output.kind === "histogram") {
                (series as ISeriesApi<"Histogram">).setData(output.points.map(histogramPoint));
              } else {
                (series as ISeriesApi<"Line">).setData(output.points.map(indicatorLinePoint));
              }
            }
          }
          appliedPaneRevisionRef.current = historyRevision;
          return;
        }

        for (const pane of paneResults) {
          for (const output of pane.series) {
            const series = paneSeriesRef.current.get(output.id);
            if (!series) {
              continue;
            }
            if (output.kind === "histogram") {
              const last = output.points[output.points.length - 1];
              if (last) {
                (series as ISeriesApi<"Histogram">).update(histogramPoint(last));
              }
              continue;
            }
            const last = output.points[output.points.length - 1];
            if (last) {
              (series as ISeriesApi<"Line">).update(indicatorLinePoint(last));
            }
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [historyRevision, paneLayoutKey, paneResults]);

  useEffect(() => {
    const pending = readyRef.current;
    if (!pending) {
      return;
    }
    let cancelled = false;
    void pending
      .then((chart) => {
        if (cancelled || chartRef.current !== chart) {
          return;
        }
        const line = showGrid ? "#1e222d" : "transparent";
        chart.applyOptions({
          grid: {
            vertLines: { color: line },
            horzLines: { color: line },
          },
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showGrid]);

  useEffect(() => {
    const pending = readyRef.current;
    if (!pending || !visibleRangeKey) {
      return;
    }
    let cancelled = false;
    void pending
      .then((chart) => {
        if (cancelled || chartRef.current !== chart || appliedVisibleRangeKeyRef.current === visibleRangeKey) {
          return;
        }
        const range = visibleTimeRangeRef.current;
        if (!range || barsRef.current.length === 0) {
          return;
        }
        chart.timeScale().setVisibleRange({
          from: range.from as UTCTimestamp,
          to: range.to as UTCTimestamp,
        });
        appliedVisibleRangeKeyRef.current = visibleRangeKey;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [historyKey, visibleRangeKey]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) {
      return;
    }
    const drawingActive = isPlacementTool(tool) || dragRef.current !== null;
    chart.applyOptions({
      handleScroll: !drawingActive,
      handleScale: !drawingActive,
    });
    setPriceScaleWidth(chart.priceScale("right").width());
  }, [tool, seriesEpoch]);

  useEffect(() => {
    const pending = readyRef.current;
    if (!pending) {
      return;
    }
    let cancelled = false;
    void pending
      .then((chart) => {
        if (cancelled || chartRef.current !== chart) {
          return;
        }
        const series = priceSeriesRef.current;
        const lib = libRef.current;
        if (!series || !lib) {
          return;
        }

        const horizontals = drawings.filter((drawing) => drawing.type === "horizontal");
        const existing = priceLinesRef.current;
        for (const [id, line] of existing) {
          if (!horizontals.some((drawing) => drawing.id === id)) {
            series.removePriceLine(line);
            existing.delete(id);
          }
        }
        for (const drawing of horizontals) {
          const selected = drawing.id === selectedId;
          const current = existing.get(drawing.id);
          if (current) {
            current.applyOptions({
              price: drawing.price,
              color: selected ? "#f0b90b" : "#5b8def",
              lineWidth: selected ? 2 : 1,
            });
            continue;
          }
          existing.set(
            drawing.id,
            series.createPriceLine({
              price: drawing.price,
              color: selected ? "#f0b90b" : "#5b8def",
              lineWidth: selected ? 2 : 1,
              lineStyle: lib.LineStyle.Solid,
              axisLabelVisible: true,
              title: "",
            }),
          );
        }

        const primitive = primitiveRef.current ?? new TrendlinePrimitive();
        if (!primitiveRef.current) {
          series.attachPrimitive(primitive);
          primitiveRef.current = primitive;
        }
        const draft: DrawingDraft | null =
          isPlacementTool(tool) && draftPoints.length > 0 ? { tool, points: draftPoints } : null;
        const previewPoints = previewDraftPoints(draft, previewPoint);
        primitive.setState(
          drawings.filter((drawing) => drawing.type !== "horizontal"),
          selectedId,
          previewPoints && draft ? { tool: draft.tool, points: previewPoints } : null,
          barsRef.current,
          null,
          fibFullWidth,
        );
        primitive.setHorizontalPreview(tool === "horizontal" && previewPoint ? previewPoint.price : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [barsTimeKey, draftPoints, drawings, fibFullWidth, previewPoint, selectedId, seriesEpoch, tool]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableKeyboardTarget(event.target)) {
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && selectedIdRef.current) {
        persistDrawings(removeDrawingById(drawingsRef.current, selectedIdRef.current));
        setSelectedId(null);
      }
      if (event.key === "Escape") {
        replaceDraftPoints([]);
        setPreviewPoint(null);
        setTool("cursor");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // persistDrawings closes over the current chart identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exchangeId, pairId, timeframe]);

  const localPoint = (event: React.PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) {
      return null;
    }
    const rect = container.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const hitTest = (x: number, y: number): { id: string; handle: DrawingHandle } | null => {
    const chart = chartRef.current;
    const series = priceSeriesRef.current;
    if (!chart || !series) {
      return null;
    }
    const pane = chart.paneSize(0);
    for (const drawing of [...drawingsRef.current].reverse()) {
      if (drawing.type === "horizontal") {
        const lineY = series.priceToCoordinate(drawing.price);
        if (lineY !== null && Math.abs(lineY - y) <= HIT_LINE_PX) {
          return { id: drawing.id, handle: { kind: "horizontal" } };
        }
        continue;
      }
      const anchors = drawingAnchors(drawing);
      const screen = anchors.map((anchor) => drawingToScreen(chart, series, barsRef.current, anchor));
      if (screen.length === 0 || screen.some((point) => point === null)) {
        continue;
      }
      const points = screen as Array<{ x: number; y: number }>;
      for (let index = 0; index < points.length; index += 1) {
        const point = points[index]!;
        if (Math.hypot(point.x - x, point.y - y) <= HIT_HANDLE_PX) {
          return { id: drawing.id, handle: { kind: "anchor", index } };
        }
      }
      for (let index = 0; index < points.length - 1; index += 1) {
        if (distanceToSegment({ x, y }, points[index]!, points[index + 1]!) <= HIT_LINE_PX) {
          return { id: drawing.id, handle: { kind: "move" } };
        }
      }
      if (drawing.type === "head-shoulders") {
        const neckline = headShouldersNeckline(drawing.points);
        if (neckline) {
          const neckStart = drawingToScreen(chart, series, barsRef.current, neckline.start);
          const neckEnd = drawingToScreen(chart, series, barsRef.current, neckline.end);
          if (
            neckStart &&
            neckEnd &&
            distanceToSegment({ x, y }, neckStart, neckEnd) <= HIT_LINE_PX
          ) {
            return { id: drawing.id, handle: { kind: "move" } };
          }
        }
      }
      if (isMeasureDrawing(drawing) && points.length === 2) {
        const left = Math.min(points[0]!.x, points[1]!.x);
        const right = Math.max(points[0]!.x, points[1]!.x);
        const top = Math.min(points[0]!.y, points[1]!.y);
        const bottom = Math.max(points[0]!.y, points[1]!.y);
        const inside =
          x >= left - HIT_LINE_PX &&
          x <= right + HIT_LINE_PX &&
          y >= top - HIT_LINE_PX &&
          y <= bottom + HIT_LINE_PX;
        if (inside) {
          return { id: drawing.id, handle: { kind: "move" } };
        }
      }
      const levels = drawingFibLevels(drawing);
      const range = drawingTimeRange(drawing);
      if (levels.length > 0 && range) {
        const from = drawingToScreen(chart, series, barsRef.current, {
          time: range.from,
          price: drawingAnchors(drawing)[0]?.price ?? 0,
        });
        const to = drawingToScreen(chart, series, barsRef.current, {
          time: range.to,
          price: drawingAnchors(drawing)[0]?.price ?? 0,
        });
        if (from && to) {
          const left = fibFullWidthRef.current ? 0 : Math.min(from.x, to.x);
          const right = fibFullWidthRef.current ? pane.width : Math.max(from.x, to.x);
          if (x >= left - HIT_LINE_PX && x <= right + HIT_LINE_PX) {
            for (const level of levels) {
              const levelY = series.priceToCoordinate(level.price);
              if (levelY !== null && Math.abs(levelY - y) <= HIT_LINE_PX) {
                return { id: drawing.id, handle: { kind: "move" } };
              }
            }
          }
        }
      }
    }
    return null;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isChartOverlayTarget(event.target)) {
      return;
    }
    const chart = chartRef.current;
    const series = priceSeriesRef.current;
    const point = localPoint(event);
    if (!chart || !series || !point) {
      return;
    }
    const pane = chart.paneSize(0);
    if (point.x < 0 || point.y < 0 || point.x > pane.width || point.y > pane.height) {
      return;
    }
    const drawingPoint = pointToDrawing(chart, series, barsRef.current, point.x, point.y);
    if (!drawingPoint) {
      return;
    }

    if (isPlacementTool(tool)) {
      const nextDraft = appendDraftPoint(
        draftPointsRef.current.length > 0 ? { tool, points: draftPointsRef.current } : null,
        tool,
        drawingPoint,
      );
      const completed = drawingFromDraft(nextDraft, createDrawingId());
      if (!completed) {
        replaceDraftPoints(nextDraft.points);
        setPreviewPoint(drawingPoint);
        return;
      }
      persistDrawings([...drawingsRef.current, completed]);
      replaceDraftPoints([]);
      setPreviewPoint(null);
      return;
    }

    if (tool === "select") {
      const hit = hitTest(point.x, point.y);
      if (!hit) {
        setSelectedId(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setSelectedId(hit.id);
      const drawing = drawingsRef.current.find((item) => item.id === hit.id);
      if (!drawing) {
        return;
      }
      if (hit.handle.kind === "move") {
        dragRef.current = {
          kind: "move",
          id: drawing.id,
          origin: drawingPoint,
          drawing,
        };
      } else if (hit.handle.kind === "horizontal") {
        dragRef.current = { kind: "horizontal", id: drawing.id };
      } else {
        dragRef.current = { kind: "anchor", id: drawing.id, index: hit.handle.index };
      }
      chart.applyOptions({ handleScroll: false, handleScale: false });
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isChartOverlayTarget(event.target) && dragRef.current === null) {
      return;
    }
    const chart = chartRef.current;
    const series = priceSeriesRef.current;
    const point = localPoint(event);
    if (!chart || !series || !point) {
      return;
    }
    const drawingPoint = pointToDrawing(chart, series, barsRef.current, point.x, point.y);
    if (!drawingPoint) {
      return;
    }

    if (tool === "horizontal" || (isPlacementTool(tool) && draftPointsRef.current.length > 0)) {
      setPreviewPoint(drawingPoint);
    }

    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    const next = drawingsRef.current.map((drawing) => {
      if (drawing.id !== drag.id) {
        return drawing;
      }
      if (drag.kind === "horizontal") {
        return moveDrawingAnchor(drawing, 0, drawingPoint);
      }
      if (drag.kind === "anchor") {
        return moveDrawingAnchor(drawing, drag.index, drawingPoint);
      }
      if (drag.kind === "move") {
        return translateDrawing(
          drag.drawing,
          drawingPoint.time - drag.origin.time,
          drawingPoint.price - drag.origin.price,
        );
      }
      return drawing;
    });
    setDrawings(next);
    drawingsRef.current = next;
  };

  const handlePointerUp = () => {
    if (!dragRef.current) {
      return;
    }
    dragRef.current = null;
    saveDrawings(exchangeId, pairId, timeframe, drawingsRef.current);
    const chart = chartRef.current;
    if (chart) {
      const drawingActive = isPlacementTool(tool);
      chart.applyOptions({
        handleScroll: !drawingActive,
        handleScale: !drawingActive,
      });
    }
  };

  return (
    <div
      className="relative min-h-0 flex-1"
      onPointerDownCapture={tool === "select" ? handlePointerDown : undefined}
      onPointerMoveCapture={tool === "select" ? handlePointerMove : undefined}
      onPointerUpCapture={tool === "select" ? handlePointerUp : undefined}
    >
      <div ref={containerRef} className="absolute inset-0" />
      {isPlacementTool(tool) ? (
        <div
          className="absolute inset-0 z-10 cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />
      ) : null}
      <button
        type="button"
        title="Auto Scale"
        aria-label="Auto Scale"
        disabled={bars.length === 0}
        onClick={() => {
          const chart = chartRef.current;
          if (!chart) {
            return;
          }
          enableMainChartAutoScale(chart);
        }}
        style={{ right: Math.max(priceScaleWidth, 8) + 6 }}
        data-chart-overlay=""
        className="absolute bottom-8 z-20 grid h-6 w-6 cursor-pointer place-items-center rounded-sm border border-[#2a2e39] bg-[#131722]/90 text-[11px] font-semibold text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc] disabled:cursor-default disabled:opacity-40"
      >
        A
      </button>
      <ChartDrawingToolbar
        tool={tool}
        canDelete={selectedId !== null}
        canClear={drawings.length > 0}
        fibFullWidth={fibFullWidth}
        onFibFullWidth={(enabled) => {
          setFibFullWidth(enabled);
          saveFibFullWidth(enabled);
        }}
        onTool={(next) => {
          setTool(next);
          replaceDraftPoints([]);
          setPreviewPoint(null);
          if (next !== "select") {
            setSelectedId(null);
          }
        }}
        onDelete={() => {
          const id = selectedIdRef.current;
          if (!id) {
            return;
          }
          persistDrawings(removeDrawingById(drawingsRef.current, id));
          setSelectedId(null);
        }}
        onClear={() => {
          if (drawings.length === 0) {
            return;
          }
          if (window.confirm("Delete all drawings on this chart?")) {
            persistDrawings([]);
            setSelectedId(null);
            replaceDraftPoints([]);
            setPreviewPoint(null);
          }
        }}
      />
      {activeBar ? (
        <div className="pointer-events-none absolute top-2 left-12 z-10 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-[#787b86]">
          {activeBarTime ? (
            <span className="text-[#d1d4dc]">{activeBarTime}</span>
          ) : null}
          <span>
            O <span className="text-[#d1d4dc]">{formatPrice(activeBar.open)}</span>
          </span>
          <span>
            H <span className="text-[#d1d4dc]">{formatPrice(activeBar.high)}</span>
          </span>
          <span>
            L <span className="text-[#d1d4dc]">{formatPrice(activeBar.low)}</span>
          </span>
          <span>
            C <span className={changeTone}>{formatPrice(activeBar.close)}</span>
          </span>
          <span>
            Vol <span className="text-[#d1d4dc]">{formatVolume(activeBar.volume)}</span>
          </span>
        </div>
      ) : null}
      {showLegend ? (
        <div className="pointer-events-none absolute top-7 left-12 z-10 flex max-w-[calc(100%-7rem)] flex-wrap gap-x-3 gap-y-1 font-mono text-[11px]">
          {overlaySeries.map((output) => {
            const last = output.points[output.points.length - 1];
            return (
              <span key={output.id} style={{ color: output.color }}>
                {output.label} <span>{formatMaybe(last?.value ?? null)}</span>
              </span>
            );
          })}
          {paneResults.map((pane) =>
            pane.series.map((output) => {
              const last = output.points[output.points.length - 1];
              const value = last?.value ?? null;
              if (output.kind === "histogram") {
                return (
                  <span
                    key={output.id}
                    className={((value ?? 0) >= 0 ? "text-[#089981]" : "text-[#f23645]")}
                  >
                    {output.label} {formatMaybe(value)}
                  </span>
                );
              }
              return (
                <span key={output.id} style={{ color: output.color }}>
                  {output.label} {formatMaybe(value)}
                </span>
              );
            }),
          )}
        </div>
      ) : null}
    </div>
  );
}
