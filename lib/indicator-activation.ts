import {
  defaultEnabledIndicators,
  INDICATOR_IDS,
  type IndicatorId,
} from "./indicator-engine";
import type { EnabledIndicators } from "./indicators";

export const INDICATOR_ACTIVATION_STORAGE_KEY = "cryptoscope.indicatorActivation.v1";

export function parseIndicatorActivation(raw: string | null): EnabledIndicators {
  const defaults = defaultEnabledIndicators();
  if (!raw) {
    return defaults;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return defaults;
    }
    const record = parsed as Record<string, unknown>;
    const enabled = { ...defaults };
    let sawValidId = false;
    for (const id of INDICATOR_IDS) {
      const value = record[id];
      if (typeof value === "boolean") {
        enabled[id] = value;
        sawValidId = true;
      }
    }
    return sawValidId ? enabled : defaults;
  } catch {
    return defaults;
  }
}

export function serializeIndicatorActivation(enabled: EnabledIndicators): string {
  const payload = {} as Record<IndicatorId, boolean>;
  for (const id of INDICATOR_IDS) {
    payload[id] = Boolean(enabled[id]);
  }
  return JSON.stringify(payload);
}
