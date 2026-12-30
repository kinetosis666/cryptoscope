"use client";

import { useRef } from "react";
import { RIGHT_PANEL_KEYBOARD_STEP } from "@/lib/right-panel";

type PanelSplitterProps = {
  width: number;
  min: number;
  max: number;
  onWidth: (width: number) => void;
};

export function PanelSplitter({ width, min, max, onWidth }: PanelSplitterProps) {
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const stopDrag = (target: HTMLElement, pointerId: number) => {
    dragRef.current = null;
    document.body.style.removeProperty("user-select");
    document.body.style.removeProperty("cursor");
    if (target.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize market panel"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={`${width} pixels`}
      tabIndex={0}
      className="relative hidden w-1.5 shrink-0 cursor-col-resize touch-none bg-[#2a2e39] hover:bg-[#3d4454] focus-visible:bg-[#5b8def] focus-visible:outline-none lg:block"
      onPointerDown={(event) => {
        if (event.button !== 0 && event.pointerType === "mouse") {
          return;
        }
        event.preventDefault();
        dragRef.current = { startX: event.clientX, startWidth: width };
        event.currentTarget.setPointerCapture(event.pointerId);
        document.body.style.userSelect = "none";
        document.body.style.cursor = "col-resize";
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (!drag) {
          return;
        }
        onWidth(drag.startWidth + (drag.startX - event.clientX));
      }}
      onPointerUp={(event) => {
        stopDrag(event.currentTarget, event.pointerId);
      }}
      onPointerCancel={(event) => {
        stopDrag(event.currentTarget, event.pointerId);
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? RIGHT_PANEL_KEYBOARD_STEP * 2 : RIGHT_PANEL_KEYBOARD_STEP;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          onWidth(width + step);
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          onWidth(width - step);
          return;
        }
        if (event.key === "Home") {
          event.preventDefault();
          onWidth(min);
          return;
        }
        if (event.key === "End") {
          event.preventDefault();
          onWidth(max);
        }
      }}
    >
      <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#787b86]" />
    </div>
  );
}
