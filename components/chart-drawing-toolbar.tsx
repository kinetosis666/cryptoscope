"use client";

import { Eraser, Minus, MousePointer2, Move, Slash, Trash } from "lucide-react";
import type { DrawingTool } from "@/lib/chart-drawings";

type ChartDrawingToolbarProps = {
  tool: DrawingTool;
  canDelete: boolean;
  canClear: boolean;
  onTool: (tool: DrawingTool) => void;
  onDelete: () => void;
  onClear: () => void;
};

const TOOLS: Array<{ id: DrawingTool; label: string; icon: typeof MousePointer2 }> = [
  { id: "cursor", label: "Cursor", icon: MousePointer2 },
  { id: "horizontal", label: "Horizontal line", icon: Minus },
  { id: "trend", label: "Trend line", icon: Slash },
  { id: "select", label: "Select drawing", icon: Move },
];

export function ChartDrawingToolbar({
  tool,
  canDelete,
  canClear,
  onTool,
  onDelete,
  onClear,
}: ChartDrawingToolbarProps) {
  return (
    <div
      data-chart-overlay=""
      className="absolute top-16 left-2 z-20 flex flex-col gap-1 rounded-sm border border-[#2a2e39] bg-[#131722]/95 p-1 shadow-lg sm:top-14"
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
            onClick={() => onTool(item.id)}
            className={`grid h-7 w-7 cursor-pointer place-items-center rounded-sm ${
              selected ? "bg-[#1e222d] text-[#f0b90b]" : "text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
      <button
        type="button"
        title="Delete selected drawing"
        aria-label="Delete selected drawing"
        disabled={!canDelete}
        onClick={onDelete}
        className="grid h-7 w-7 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc] disabled:cursor-default disabled:opacity-40"
      >
        <Trash className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        title="Delete all drawings"
        aria-label="Delete all drawings"
        disabled={!canClear}
        onClick={onClear}
        className="grid h-7 w-7 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#f23645] disabled:cursor-default disabled:opacity-40"
      >
        <Eraser className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
