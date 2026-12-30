export type MarketDataErrorKind = "network" | "http" | "invalid" | "api" | "rate-limit";

export class MarketDataError extends Error {
  readonly kind: MarketDataErrorKind;
  readonly status?: number;

  constructor(kind: MarketDataErrorKind, message: string, status?: number) {
    super(message);
    this.name = "MarketDataError";
    this.kind = kind;
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

export function formatMarketDataError(error: unknown, fallback: string): string {
  if (error instanceof MarketDataError) {
    return error.message;
  }
  if (isAbortError(error)) {
    return fallback;
  }
  if (error instanceof TypeError) {
    return "Network error while loading market data. Check the connection and retry.";
  }
  if (error instanceof SyntaxError) {
    return "Exchange returned an invalid response.";
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function networkMarketError(): MarketDataError {
  return new MarketDataError(
    "network",
    "Network error while loading market data. Check the connection and retry.",
  );
}

export function httpMarketError(status: number): MarketDataError {
  return new MarketDataError("http", `Market data request failed (${status}).`, status);
}

export function invalidMarketError(message = "Exchange returned an invalid response."): MarketDataError {
  return new MarketDataError("invalid", message);
}

export function apiMarketError(message: string): MarketDataError {
  return new MarketDataError("api", message);
}

export function rateLimitMarketError(retryAfter?: string | null): MarketDataError {
  return new MarketDataError(
    "rate-limit",
    retryAfter
      ? `Rate limit reached. Retry after ${retryAfter}s.`
      : "Rate limit reached. Please wait and retry.",
  );
}
