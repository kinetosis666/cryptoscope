export const CHART_TICK_MARK = {
  Year: 0,
  Month: 1,
  DayOfMonth: 2,
  Time: 3,
  TimeWithSeconds: 4,
} as const;

export type ChartTickMarkType = (typeof CHART_TICK_MARK)[keyof typeof CHART_TICK_MARK];

export type ChartTimeFormatOptions = {
  timeZone?: string;
  timeframe?: string;
  locale?: string;
};

export function resolveLocalTimeZone(): string {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return timeZone && timeZone.length > 0 ? timeZone : "UTC";
}

export function chartTimeToUnixSeconds(time: unknown): number | null {
  if (typeof time === "number" && Number.isFinite(time)) {
    return time;
  }
  if (typeof time === "string" && /^\d+$/.test(time)) {
    const parsed = Number(time);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (time && typeof time === "object" && "timestamp" in time) {
    const timestamp = (time as { timestamp?: unknown }).timestamp;
    return typeof timestamp === "number" && Number.isFinite(timestamp) ? timestamp : null;
  }
  return null;
}

function isDailyTimeframe(timeframe: string | undefined): boolean {
  return timeframe === "1D" || timeframe === "1d";
}

function formatUtcDate(
  unixSeconds: number,
  locale: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
    new Date(unixSeconds * 1000),
  );
}

function formatZoned(
  unixSeconds: number,
  locale: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    timeZone,
    hourCycle: options.hour ? "h23" : options.hourCycle,
  }).format(new Date(unixSeconds * 1000));
}

export function formatChartTickMark(
  time: unknown,
  tickMarkType: number,
  locale: string,
  options: ChartTimeFormatOptions = {},
): string | null {
  const unixSeconds = chartTimeToUnixSeconds(time);
  if (unixSeconds === null) {
    return null;
  }

  const resolvedLocale = locale || options.locale || "en-US";
  const timeZone = options.timeZone || resolveLocalTimeZone();
  const daily = isDailyTimeframe(options.timeframe);

  if (daily) {
    if (tickMarkType === CHART_TICK_MARK.Year) {
      return formatUtcDate(unixSeconds, resolvedLocale, { year: "numeric" });
    }
    if (tickMarkType === CHART_TICK_MARK.Month) {
      return formatUtcDate(unixSeconds, resolvedLocale, { month: "short" });
    }
    return formatUtcDate(unixSeconds, resolvedLocale, { day: "numeric" });
  }

  if (tickMarkType === CHART_TICK_MARK.Year) {
    return formatZoned(unixSeconds, resolvedLocale, timeZone, { year: "numeric" });
  }

  if (tickMarkType === CHART_TICK_MARK.Month) {
    return formatZoned(unixSeconds, resolvedLocale, timeZone, { month: "short" });
  }
  if (tickMarkType === CHART_TICK_MARK.DayOfMonth) {
    return formatZoned(unixSeconds, resolvedLocale, timeZone, { day: "numeric" });
  }
  if (tickMarkType === CHART_TICK_MARK.TimeWithSeconds) {
    return formatZoned(unixSeconds, resolvedLocale, timeZone, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  }

  return formatZoned(unixSeconds, resolvedLocale, timeZone, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function formatChartCrosshairTime(
  time: unknown,
  options: ChartTimeFormatOptions = {},
): string | null {
  const unixSeconds = chartTimeToUnixSeconds(time);
  if (unixSeconds === null) {
    return null;
  }

  const locale = options.locale || "en-US";
  if (isDailyTimeframe(options.timeframe)) {
    return formatUtcDate(unixSeconds, locale, {
      year: "numeric",
      month: "short",
      day: "2-digit",
    });
  }

  return formatZoned(unixSeconds, locale, options.timeZone || resolveLocalTimeZone(), {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
