import {
  NEWS_FETCH_TIMEOUT_MS,
  NEWS_MAX_FEED_BYTES,
  NEWS_SOURCES,
  looksLikeFeedDocument,
  mergeNewsResults,
  newsBackoffMs,
  parseRetryAfterMs,
  parseRssItems,
  resolveNewsRefreshMs,
  sanitizeNewsUrl,
  type NewsItem,
  type NewsSnapshot,
  type NewsSource,
  type NewsSourceId,
} from "./news";

const NEWS_USER_AGENT = "CryptoScope/1.0 (official SEC and Federal Reserve headline links)";

type SourceCache = {
  items: NewsItem[];
  fetchedAt: number;
  expiresAt: number;
  retryAt: number;
  failures: number;
  lastError: string | null;
};

const sourceCaches = new Map<NewsSourceId, SourceCache>();
let lastUpdatedAt = 0;

export type NewsFetch = (input: string, init?: RequestInit) => Promise<Response>;

export function resetNewsCache(): void {
  sourceCaches.clear();
  lastUpdatedAt = 0;
}

function refreshMs(): number {
  return resolveNewsRefreshMs(process.env.NEWS_REFRESH_MS ?? process.env.NEXT_PUBLIC_NEWS_REFRESH_MS);
}

function sourceError(source: NewsSource, message: string): string {
  return `${source.name}: ${message}`;
}

async function readLimitedText(response: Response): Promise<string> {
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > NEWS_MAX_FEED_BYTES) {
    throw new Error("feed exceeded the size limit");
  }
  return new TextDecoder("utf-8").decode(buffer);
}

type FeedFetchResult = {
  items: NewsItem[];
  error: string | null;
  retryAfterMs: number | null;
};

async function fetchSourceFeed(
  source: NewsSource,
  fetchImpl: NewsFetch,
  timeoutMs: number,
  now: number,
): Promise<FeedFetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(source.feedUrl, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: controller.signal,
      headers: {
        Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1",
        "User-Agent": NEWS_USER_AGENT,
      },
    });
    const finalUrl = response.url || source.feedUrl;
    if (!sanitizeNewsUrl(finalUrl, source.feedHosts)) {
      return { items: [], error: sourceError(source, "feed redirected to an untrusted host."), retryAfterMs: null };
    }
    if (response.status === 429) {
      return {
        items: [],
        error: sourceError(source, "feed is rate-limited."),
        retryAfterMs: parseRetryAfterMs(response.headers.get("Retry-After"), now),
      };
    }
    if (!response.ok) {
      return {
        items: [],
        error: sourceError(source, `feed returned HTTP ${response.status}.`),
        retryAfterMs: parseRetryAfterMs(response.headers.get("Retry-After"), now),
      };
    }
    const xml = await readLimitedText(response);
    if (!looksLikeFeedDocument(xml)) {
      return { items: [], error: sourceError(source, "feed returned an unexpected document."), retryAfterMs: null };
    }
    const items = parseRssItems(xml, source);
    if (items.length === 0) {
      return { items: [], error: sourceError(source, "feed contained no usable headlines."), retryAfterMs: null };
    }
    return { items, error: null, retryAfterMs: null };
  } catch (error) {
    if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
      return { items: [], error: sourceError(source, "feed timed out."), retryAfterMs: null };
    }
    return { items: [], error: sourceError(source, "feed could not be loaded."), retryAfterMs: null };
  } finally {
    clearTimeout(timer);
  }
}

function snapshotFromCaches(now: number, ttl: number, stale: boolean): NewsSnapshot {
  const results = NEWS_SOURCES.map((source) => {
    const cached = sourceCaches.get(source.id);
    return {
      source,
      items: cached?.items ?? [],
      error: cached?.lastError ?? (cached ? null : sourceError(source, "feed has not been loaded.")),
    };
  });
  const snapshot = mergeNewsResults(results, lastUpdatedAt || now, ttl);
  return { ...snapshot, stale };
}

export async function loadNews(options?: {
  fetchImpl?: NewsFetch;
  now?: number;
  timeoutMs?: number;
  bypassCache?: boolean;
}): Promise<NewsSnapshot> {
  const now = options?.now ?? Date.now();
  const ttl = refreshMs();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? NEWS_FETCH_TIMEOUT_MS;
  const bypassCache = Boolean(options?.bypassCache);

  let fetchedAny = false;
  let usedRetained = false;

  await Promise.all(
    NEWS_SOURCES.map(async (source) => {
      const cached = sourceCaches.get(source.id);
      if (!bypassCache && cached && cached.retryAt > now) {
        if (cached.items.length > 0) {
          usedRetained = true;
        }
        return;
      }
      if (!bypassCache && cached && cached.expiresAt > now && cached.lastError === null) {
        return;
      }

      fetchedAny = true;
      const result = await fetchSourceFeed(source, fetchImpl, timeoutMs, now);
      if (result.error === null) {
        sourceCaches.set(source.id, {
          items: result.items,
          fetchedAt: now,
          expiresAt: now + ttl,
          retryAt: 0,
          failures: 0,
          lastError: null,
        });
        return;
      }

      const failures = (cached?.failures ?? 0) + 1;
      const retained = cached?.items ?? [];
      if (retained.length > 0) {
        usedRetained = true;
      }
      sourceCaches.set(source.id, {
        items: retained,
        fetchedAt: cached?.fetchedAt ?? 0,
        expiresAt: cached?.expiresAt ?? 0,
        retryAt: now + newsBackoffMs(failures, result.retryAfterMs),
        failures,
        lastError: result.error,
      });
    }),
  );

  if (fetchedAny) {
    lastUpdatedAt = now;
  }
  const snapshot = snapshotFromCaches(now, ttl, usedRetained);
  if (snapshot.items.length === 0 && usedRetained) {
    return {
      ...snapshot,
      stale: true,
      error: snapshot.error ?? "Official announcements could not be refreshed.",
    };
  }
  return snapshot;
}
