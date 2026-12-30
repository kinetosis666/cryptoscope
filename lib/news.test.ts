import assert from "node:assert/strict";
import test from "node:test";
import {
  NEWS_SOURCES,
  canonicalizeNewsUrl,
  dedupeNewsItems,
  filterNewsItems,
  mergeNewsResults,
  newsBackoffMs,
  parseRetryAfterMs,
  parseRssItems,
  sanitizeNewsText,
  sanitizeNewsUrl,
  sortNewsItems,
  type NewsItem,
  type NewsSource,
} from "./news.ts";
import { loadNews, resetNewsCache, type NewsFetch } from "./news-load.ts";

const sec = NEWS_SOURCES.find((source) => source.id === "sec") as NewsSource;
const federalReserve = NEWS_SOURCES.find((source) => source.id === "federalreserve") as NewsSource;

const SEC_FEED = `<?xml version="1.0" encoding="utf-8"?>
<rss xmlns:dc="http://purl.org/dc/elements/1.1/" version="2.0" xml:base="https://www.sec.gov/">
  <channel>
    <title>Press Releases</title>
    <item>
      <title>    SEC Charges Example Markets in Fraud Scheme
</title>
      <link>https://www.sec.gov/newsroom/press-releases/2026-137-example</link>
      <description>The Securities and Exchange Commission today charged Example Markets. Article body must stay unused.</description>
      <pubDate>Mon, 21 Dec 2026 11:52:41 -0500</pubDate>
      <guid isPermaLink="false">fa667f8a-416c-4ba2-9a02-1f0ab26c5cf9</guid>
    </item>
    <item>
      <title>SEC Rescinds Regulation NMS Rules 611 and 610(e)</title>
      <link>https://www.sec.gov/newsroom/press-releases/2026-136-example</link>
      <pubDate>Fri, 18 Dec 2026 16:12:39 -0500</pubDate>
      <guid isPermaLink="false">cd140cd6-892c-42f4-bf5c-c23a41c2ab9f</guid>
    </item>
    <item>
      <title>Unsafe script link</title>
      <link>javascript:alert(1)</link>
      <pubDate>Wed, 30 Dec 2026 19:00:00 +0000</pubDate>
    </item>
    <item>
      <title>Off-host original link</title>
      <link>https://evil.example/phish</link>
      <pubDate>Wed, 30 Dec 2026 18:00:00 +0000</pubDate>
    </item>
    <item>
      <title>UUID guid is not an original link</title>
      <guid isPermaLink="false">11111111-2222-3333-4444-555555555555</guid>
      <pubDate>Wed, 30 Dec 2026 17:00:00 +0000</pubDate>
    </item>
    <item>
      <title>Headline without a usable timestamp</title>
      <link>https://www.sec.gov/newsroom/press-releases/2026-100-undated</link>
      <pubDate>not-a-date</pubDate>
    </item>
  </channel>
</rss>`;

const FED_FEED = `\uFEFF<?xml version="1.0" encoding="utf-8" ?>
<rss version="2.0">
  <channel>
    <title>FRB: Press Release - All Releases</title>
    <item>
      <title>Minutes of the Federal Open Market Committee, December 8-9, 2026</title>
      <link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/monetary20261230a.htm]]></link>
      <guid><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/monetary20261230a.htm]]></guid>
      <description><![CDATA[Minutes of the Federal Open Market Committee, December 8-9, 2026]]></description>
      <category>Monetary Policy</category>
      <pubDate><![CDATA[Wed, 30 Dec 2026 19:00:00 GMT]]></pubDate>
    </item>
    <item>
      <title>SEC Charges Example Markets in Fraud Scheme</title>
      <link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/duplicate-title.htm]]></link>
      <category>Enforcement Actions</category>
      <pubDate><![CDATA[Tue, 29 Dec 2026 19:00:00 GMT]]></pubDate>
    </item>
    <item>
      <title>Agencies release annual asset-size thresholds</title>
      <link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/bcreg20261229a.htm?utm_source=rss]]></link>
      <category>Banking and Consumer Regulatory Policy</category>
      <pubDate><![CDATA[Tue, 29 Dec 2026 18:00:00 GMT]]></pubDate>
    </item>
    <item>
      <title>HTTP original link</title>
      <link><![CDATA[http://www.federalreserve.gov/newsevents/pressreleases/insecure.htm]]></link>
      <pubDate><![CDATA[Mon, 28 Dec 2026 19:00:00 GMT]]></pubDate>
    </item>
  </channel>
</rss>`;

