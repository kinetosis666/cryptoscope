"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CandlestickChart, ChartSpline, LineChart, ScanSearch, Search, Settings } from "lucide-react";
import { ChartPriceHeader, ChartWorkspace, LiveMarketStatus } from "@/components/chart-workspace";
import { CryptoNews } from "@/components/crypto-news";
import { IndicatorCatalog } from "@/components/indicator-catalog";
import { MarketPanel, type RightPanelTab } from "@/components/market-panel";
import { PanelSplitter } from "@/components/panel-splitter";
import { ScreenerPanel } from "@/components/screener-panel";
import { paneIndicatorSpecs } from "@/lib/indicator-engine";
import { chartMinHeightClass } from "@/lib/indicator-pane-layout";
import { useIndicatorActivation } from "@/lib/use-indicator-activation";
import { TIMEFRAMES, type ChartType, type Timeframe } from "@/lib/market-data";
import {
  CHART_RANGE_BUTTONS,
  CHART_RANGE_LABELS,
  timeframeForRange,
  type ChartRangeId,
} from "@/lib/market/history";
import {
  availableQuotes,
  defaultQuoteFilter,
  filterMarkets,
  sortMarkets,
  type MarketSortDir,
  type MarketSortKey,
} from "@/lib/market/catalog";
import { filterScreenerMarkets, matchTopCoinsToPairs } from "@/lib/market/match-top-coins";
import { EXCHANGES, loadExchangePairs } from "@/lib/market/registry";
import type { ExchangeId, MarketPair, WatchlistExchangeId, WatchlistItem } from "@/lib/market/types";
import { isWatchlistExchange } from "@/lib/watchlist";
import { rankScreenerMarkets, type ScreenerMode } from "@/lib/screener";
import { resolveActivePair, useExchangeCatalog } from "@/lib/use-exchange-catalog";
import { useMarketDataStore } from "@/lib/use-market-data";
import { useRightPanelWidth } from "@/lib/use-right-panel-width";
import { useScreenerCollapsed, useScreenerQuotes } from "@/lib/use-screener";
import { useTopCoins } from "@/lib/use-top-coins";
import { useWatchlistFavorites, watchlistWasStored } from "@/lib/use-watchlist";
import type { WatchlistSortDir, WatchlistSortKey } from "@/lib/watchlist";

