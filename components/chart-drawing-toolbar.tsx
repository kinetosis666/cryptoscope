"use client";

import { useEffect, useRef, useState } from "react";
import {
  Eraser,
  Minus,
  MousePointer2,
  Move,
  Ruler,
  Slash,
  Spline,
  Trash,
  Waypoints,
} from "lucide-react";
import type { DrawingTool } from "@/lib/chart-drawings";

type ChartDrawingToolbarProps = {
  tool: DrawingTool;
  canDelete: boolean;
  canClear: boolean;
  fibFullWidth: boolean;
  onTool: (tool: DrawingTool) => void;
  onDelete: () => void;
  onClear: () => void;
  onFibFullWidth: (enabled: boolean) => void;
};

const TOOLS: Array<{ id: DrawingTool; label: string; icon: typeof MousePointer2 }> = [
  { id: "cursor", label: "Cursor", icon: MousePointer2 },
  { id: "horizontal", label: "Horizontal line", icon: Minus },
  { id: "trend", label: "Trend line", icon: Slash },
  { id: "select", label: "Select drawing", icon: Move },
];

const FIB_TOOLS: Array<{ id: DrawingTool; label: string }> = [
  { id: "fib-retracement", label: "Fibonacci retracement" },
  { id: "fib-extension", label: "Trend-based Fibonacci extension" },
];

const MEASURE_TOOLS: Array<{ id: DrawingTool; label: string }> = [
  { id: "date-range", label: "Date range" },
  { id: "price-range", label: "Price range" },
];

const PATTERN_TOOLS: Array<{ id: DrawingTool; label: string }> = [
  { id: "elliott-impulse", label: "Elliott impulse wave" },
  { id: "head-shoulders", label: "Head and shoulders" },
];

function activeGroupLabel(
  tool: DrawingTool,
  items: Array<{ id: DrawingTool; label: string }>,
  fallback: string,
): string {
  return items.find((item) => item.id === tool)?.label ?? fallback;
}