const EMPTY_FEED = `<?xml version="1.0"?><rss version="2.0"><channel><title>Empty</title></channel></rss>`;

function xmlResponse(
  body: string,
  status = 200,
  url?: string,
  headers?: Record<string, string>,
): Response {
  const response = new Response(body, {
    status,
    headers: { "Content-Type": "application/rss+xml; charset=utf-8", ...headers },
  });
  if (url) {
    Object.defineProperty(response, "url", { value: url });
  }
  return response;
}

test("active news sources are limited to SEC and the Federal Reserve Board", () => {
  assert.deepEqual(
    NEWS_SOURCES.map((source) => source.id),
    ["sec", "federalreserve"],
  );
  assert.equal(
    NEWS_SOURCES.some((source) => /coindesk|cointelegraph/i.test(`${source.id} ${source.feedUrl} ${source.name}`)),
    false,
  );
});

test("sanitizeNewsText strips markup, decodes entities, and drops article HTML", () => {
  assert.equal(sanitizeNewsText("<b>Fed&#8217;s</b> path &amp; ETFs"), "Fed’s path & ETFs");
  assert.equal(sanitizeNewsText("<script>alert(1)</script>Headline"), "alert(1) Headline");
});

test("sanitizeNewsUrl accepts allowlisted https article links and rejects unsafe URLs", () => {
  assert.equal(
    sanitizeNewsUrl("https://www.sec.gov/newsroom/press-releases/2026-137-example?utm_source=rss", sec.articleHosts),
    "https://www.sec.gov/newsroom/press-releases/2026-137-example?utm_source=rss",
  );
  assert.equal(sanitizeNewsUrl("javascript:alert(1)", sec.articleHosts), null);
  assert.equal(sanitizeNewsUrl("http://www.sec.gov/newsroom/press-releases/2026-137-example", sec.articleHosts), null);
  assert.equal(sanitizeNewsUrl("https://evil.example/phish", sec.articleHosts), null);
  assert.equal(sanitizeNewsUrl("https://user:pass@www.sec.gov/newsroom/press-releases/example", sec.articleHosts), null);
  assert.equal(
    sanitizeNewsUrl("https://www.coindesk.com/markets/example", sec.articleHosts),
    null,
  );
  assert.equal(
    canonicalizeNewsUrl("https://www.federalreserve.gov/newsevents/pressreleases/bcreg20261229a.htm/?utm_source=rss#top"),
    "https://www.federalreserve.gov/newsevents/pressreleases/bcreg20261229a.htm",
  );
});

test("parseRssItems reads the SEC feed and keeps title, source, time, and original link only", () => {
  const items = parseRssItems(SEC_FEED, sec);
  assert.equal(items.length, 3);
  assert.equal(items[0]?.title, "SEC Charges Example Markets in Fraud Scheme");
  assert.equal(items[0]?.sourceId, "sec");
  assert.equal(items[0]?.sourceName, "SEC");
  assert.equal(items[0]?.url, "https://www.sec.gov/newsroom/press-releases/2026-137-example");
  assert.equal(items[0]?.publishedAt, Date.parse("Mon, 21 Dec 2026 11:52:41 -0500"));
  assert.equal("description" in (items[0] ?? {}), false);
  assert.equal(JSON.stringify(items).includes("Article body"), false);
  assert.equal(items.some((item) => item.title === "Unsafe script link"), false);
  assert.equal(items.some((item) => item.title === "Off-host original link"), false);
  assert.equal(items.some((item) => item.title === "UUID guid is not an original link"), false);
  assert.equal(items[2]?.publishedAt, null);
});

test("parseRssItems reads the Federal Reserve feed, including BOM, CDATA, and categories", () => {
  const items = parseRssItems(FED_FEED, federalReserve);
  assert.equal(items.length, 3);
  assert.equal(items[0]?.title, "Minutes of the Federal Open Market Committee, December 8-9, 2026");
  assert.equal(items[0]?.sourceName, "Federal Reserve Board");
  assert.equal(items[0]?.category, "Monetary Policy");
  assert.equal(items[0]?.url, "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261230a.htm");
  assert.equal(items[0]?.publishedAt, Date.parse("Wed, 30 Dec 2026 19:00:00 GMT"));
  assert.equal(items[2]?.url, "https://www.federalreserve.gov/newsevents/pressreleases/bcreg20261229a.htm");
  assert.equal(items.some((item) => item.title === "HTTP original link"), false);
  assert.equal(JSON.stringify(items).includes("<![CDATA["), false);
});