export function Terminal() {
  const [exchangeId, setExchangeId] = useState<ExchangeId>("binance");
  const [pairId, setPairId] = useState("BTC/USDT");
  const [timeframe, setTimeframe] = useState<Timeframe>("1h");
  const [chartRange, setChartRange] = useState<ChartRangeId | null>(null);
  const [chartType, setChartType] = useState<ChartType>("candles");
  const [query, setQuery] = useState("");
  const [quoteFilter, setQuoteFilter] = useState("USDT");
  const [screenerMode, setScreenerMode] = useState<ScreenerMode>("gainers");
  const [screenerMobileOpen, setScreenerMobileOpen] = useState(false);
  const [watchQuery, setWatchQuery] = useState("");
  const [watchExchange, setWatchExchange] = useState<"all" | WatchlistExchangeId>("all");
  const [watchSortKey, setWatchSortKey] = useState<WatchlistSortKey>("symbol");
  const [watchSortDir, setWatchSortDir] = useState<WatchlistSortDir>("asc");
  const [rightTab, setRightTab] = useState<RightPanelTab>("markets");
  const [marketQuery, setMarketQuery] = useState("");
  const [marketQuoteFilter, setMarketQuoteFilter] = useState("ALL");
  const [marketSortKey, setMarketSortKey] = useState<MarketSortKey>("volume");
  const [marketSortDir, setMarketSortDir] = useState<MarketSortDir>("desc");
  const [showGrid, setShowGrid] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const { enabledIndicators, toggle: toggleIndicator } = useIndicatorActivation();

  const catalog = useExchangeCatalog(exchangeId);
  const activePair = useMemo(
    () => resolveActivePair(catalog.pairs, pairId),
    [catalog.pairs, pairId],
  );
  const topCoins = useTopCoins();
  const screenerLayout = useScreenerCollapsed();
  const rightPanel = useRightPanelWidth(screenerLayout.collapsed);
  const marketStore = useMarketDataStore(exchangeId, activePair, timeframe);
  const favorites = useWatchlistFavorites();
  const exchange = EXCHANGES.find((item) => item.id === exchangeId) ?? EXCHANGES[0];

  useEffect(() => {
    if (favorites.items.length > 0 || watchlistWasStored()) {
      return;
    }
    const abort = new AbortController();
    void Promise.all([loadExchangePairs("binance", abort.signal), loadExchangePairs("kraken", abort.signal)]).then(
      ([binancePairs, krakenPairs]) => {
        if (abort.signal.aborted || favorites.items.length > 0) {
          return;
        }
        const seeded: WatchlistItem[] = [];
        for (const pairId of ["BTC/USDT", "ETH/USDT", "SOL/USDT", "XRP/USDT"]) {
          const pair = binancePairs.find((item) => item.id === pairId);
          if (pair) {
            seeded.push({
              exchangeId: "binance",
              pairId: pair.id,
              base: pair.base,
              quote: pair.quote,
              nativeSymbol: pair.nativeSymbol,
              streamSymbol: pair.streamSymbol,
            });
          }
        }
        const krakenBtc = krakenPairs.find((item) => item.id === "BTC/USD");
        if (krakenBtc) {
          seeded.push({
            exchangeId: "kraken",
            pairId: krakenBtc.id,
            base: krakenBtc.base,
            quote: krakenBtc.quote,
            nativeSymbol: krakenBtc.nativeSymbol,
            streamSymbol: krakenBtc.streamSymbol,
          });
        }
        if (seeded.length > 0) {
          favorites.replace(seeded);
        }
      },
    );
    return () => abort.abort();
    // Seed only when the restored favorite list is empty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favorites.items.length]);
  const paneCount = paneIndicatorSpecs().filter((indicator) => enabledIndicators[indicator.id]).length;

  const applyExchange = useCallback(
    (next: ExchangeId) => {
      setExchangeId(next);
      if (chartRange) {
        setTimeframe(timeframeForRange(chartRange, next));
      }
    },
    [chartRange],
  );

  const quoteOptions = useMemo(() => availableQuotes(catalog.pairs), [catalog.pairs]);
  const activeQuoteFilter =
    quoteFilter === "ALL" || quoteOptions.includes(quoteFilter)
      ? quoteFilter
      : defaultQuoteFilter(catalog.pairs);
  const matchedUniverse = useMemo(
    () => matchTopCoinsToPairs(topCoins.coins, catalog.pairs),
    [topCoins.coins, catalog.pairs],
  );
  const screenerQuotes = useScreenerQuotes(exchangeId, catalog.pairs);
  const visibleMarkets = useMemo(
    () =>
      rankScreenerMarkets(
        filterScreenerMarkets(matchedUniverse.markets, query, activeQuoteFilter),
        screenerQuotes.quotes,
        screenerMode,
      ),
    [activeQuoteFilter, matchedUniverse.markets, query, screenerMode, screenerQuotes.quotes],
  );
  const tradableCoinIds = useMemo(
    () =>
      new Set(
        filterScreenerMarkets(matchedUniverse.markets, "", activeQuoteFilter).map((market) => market.coinId),
      ),
    [activeQuoteFilter, matchedUniverse.markets],
  );
  const unavailableCount = topCoins.coins.filter((coin) => !tradableCoinIds.has(coin.id)).length;
  const universeNote =
    topCoins.coins.length === 0
      ? null
      : unavailableCount > 0
        ? `${unavailableCount} Top-200 coin${unavailableCount === 1 ? "" : "s"} ${
            unavailableCount === 1 ? "is" : "are"
          } not tradable on ${exchange.name}${activeQuoteFilter === "ALL" ? "" : ` in ${activeQuoteFilter}`}.`
        : `Top 200 by global market cap · ${tradableCoinIds.size} coins`;
  const updatedLabel =
    topCoins.updatedAt > 0
      ? `${topCoins.stale ? "Cached" : "Updated"} ${new Date(topCoins.updatedAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : null;
  const activeMarketQuoteFilter =
    marketQuoteFilter === "ALL" || quoteOptions.includes(marketQuoteFilter) ? marketQuoteFilter : "ALL";
  const visibleExchangeMarkets = useMemo(
    () =>
      sortMarkets(
        filterMarkets(catalog.pairs, marketQuery, activeMarketQuoteFilter),
        screenerQuotes.quotes,
        marketSortKey,
        marketSortDir,
      ),
    [
      activeMarketQuoteFilter,
      catalog.pairs,
      marketQuery,
      marketSortDir,
      marketSortKey,
      screenerQuotes.quotes,
    ],
  );
  const toggleFavorite = useCallback(
    (pair: MarketPair) => {
      if (!isWatchlistExchange(exchangeId)) {
        return;
      }
      if (favorites.has(exchangeId, pair.id)) {
        favorites.remove(exchangeId, pair.id);
        return;
      }
      favorites.add({
        exchangeId,
        pairId: pair.id,
        base: pair.base,
        quote: pair.quote,
        nativeSymbol: pair.nativeSymbol,
        streamSymbol: pair.streamSymbol,
      });
    },
    [exchangeId, favorites],
  );
  const isFavorite = useCallback(
    (id: string) => isWatchlistExchange(exchangeId) && favorites.has(exchangeId, id),
    [exchangeId, favorites],
  );
  const handleMarketSort = useCallback(
    (key: MarketSortKey) => {
      if (marketSortKey === key) {
        setMarketSortDir((current) => (current === "asc" ? "desc" : "asc"));
        return;
      }
      setMarketSortKey(key);
      setMarketSortDir(key === "symbol" ? "asc" : "desc");
    },
    [marketSortKey],
  );
  const handleWatchSort = useCallback(
    (key: WatchlistSortKey) => {
      if (watchSortKey === key) {
        setWatchSortDir((current) => (current === "asc" ? "desc" : "asc"));
        return;
      }
      setWatchSortKey(key);
      setWatchSortDir(key === "symbol" ? "asc" : "desc");
    },
    [watchSortKey],
  );
  const handleWatchOpen = useCallback(
    (item: WatchlistItem) => {
      applyExchange(item.exchangeId);
      setPairId(item.pairId);
    },
    [applyExchange],
  );
  const handleWatchRemove = useCallback(
    (item: WatchlistItem) => favorites.remove(item.exchangeId, item.pairId),
    [favorites],
  );
  const pairLabel = activePair?.id ?? pairId;

  return (
    <div className="flex min-h-dvh flex-col bg-[#0b0e11] text-[#d1d4dc] lg:h-dvh lg:overflow-hidden">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[#2a2e39] px-3">
        <div className="flex items-center gap-2">
          <span className="grid h-6 w-6 place-items-center rounded-sm bg-[#089981] text-[10px] font-bold tracking-tight text-[#04140f]">
            CS
          </span>
          <span className="text-sm font-semibold tracking-wide text-[#e8eaed]">CryptoScope</span>
        </div>
        <label className="hidden items-center gap-2 sm:flex">
          <span className="text-[10px] tracking-wide text-[#787b86] uppercase">Exchange</span>
          <select
            value={exchangeId}
            onChange={(event) => applyExchange(event.target.value as ExchangeId)}
            aria-label="Exchange"
            className="h-8 cursor-pointer rounded-sm border border-[#2a2e39] bg-[#131722] px-2 text-xs text-[#d1d4dc] outline-none focus:border-[#434651]"
          >
            {EXCHANGES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <form
          role="search"
          className="relative mx-auto hidden w-full max-w-md sm:block"
          onSubmit={(event) => event.preventDefault()}
        >
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#787b86]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search symbol or coin"
            aria-label="Search markets"
            className="h-8 w-full rounded-sm border border-[#2a2e39] bg-[#131722] pr-3 pl-8 text-xs text-[#d1d4dc] outline-none placeholder:text-[#787b86] focus:border-[#434651]"
          />
        </form>
        <button
          type="button"
          aria-label="Open screener"
          title="Open screener"
          onClick={() => setScreenerMobileOpen(true)}
          className="ml-auto grid h-8 w-8 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc] lg:hidden"
        >
          <ScanSearch className="h-4 w-4" />
        </button>
        <div className="relative ml-auto flex items-center gap-1 sm:ml-0 lg:ml-auto">
          <CryptoNews />
          <button
            type="button"
            aria-label="Chart settings"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((open) => !open)}
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-sm text-[#787b86] hover:bg-[#1e222d] hover:text-[#d1d4dc]"
          >
            <Settings className="h-4 w-4" />
          </button>
          {settingsOpen ? (
            <div className="absolute top-9 right-0 z-20 w-56 rounded-sm border border-[#2a2e39] bg-[#131722] p-2 shadow-lg">
              <label className="flex cursor-pointer items-center justify-between gap-3 px-2 py-1.5 text-xs text-[#d1d4dc]">
                Grid lines
                <input
                  type="checkbox"
                  checked={showGrid}
                  onChange={(event) => setShowGrid(event.target.checked)}
                  className="accent-[#089981]"
                />
              </label>
              <p className="px-2 pt-1 text-[10px] leading-4 text-[#787b86]">
                Public market data only. No trading and no private API keys.
              </p>
            </div>
          ) : null}
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <ScreenerPanel
          collapsed={screenerLayout.collapsed}
          mobileOpen={screenerMobileOpen}
          exchangeId={exchangeId}
          query={query}
          quoteFilter={activeQuoteFilter}
          quoteOptions={quoteOptions}
          mode={screenerMode}
          markets={visibleMarkets}
          quotes={screenerQuotes.quotes}
          loading={catalog.loading || topCoins.loading || screenerQuotes.loading}
          error={topCoins.error ?? screenerQuotes.error}
          universeNote={universeNote}
          updatedLabel={updatedLabel}
          emptyLabel={
            topCoins.coins.length === 0
              ? "Market-cap ranking is unavailable."
              : "No Top-200 markets match that filter."
          }
          activePairId={activePair?.id ?? null}
          marketStore={marketStore}
          isFavorite={isFavorite}
          onToggleFavorite={isWatchlistExchange(exchangeId) ? toggleFavorite : undefined}
          onCollapsed={screenerLayout.setCollapsed}
          onMobileOpen={setScreenerMobileOpen}
          onExchange={applyExchange}
          onQuery={setQuery}
          onQuoteFilter={setQuoteFilter}
          onMode={setScreenerMode}
          onSelect={setPairId}
        />
        <section
          className={`flex min-w-0 flex-1 flex-col lg:min-h-0 ${
            chartMinHeightClass(paneCount)
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-[#2a2e39] px-3 py-2">
            <div className="mr-1 flex items-center gap-2">
              <span className="text-sm font-semibold text-[#e8eaed]">{pairLabel}</span>
              <span className="rounded-sm bg-[#1e222d] px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-[#787b86]">
                {exchange.name.toUpperCase()}
              </span>
              <LiveMarketStatus store={marketStore} />
            </div>
            <div className="flex items-center gap-0.5" role="group" aria-label="Timeframe">
              {TIMEFRAMES.map((item) => {
                const selected = item === timeframe;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setChartRange(null);
                      setTimeframe(item);
                    }}
                    className={`h-7 cursor-pointer rounded-sm px-2 text-[11px] font-medium ${
                      selected
                        ? "bg-[#1e222d] text-[#e8eaed]"
                        : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
            <div
              className="ml-1 flex items-center gap-0.5 border-l border-[#2a2e39] pl-2"
              role="group"
              aria-label="Chart range"
            >
              {CHART_RANGE_BUTTONS.map((item) => {
                const selected = item === chartRange;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setChartRange(item);
                      setTimeframe(timeframeForRange(item, exchangeId));
                    }}
                    className={`h-7 cursor-pointer rounded-sm px-1.5 text-[11px] font-medium ${
                      selected
                        ? "bg-[#1e222d] text-[#e8eaed]"
                        : "text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
                    }`}
                  >
                    {CHART_RANGE_LABELS[item]}
                  </button>
                );
              })}
            </div>
            <div className="relative">
              <button
                type="button"
                data-indicator-catalog-trigger=""
                aria-label="Indicators"
                aria-expanded={indicatorsOpen}
                onClick={() => setIndicatorsOpen((open) => !open)}
                className="flex h-7 cursor-pointer items-center gap-1 rounded-sm px-2 text-[11px] font-medium text-[#787b86] hover:bg-[#161a22] hover:text-[#d1d4dc]"
              >
                <ChartSpline className="h-3.5 w-3.5" />
                Indicators
              </button>
              <IndicatorCatalog
                open={indicatorsOpen}
                enabledIndicators={enabledIndicators}
                onToggle={toggleIndicator}
                onClose={() => setIndicatorsOpen(false)}
              />
            </div>
            <div className="ml-auto flex items-center rounded-sm border border-[#2a2e39] p-0.5" role="group" aria-label="Chart type">
              <button
                type="button"
                aria-pressed={chartType === "candles"}
                aria-label="Candlestick chart"
                onClick={() => setChartType("candles")}
                className={`grid h-6 w-7 cursor-pointer place-items-center rounded-sm ${
                  chartType === "candles" ? "bg-[#1e222d] text-[#e8eaed]" : "text-[#787b86] hover:text-[#d1d4dc]"
                }`}
              >
                <CandlestickChart className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-pressed={chartType === "line"}
                aria-label="Line chart"
                onClick={() => setChartType("line")}
                className={`grid h-6 w-7 cursor-pointer place-items-center rounded-sm ${
                  chartType === "line" ? "bg-[#1e222d] text-[#e8eaed]" : "text-[#787b86] hover:text-[#d1d4dc]"
                }`}
              >
                <LineChart className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <ChartPriceHeader
            store={marketStore}
            pairLabel={pairLabel}
            exchangeName={exchange.name}
            nativeSymbol={activePair?.nativeSymbol ?? null}
          />

          <div className="flex flex-col gap-2 border-b border-[#2a2e39] px-3 py-2 sm:hidden">
            <select
              value={exchangeId}
              onChange={(event) => applyExchange(event.target.value as ExchangeId)}
              aria-label="Exchange"
              className="h-8 cursor-pointer rounded-sm border border-[#2a2e39] bg-[#131722] px-2 text-xs text-[#d1d4dc] outline-none"
            >
              {EXCHANGES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <form role="search" className="relative" onSubmit={(event) => event.preventDefault()}>
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#787b86]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search symbol or coin"
                aria-label="Search markets"
                className="h-8 w-full rounded-sm border border-[#2a2e39] bg-[#131722] pr-3 pl-8 text-xs outline-none placeholder:text-[#787b86] focus:border-[#434651]"
              />
            </form>
          </div>

          <ChartWorkspace
            store={marketStore}
            chartRange={chartRange}
            chartType={chartType}
            showGrid={showGrid}
            enabledIndicators={enabledIndicators}
            exchangeId={exchangeId}
            exchangeName={exchange.name}
            pairId={activePair?.id ?? pairId}
            pairLabel={pairLabel}
            nativeSymbol={activePair?.nativeSymbol ?? null}
            timeframe={timeframe}
            catalogLoading={catalog.loading}
            catalogError={catalog.error}
          />
        </section>

        <PanelSplitter
          width={rightPanel.width}
          min={rightPanel.min}
          max={rightPanel.max}
          onWidth={rightPanel.setWidth}
        />
        <MarketPanel
          tab={rightTab}
          width={rightPanel.width}
          exchangeName={exchange.name}
          markets={visibleExchangeMarkets}
          marketCount={catalog.pairs.length}
          quotes={screenerQuotes.quotes}
          loading={catalog.loading || screenerQuotes.loading}
          error={catalog.error ?? screenerQuotes.error}
          query={marketQuery}
          quoteFilter={activeMarketQuoteFilter}
          quoteOptions={quoteOptions}
          sortKey={marketSortKey}
          sortDir={marketSortDir}
          activePairId={activePair?.id ?? null}
          marketStore={marketStore}
          watchlistItems={favorites.items}
          watchQuery={watchQuery}
          watchExchange={watchExchange}
          watchSortKey={watchSortKey}
          watchSortDir={watchSortDir}
          exchangeId={exchangeId}
          isFavorite={isFavorite}
          onToggleFavorite={isWatchlistExchange(exchangeId) ? toggleFavorite : undefined}
          onTab={setRightTab}
          onQuery={setMarketQuery}
          onQuoteFilter={setMarketQuoteFilter}
          onSort={handleMarketSort}
          onSelect={setPairId}
          onWatchQuery={setWatchQuery}
          onWatchExchange={setWatchExchange}
          onWatchSort={handleWatchSort}
          onWatchOpen={handleWatchOpen}
          onWatchRemove={handleWatchRemove}
        />
      </div>
    </div>
  );
}
