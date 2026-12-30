export const NEWS_REFRESH_MS = 5 * 60 * 1000;
export const NEWS_FETCH_TIMEOUT_MS = 8_000;
export const NEWS_MAX_FEED_BYTES = 1_500_000;
export const NEWS_MAX_ITEMS_PER_FEED = 40;
export const NEWS_MAX_ITEMS = 80;
export const NEWS_MAX_TITLE_LENGTH = 240;
export const NEWS_MAX_URL_LENGTH = 2_048;
export const NEWS_MIN_BACKOFF_MS = 30_000;
export const NEWS_MAX_BACKOFF_MS = 15 * 60 * 1000;
export const NEWS_MAX_RETRY_AFTER_MS = 60 * 60 * 1000;

export type NewsSourceId = "sec" | "federalreserve";

export type NewsSource = {
  id: NewsSourceId;
  name: string;
  feedUrl: string;
  feedHosts: readonly string[];
  articleHosts: readonly string[];
};

export type NewsItem = {
  id: string;
  title: string;
  sourceId: NewsSourceId;
  sourceName: string;
  publishedAt: number | null;
  url: string;
  category: string | null;
};

export type NewsSourceStatus = {
  id: NewsSourceId;
  name: string;
  ok: boolean;
  itemCount: number;
  error: string | null;
};

export type NewsSnapshot = {
  items: NewsItem[];
  sources: NewsSourceStatus[];
  categories: string[];
  updatedAt: number;
  stale: boolean;
  refreshMs: number;
  error: string | null;
};

export type NewsFilter = {
  query?: string;
  sourceId?: NewsSourceId | "all";
  category?: string | "all";
};

export const NEWS_SOURCES: readonly NewsSource[] = [
  {
    id: "sec",
    name: "SEC",
    feedUrl: "https://www.sec.gov/news/pressreleases.rss",
    feedHosts: ["www.sec.gov", "sec.gov"],
    articleHosts: ["www.sec.gov", "sec.gov"],
  },
  {
    id: "federalreserve",
    name: "Federal Reserve Board",
    feedUrl: "https://www.federalreserve.gov/feeds/press_all.xml",
    feedHosts: ["www.federalreserve.gov", "federalreserve.gov"],
    articleHosts: ["www.federalreserve.gov", "federalreserve.gov"],
  },
];

const TRACKING_PARAM = /^(utm_|mc_|fbclid$|gclid$)/i;

export function resolveNewsRefreshMs(raw?: string | null): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return NEWS_REFRESH_MS;
  }
  return Math.min(Math.max(Math.round(parsed), 60_000), 60 * 60 * 1000);
}

export function newsSourceById(id: string): NewsSource | undefined {
  return NEWS_SOURCES.find((source) => source.id === id);
}

export function stripBom(value: string): string {
  return value.charCodeAt(0) === 0xfeff ? value.slice(1) : value;
}

export function unwrapXmlText(value: string): string {
  const trimmed = value.trim();
  const cdata = trimmed.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
  return (cdata?.[1] ?? trimmed).trim();
}

export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeCodePoint(Number(dec)))
    .replace(/&amp;/gi, "&");
}

function safeCodePoint(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
    return "";
  }
  try {
    return String.fromCodePoint(code);
  } catch {
    return "";
  }
}

export function stripMarkup(value: string): string {
  return value.replace(/<[^>]*>/g, " ");
}

export function sanitizeNewsText(value: string, maxLength = NEWS_MAX_TITLE_LENGTH): string {
  const decoded = decodeXmlEntities(unwrapXmlText(value));
  const plain = decodeXmlEntities(stripMarkup(decoded)).replace(/\s+/g, " ").trim();
  if (plain.length <= maxLength) {
    return plain;
  }
  return `${plain.slice(0, maxLength - 1).trimEnd()}…`;
}

export function isAllowedHttpsUrl(raw: string, allowedHosts: readonly string[]): boolean {
  return sanitizeNewsUrl(raw, allowedHosts) !== null;
}