test("sortNewsItems orders newest headlines first", () => {
  const items = sortNewsItems([...parseRssItems(SEC_FEED, sec), ...parseRssItems(FED_FEED, federalReserve)]);
  assert.equal(items[0]?.title, "Minutes of the Federal Open Market Committee, December 8-9, 2026");
  assert.equal(items.at(-1)?.title, "Headline without a usable timestamp");
});

test("dedupeNewsItems removes matching URLs and obvious duplicate titles", () => {
  const duplicateUrl: NewsItem = {
    id: "sec:dup",
    title: "Different headline",
    sourceId: "sec",
    sourceName: "SEC",
    publishedAt: Date.parse("Wed, 30 Dec 2026 15:00:00 +0000"),
    url: "https://www.sec.gov/newsroom/press-releases/2026-137-example?utm_source=other",
    category: null,
  };
  const items = dedupeNewsItems([
    ...parseRssItems(SEC_FEED, sec),
    ...parseRssItems(FED_FEED, federalReserve),
    duplicateUrl,
  ]);
  assert.equal(items.filter((item) => item.title.includes("SEC Charges Example Markets")).length, 1);
  assert.equal(items.filter((item) => item.url.includes("2026-137-example")).length, 1);
  assert.equal(items[0]?.url, "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261230a.htm");
});

test("filterNewsItems searches titles and sources and filters RSS categories", () => {
  const items = dedupeNewsItems([...parseRssItems(SEC_FEED, sec), ...parseRssItems(FED_FEED, federalReserve)]);
  assert.equal(filterNewsItems(items, { query: "Open Market" }).length, 1);
  assert.equal(filterNewsItems(items, { sourceId: "sec" }).every((item) => item.sourceId === "sec"), true);
  assert.equal(filterNewsItems(items, { query: "Federal Reserve Board" }).every((item) => item.sourceId === "federalreserve"), true);
  assert.equal(filterNewsItems(items, { category: "Monetary Policy" }).every((item) => item.category === "Monetary Policy"), true);
  assert.equal(filterNewsItems(items, { query: "no-such-headline" }).length, 0);
});

test("parseRetryAfterMs reads delay seconds and HTTP dates", () => {
  assert.equal(parseRetryAfterMs("90", 1_000), 90_000);
  assert.equal(parseRetryAfterMs("Wed, 30 Dec 2026 19:01:00 GMT", Date.parse("Wed, 30 Dec 2026 19:00:00 GMT")), 60_000);
  assert.equal(parseRetryAfterMs("not-a-retry", 1_000), null);
  assert.equal(newsBackoffMs(1, 90_000), 90_000);
  assert.equal(newsBackoffMs(1, null), 30_000);
  assert.equal(newsBackoffMs(3, null), 120_000);
});

test("mergeNewsResults keeps remaining headlines when one feed fails", () => {
  const snapshot = mergeNewsResults(
    [
      { source: sec, items: [], error: "SEC: feed is rate-limited." },
      { source: federalReserve, items: parseRssItems(FED_FEED, federalReserve), error: null },
    ],
    1,
    300000,
  );
  assert.equal(snapshot.items.length > 0, true);
  assert.equal(snapshot.sources[0]?.ok, false);
  assert.equal(snapshot.sources[0]?.name, "SEC");
  assert.equal(snapshot.error, "SEC: feed is rate-limited.");
});

test("mergeNewsResults reports an empty result without inventing items", () => {
  const snapshot = mergeNewsResults(
    [
      { source: sec, items: [], error: null },
      { source: federalReserve, items: [], error: null },
    ],
    1,
    300000,
  );
  assert.deepEqual(snapshot.items, []);
  assert.equal(snapshot.error, "No headlines are available from the configured feeds.");
});

test("loadNews merges official feeds, caches sources separately, and ignores unpublished publishers", async () => {
  resetNewsCache();
  const requested: string[] = [];
  const fetchImpl: NewsFetch = async (input) => {
    requested.push(input);
    if (input.includes("sec.gov")) {
      return xmlResponse(SEC_FEED, 200, input);
    }
    return xmlResponse(FED_FEED, 200, input);
  };

  const first = await loadNews({ fetchImpl, now: 1_000, bypassCache: true });
  assert.equal(first.items.length > 0, true);
  assert.equal(first.sources.every((source) => source.ok), true);
  assert.equal(first.items.some((item) => item.sourceName === "SEC"), true);
  assert.equal(first.items.some((item) => item.sourceName === "Federal Reserve Board"), true);
  assert.equal(requested.some((url) => /coindesk|cointelegraph/i.test(url)), false);
  assert.deepEqual(requested.sort(), [
    "https://www.federalreserve.gov/feeds/press_all.xml",
    "https://www.sec.gov/news/pressreleases.rss",
  ]);

  const cached = await loadNews({ fetchImpl, now: 1_500 });
  assert.equal(cached.updatedAt, first.updatedAt);
  assert.equal(requested.length, 2);

  resetNewsCache();
});

