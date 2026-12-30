"use client";

import { useSyncExternalStore } from "react";
import { toggleIndicatorEnabled } from "@/lib/indicator-catalog";
import type { IndicatorId } from "@/lib/indicator-engine";
import {
  INDICATOR_ACTIVATION_STORAGE_KEY,
  parseIndicatorActivation,
  serializeIndicatorActivation,
} from "@/lib/indicator-activation";
import { DEFAULT_ENABLED_INDICATORS, type EnabledIndicators } from "@/lib/indicators";

const listeners = new Set<() => void>();
let memory: EnabledIndicators = DEFAULT_ENABLED_INDICATORS;
let hydrated = false;

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function readStorage(): EnabledIndicators {
  if (typeof window === "undefined") {
    return DEFAULT_ENABLED_INDICATORS;
  }
  return parseIndicatorActivation(window.localStorage.getItem(INDICATOR_ACTIVATION_STORAGE_KEY));
}

function hydrate() {
  if (hydrated || typeof window === "undefined") {
    return;
  }
  memory = readStorage();
  hydrated = true;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): EnabledIndicators {
  hydrate();
  return memory;
}

function getServerSnapshot(): EnabledIndicators {
  return DEFAULT_ENABLED_INDICATORS;
}

function writeActivation(enabled: EnabledIndicators) {
  memory = enabled;
  hydrated = true;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(
      INDICATOR_ACTIVATION_STORAGE_KEY,
      serializeIndicatorActivation(enabled),
    );
  }
  emit();
}

export function useIndicatorActivation() {
  const enabledIndicators = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    enabledIndicators,
    toggle(id: IndicatorId) {
      writeActivation(toggleIndicatorEnabled(enabledIndicators, id));
    },
  };
}