export function sanitizeNewsUrl(raw: string, allowedHosts: readonly string[]): string | null {
  const candidate = decodeXmlEntities(unwrapXmlText(raw)).trim();
  if (!candidate || candidate.length > NEWS_MAX_URL_LENGTH) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!allowedHosts.includes(host)) {
    return null;
  }
  if (parsed.port && parsed.port !== "443") {
    return null;
  }
  return parsed.toString();
}

export function canonicalizeNewsUrl(url: string): string {
  const parsed = new URL(url);
  parsed.hash = "";
  parsed.hostname = parsed.hostname.toLowerCase();
  const kept = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!TRACKING_PARAM.test(key)) {
      kept.append(key, value);
    }
  }
  parsed.search = kept.toString();
  if (parsed.pathname.length > 1) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }
  return parsed.toString();
}

export function normalizeNewsTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function parseNewsDate(value: string | null): number | null {
  if (!value) {
    return null;
  }
  const parsed = Date.parse(sanitizeNewsText(value, 80));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseRetryAfterMs(header: string | null, now: number): number | null {
  if (!header) {
    return null;
  }
  const trimmed = header.trim();
  if (!trimmed) {
    return null;
  }
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds) || seconds < 0) {
      return null;
    }
    return Math.min(Math.round(seconds * 1000), NEWS_MAX_RETRY_AFTER_MS);
  }
  const date = Date.parse(trimmed);
  if (!Number.isFinite(date)) {
    return null;
  }
  return Math.min(Math.max(date - now, 0), NEWS_MAX_RETRY_AFTER_MS);
}

export function newsBackoffMs(failures: number, retryAfterMs: number | null): number {
  if (retryAfterMs !== null) {
    return Math.min(Math.max(retryAfterMs, 0), NEWS_MAX_RETRY_AFTER_MS);
  }
  const exponent = Math.max(failures - 1, 0);
  return Math.min(NEWS_MAX_BACKOFF_MS, NEWS_MIN_BACKOFF_MS * 2 ** exponent);
}

function extractTag(block: string, tag: string): string | null {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  const match = block.match(pattern);
  return match ? unwrapXmlText(match[1] ?? "") : null;
}

function extractAttr(block: string, tag: string, attr: string): string | null {
  const pattern = new RegExp(`<${tag}\\b[^>]*\\b${attr}\\s*=\\s*("([^"]*)"|'([^']*)')[^>]*/?>`, "i");
  const match = block.match(pattern);
  return match ? unwrapXmlText(match[2] ?? match[3] ?? "") : null;
}

function extractPermalinkGuid(block: string): string | null {
  const match = block.match(/<guid\b([^>]*)>([\s\S]*?)<\/guid>/i);
  if (!match) {
    return extractTag(block, "id");
  }
  if (/\bisPermaLink\s*=\s*("false"|'false')/i.test(match[1] ?? "")) {
    return null;
  }
  return unwrapXmlText(match[2] ?? "");
}

function extractCategories(block: string): string[] {
  const categories: string[] = [];
  const pattern = /<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi;
  let match = pattern.exec(block);
  while (match) {
    const label = sanitizeNewsText(match[1] ?? "", 60);
    if (label && !categories.includes(label)) {
      categories.push(label);
    }
    match = pattern.exec(block);
  }
  return categories;
}

function extractItemBlocks(xml: string): string[] {
  const items: string[] = [];
  const rssPattern = /<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi;
  let match = rssPattern.exec(xml);
  while (match) {
    items.push(match[0]);
    match = rssPattern.exec(xml);
  }
  if (items.length > 0) {
    return items;
  }
  const atomPattern = /<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi;
  match = atomPattern.exec(xml);
  while (match) {
    items.push(match[0]);
    match = atomPattern.exec(xml);
  }
  return items;
}

export function looksLikeFeedDocument(xml: string): boolean {
  const document = stripBom(xml);
  return /<(rss|feed|rdf:RDF)\b/i.test(document) || /<item[\s>]/i.test(document) || /<entry[\s>]/i.test(document);
}

