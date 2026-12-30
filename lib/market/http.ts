import {
  httpMarketError,
  invalidMarketError,
  isAbortError,
  networkMarketError,
  rateLimitMarketError,
} from "./errors";

export async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { signal, cache: "no-store" });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw error;
    }
    throw networkMarketError();
  }

  if (response.status === 429 || response.status === 418) {
    throw rateLimitMarketError(response.headers.get("Retry-After"));
  }
  if (!response.ok) {
    throw httpMarketError(response.status);
  }

  try {
    return await response.json();
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw error;
    }
    throw invalidMarketError();
  }
}

export async function fetchJsonWithFallback(
  primary: string,
  fallback: string,
  signal?: AbortSignal,
): Promise<unknown> {
  try {
    return await fetchJson(primary, signal);
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw error;
    }
    return fetchJson(fallback, signal);
  }
}