test("loadNews keeps a successful source cache when the other feed is rate-limited", async () => {
  resetNewsCache();
  let secCalls = 0;
  const fetchImpl: NewsFetch = async (input) => {
    if (input.includes("sec.gov")) {
      secCalls += 1;
      if (secCalls === 1) {
        return xmlResponse(SEC_FEED, 200, input);
      }
      return xmlResponse("rate limited", 429, input, { "Retry-After": "90" });
    }
    return xmlResponse(FED_FEED, 200, input);
  };

  const first = await loadNews({ fetchImpl, now: 1_000, bypassCache: true });
  assert.equal(first.sources.find((source) => source.id === "sec")?.ok, true);
  const secCount = first.items.filter((item) => item.sourceId === "sec").length;
  assert.equal(secCount > 0, true);

  const second = await loadNews({ fetchImpl, now: 1_000 + 5 * 60 * 1000 + 1 });
  assert.equal(second.items.filter((item) => item.sourceId === "sec").length, secCount);
  assert.equal(second.sources.find((source) => source.id === "sec")?.ok, false);
  assert.equal(second.sources.find((source) => source.id === "federalreserve")?.ok, true);
  assert.equal(second.error, "SEC: feed is rate-limited.");
  assert.equal(second.stale, true);
  assert.equal(secCalls, 2);

  const third = await loadNews({ fetchImpl, now: 1_000 + 5 * 60 * 1000 + 2_000 });
  assert.equal(secCalls, 2);
  assert.equal(third.items.filter((item) => item.sourceId === "sec").length, secCount);
  assert.equal(third.error, "SEC: feed is rate-limited.");

  resetNewsCache();
});

test("loadNews does not let a failed source overwrite another source cache", async () => {
  resetNewsCache();
  const fetchImpl: NewsFetch = async (input) => {
    if (input.includes("sec.gov")) {
      return xmlResponse("rate limited", 429, input, { "Retry-After": "120" });
    }
    return xmlResponse(FED_FEED, 200, input);
  };

  const snapshot = await loadNews({ fetchImpl, now: 2_000, bypassCache: true });
  assert.equal(snapshot.items.length, 3);
  assert.equal(snapshot.items.every((item) => item.sourceId === "federalreserve"), true);
  assert.equal(snapshot.sources.find((source) => source.id === "sec")?.ok, false);
  assert.equal(snapshot.sources.find((source) => source.id === "federalreserve")?.itemCount, 3);
  assert.equal(snapshot.error, "SEC: feed is rate-limited.");

  resetNewsCache();
});

test("loadNews rejects redirected or non-feed documents", async () => {
  resetNewsCache();
  const fetchImpl: NewsFetch = async (input) => {
    if (input.includes("sec.gov")) {
      return xmlResponse("<html>challenge</html>", 200, "https://evil.example/rss");
    }
    return xmlResponse("<html>not a feed</html>", 200, input);
  };
  const snapshot = await loadNews({ fetchImpl, now: 3_000, bypassCache: true });
  assert.deepEqual(snapshot.items, []);
  assert.equal(snapshot.sources.every((source) => source.ok === false), true);
  resetNewsCache();
});

test("loadNews treats empty feeds as a source failure without inventing headlines", async () => {
  resetNewsCache();
  const fetchImpl: NewsFetch = async (input) => xmlResponse(EMPTY_FEED, 200, input);
  const snapshot = await loadNews({ fetchImpl, now: 4_000, bypassCache: true });
  assert.deepEqual(snapshot.items, []);
  assert.equal(snapshot.sources.every((source) => source.error?.includes("no usable headlines")), true);
  resetNewsCache();
});

test("loadNews times out a hanging feed without blocking the other source", async () => {
  resetNewsCache();
  const fetchImpl: NewsFetch = async (input, init) => {
    if (input.includes("sec.gov")) {
      return await new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      });
    }
    return xmlResponse(FED_FEED, 200, input);
  };
  const snapshot = await loadNews({ fetchImpl, now: 5_000, timeoutMs: 20, bypassCache: true });
  assert.equal(snapshot.items.length, 3);
  assert.equal(snapshot.sources.find((source) => source.id === "sec")?.error, "SEC: feed timed out.");
  resetNewsCache();
});