export function parseRssItems(xml: string, source: NewsSource): NewsItem[] {
  const document = stripBom(xml);
  if (!looksLikeFeedDocument(document)) {
    return [];
  }
  const items: NewsItem[] = [];
  for (const block of extractItemBlocks(document).slice(0, NEWS_MAX_ITEMS_PER_FEED)) {
    const title = sanitizeNewsText(extractTag(block, "title") ?? "");
    const rawLink =
      extractTag(block, "link") || extractAttr(block, "link", "href") || extractPermalinkGuid(block);
    const url = rawLink ? sanitizeNewsUrl(rawLink, source.articleHosts) : null;
    if (!title || !url) {
      continue;
    }
    const publishedAt = parseNewsDate(
      extractTag(block, "pubDate") ||
        extractTag(block, "published") ||
        extractTag(block, "updated") ||
        extractTag(block, "dc:date"),
    );
    const categories = extractCategories(block);
    const canonical = canonicalizeNewsUrl(url);
    items.push({
      id: `${source.id}:${canonical}`,
      title,
      sourceId: source.id,
      sourceName: source.name,
      publishedAt,
      url: canonical,
      category: categories[0] ?? null,
    });
  }
  return items;
}

export function sortNewsItems(items: readonly NewsItem[]): NewsItem[] {
  return [...items].sort((left, right) => {
    const leftTime = left.publishedAt ?? 0;
    const rightTime = right.publishedAt ?? 0;
    if (leftTime !== rightTime) {
      return rightTime - leftTime;
    }
    return left.title.localeCompare(right.title);
  });
}

export function dedupeNewsItems(items: readonly NewsItem[]): NewsItem[] {
  const byUrl = new Map<string, NewsItem>();
  const byTitle = new Map<string, NewsItem>();
  const kept: NewsItem[] = [];

  for (const item of sortNewsItems(items)) {
    const urlKey = canonicalizeNewsUrl(item.url);
    const titleKey = normalizeNewsTitle(item.title);
    if (byUrl.has(urlKey) || (titleKey && byTitle.has(titleKey))) {
      continue;
    }
    byUrl.set(urlKey, item);
    if (titleKey) {
      byTitle.set(titleKey, item);
    }
    kept.push(item);
  }

  return kept.slice(0, NEWS_MAX_ITEMS);
}

export function collectNewsCategories(items: readonly NewsItem[]): string[] {
  return [...new Set(items.map((item) => item.category).filter((value): value is string => Boolean(value)))].sort(
    (left, right) => left.localeCompare(right),
  );
}

export function filterNewsItems(items: readonly NewsItem[], filter: NewsFilter = {}): NewsItem[] {
  const query = filter.query?.trim().toLowerCase() ?? "";
  const sourceId = filter.sourceId ?? "all";
  const category = filter.category ?? "all";

  return items.filter((item) => {
    if (sourceId !== "all" && item.sourceId !== sourceId) {
      return false;
    }
    if (category !== "all" && item.category !== category) {
      return false;
    }
    if (!query) {
      return true;
    }
    const haystack = `${item.title} ${item.sourceName} ${item.category ?? ""}`.toLowerCase();
    return haystack.includes(query);
  });
}

export function mergeNewsResults(
  results: Array<{ source: NewsSource; items: NewsItem[]; error: string | null }>,
  updatedAt: number,
  refreshMs: number,
): NewsSnapshot {
  const sources: NewsSourceStatus[] = results.map((result) => ({
    id: result.source.id,
    name: result.source.name,
    ok: result.error === null,
    itemCount: result.items.length,
    error: result.error,
  }));
  const items = dedupeNewsItems(results.flatMap((result) => result.items));
  const failed = sources.filter((source) => !source.ok);
  let error: string | null = null;
  if (failed.length === sources.length) {
    error = failed.map((source) => source.error).filter(Boolean).join(" ") || "Official announcements are unavailable.";
  } else if (failed.length > 0) {
    error = failed.map((source) => source.error).filter(Boolean).join(" ");
  } else if (items.length === 0) {
    error = "No headlines are available from the configured feeds.";
  }

  return {
    items,
    sources,
    categories: collectNewsCategories(items),
    updatedAt,
    stale: false,
    refreshMs,
    error,
  };
}