export function ChartDrawingToolbar({
  tool,
  canDelete,
  canClear,
  fibFullWidth,
  onTool,
  onDelete,
  onClear,
  onFibFullWidth,
}: ChartDrawingToolbarProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [fibOpen, setFibOpen] = useState(false);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [patternOpen, setPatternOpen] = useState(false);
  const fibActive = tool === "fib-retracement" || tool === "fib-extension";
  const measureActive = tool === "date-range" || tool === "price-range";
  const patternActive = tool === "elliott-impulse" || tool === "head-shoulders";
  const fibTitle = activeGroupLabel(tool, FIB_TOOLS, "Fibonacci tools");
  const measureTitle = activeGroupLabel(tool, MEASURE_TOOLS, "Measure tools");
  const patternTitle = activeGroupLabel(tool, PATTERN_TOOLS, "Pattern tools");

  const closeMenus = () => {
    setFibOpen(false);
    setMeasureOpen(false);
    setPatternOpen(false);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeMenus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root || !(event.target instanceof Node) || root.contains(event.target)) {
        return;
      }
      closeMenus();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      data-chart-overlay=""
      className="absolute top-16 left-2 z-20 flex max-h-[calc(100%-5rem)] flex-col gap-1 overflow-visible rounded-sm border border-[#2a2e39] bg-[#131722]/95 p-1 shadow-lg sm:top-14"
    >
      {TOOLS.map((item) => {
        const Icon = item.icon;
        const selected = tool === item.id;
        return (
          <button
            key={item.id}
            type="button"
            title={item.label}
            aria-label={item.label}
            aria-pressed={selected}
            onClick={() => {
              closeMenus();
              onTool(item.id);
            }}
            className={`grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-sm ${
              selected ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
      <div className="relative">
        <button
          type="button"
          title={fibTitle}
          aria-label={fibTitle}
          aria-pressed={fibActive}
          aria-expanded={fibOpen}
          onClick={() => {
            setMeasureOpen(false);
            setPatternOpen(false);
            setFibOpen((open) => !open);
          }}
          className={`grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-sm ${
            fibActive || fibOpen ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
          }`}
        >
          <Spline className="h-3.5 w-3.5" />
        </button>
        {fibOpen ? (
          <div className="absolute top-0 left-8 z-30 min-w-52 max-w-[min(16rem,calc(100vw-4.5rem))] rounded-sm border border-[#2a2e39] bg-[#131722] p-1 shadow-lg">
            <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-[#787b86]">Fibonacci</div>
            {FIB_TOOLS.map((item) => {
              const selected = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={selected}
                  onClick={() => {
                    closeMenus();
                    onTool(item.id);
                  }}
                  className={`block w-full cursor-pointer rounded-sm px-2 py-1 text-left text-[11px] ${
                    selected ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#d1d4dc] hover:bg-[#1e222d]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              title="Extend Fibonacci levels across the chart"
              aria-label="Extend Fibonacci levels across the chart"
              aria-pressed={fibFullWidth}
              onClick={() => onFibFullWidth(!fibFullWidth)}
              className={`mt-1 block w-full cursor-pointer rounded-sm px-2 py-1 text-left text-[11px] ${
                fibFullWidth ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#d1d4dc] hover:bg-[#1e222d]"
              }`}
            >
              Extend levels across chart
            </button>
          </div>
        ) : null}
      </div>
      <div className="relative">
        <button
          type="button"
          title={measureTitle}
          aria-label={measureTitle}
          aria-pressed={measureActive}
          aria-expanded={measureOpen}
          onClick={() => {
            setFibOpen(false);
            setPatternOpen(false);
            setMeasureOpen((open) => !open);
          }}
          className={`grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-sm ${
            measureActive || measureOpen ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
          }`}
        >
          <Ruler className="h-3.5 w-3.5" />
        </button>
        {measureOpen ? (
          <div className="absolute top-0 left-8 z-30 min-w-36 max-w-[min(16rem,calc(100vw-4.5rem))] rounded-sm border border-[#2a2e39] bg-[#131722] p-1 shadow-lg">
            <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-[#787b86]">Messen</div>
            {MEASURE_TOOLS.map((item) => {
              const selected = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={selected}
                  onClick={() => {
                    closeMenus();
                    onTool(item.id);
                  }}
                  className={`block w-full cursor-pointer rounded-sm px-2 py-1 text-left text-[11px] ${
                    selected ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#d1d4dc] hover:bg-[#1e222d]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className="relative">
        <button
          type="button"
          title={patternTitle}
          aria-label={patternTitle}
          aria-pressed={patternActive}
          aria-expanded={patternOpen}
          onClick={() => {
            setFibOpen(false);
            setMeasureOpen(false);
            setPatternOpen((open) => !open);
          }}
          className={`grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-sm ${
            patternActive || patternOpen ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
          }`}
        >
          <Waypoints className="h-3.5 w-3.5" />
        </button>
        {patternOpen ? (
          <div className="absolute top-0 left-8 z-30 min-w-44 max-w-[min(16rem,calc(100vw-4.5rem))] rounded-sm border border-[#2a2e39] bg-[#131722] p-1 shadow-lg">
            <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-[#787b86]">Muster</div>
            {PATTERN_TOOLS.map((item) => {
              const selected = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={selected}
                  onClick={() => {
                    closeMenus();
                    onTool(item.id);
                  }}
                  className={`block w-full cursor-pointer rounded-sm px-2 py-1 text-left text-[11px] ${
                    selected ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#d1d4dc] hover:bg-[#1e222d]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <button
        type="button"
        title="Delete selected drawing"
        aria-label="Delete selected drawing"
        disabled={!canDelete}
        onClick={onDelete}
        className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc] disabled:cursor-default disabled:opacity-40"
      >
        <Trash className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title="Delete all drawings"
        aria-label="Delete all drawings"
        disabled={!canClear}
        onClick={onClear}
        className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#f23645] disabled:cursor-default disabled:opacity-40"
      >
        <Eraser className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
