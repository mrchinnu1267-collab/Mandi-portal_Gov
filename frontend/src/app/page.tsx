"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calculator,
  GitCompare,
  Heart,
  History,
  MapPin,
  Search,
  TrendingUp,
} from "lucide-react";
import {
  DataFreshnessBadge,
  EmptyState,
  ErrorBanner,
  LoadingCard,
} from "@/components/StatusStates";
import { CommodityImage, SpeakPriceButton } from "@/components/CommodityImage";
import { getStateSearchAlias, translateCommodityName } from "@/i18n/localNames";
import { formatINR, formatNumber } from "@/i18n/translations";
import {
  apiFetch,
  ApiError,
  getRecentCommodities,
  getRecentPrices,
  recordRecentPrices,
  type RecentCommodityEntry,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  CommodityItem,
  OverviewResponse,
  PriceListResponse,
  PriceRecord,
} from "@/types/api";

export default function FarmerDashboardPage() {
  const { user, language, isOnline, t } = useAuth();
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);
  const [bestPrices, setBestPrices] = useState<PriceRecord[]>([]);
  const [latestPrices, setLatestPrices] = useState<PriceRecord[]>([]);
  const [recentCommodities, setRecentCommodities] = useState<RecentCommodityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cachedLabel, setCachedLabel] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const stateQuery = user?.state_id ? `&state_id=${user.state_id}` : "";
      const [ov, commRes, bestRes, latestRes] = await Promise.all([
        apiFetch<OverviewResponse>("/api/v1/analytics/overview", { cacheable: true }),
        apiFetch<{ items: CommodityItem[] }>("/api/v1/commodities?limit=12", { cacheable: true }),
        apiFetch<PriceListResponse>(
          `/api/v1/prices/latest?sort=modal_desc&limit=6${stateQuery}`,
          { cacheable: true }
        ),
        apiFetch<PriceListResponse>(
          `/api/v1/prices/latest?sort=latest&limit=8${stateQuery}`,
          { cacheable: true }
        ),
      ]);
      setOverview(ov);
      setCommodities(commRes.items);
      setBestPrices(bestRes.items);
      setLatestPrices(latestRes.items);
      recordRecentPrices(latestRes.items);
      const cachedAt = (latestRes as PriceListResponse & { _cachedAt?: string })._cachedAt;
      setCachedLabel(cachedAt || null);
    } catch (err) {
      const cached = getRecentPrices<PriceRecord>();
      if (cached && cached.items.length > 0) {
        setLatestPrices(cached.items);
        setCachedLabel(cached.cachedAt);
      } else {
        setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setRecentCommodities(getRecentCommodities());
    loadDashboard();
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        loadDashboard();
      }
    }, 60000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.state_id]);

  const locationLabel = user?.mandi_name
    ? `${user.mandi_name}, ${user.district_name || user.state_name || ""}`
    : user?.district_name
    ? `${user.district_name}, ${user.state_name || ""}`
    : user?.state_name || t("allIndia");

  const latestSyncTime = overview?.data_sources?.[0]?.last_success_at
    ? new Date(overview.data_sources[0].last_success_at).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : overview?.reporting_period?.latest_market_date || "—";

  return (
    <div className="space-y-6">
      {/* Hero / Welcome Banner */}
      <section className="bg-white border border-[#DCE5DC] rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <DataFreshnessBadge
                label={t("dailyReportedBadge")}
                dateStr={overview?.reporting_period?.latest_market_date}
                cached={!isOnline || Boolean(cachedLabel)}
              />
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-[#F7F9F7] border border-[#DCE5DC] text-[#5A665A]">
                <MapPin className="w-3.5 h-3.5 text-[#168447]" />
                {t("selectedLocation")}: <strong className="text-[#202820]">{locationLabel}</strong>
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#202820] tracking-tight">
              {user ? `${t("namasteGreeting")}, ${user.full_name}` : t("welcomeTitle")}
            </h1>
            <p className="text-sm sm:text-base text-[#5A665A]">{t("welcomeSubtitle")}</p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 shrink-0">
            <Link
              href="/prices"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#168447] hover:bg-[#105C35] text-white text-sm font-medium transition-colors"
            >
              <Search className="w-4 h-4" />
              <span>{t("searchAction")}</span>
            </Link>
            <Link
              href="/compare"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#168447] text-[#168447] hover:bg-[#EAF6EE] text-sm font-medium transition-colors"
            >
              <GitCompare className="w-4 h-4" />
              <span>{t("compareAction")}</span>
            </Link>
            <Link
              href="/nearby"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#DCE5DC] bg-[#F7F9F7] hover:bg-[#EAF6EE] text-[#202820] text-sm font-medium transition-colors"
            >
              <MapPin className="w-4 h-4 text-[#168447]" />
              <span>{t("nearbyAction")}</span>
            </Link>
            <Link
              href="/calculator"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#DCE5DC] bg-[#F7F9F7] hover:bg-[#EAF6EE] text-[#202820] text-sm font-medium transition-colors"
            >
              <Calculator className="w-4 h-4 text-[#E9A23B]" />
              <span>{t("calcAction")}</span>
            </Link>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-[#DCE5DC]">
            <div className="bg-[#F7F9F7] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("statesCovered")}</div>
              <div className="text-xl font-bold text-[#105C35] mt-0.5">
                {formatNumber(overview.counts.states_and_uts_represented, language)}
              </div>
            </div>
            <div className="bg-[#F7F9F7] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("reportingMandis")}</div>
              <div className="text-xl font-bold text-[#105C35] mt-0.5">
                {formatNumber(overview.counts.mandis_reporting, language)}
              </div>
            </div>
            <div className="bg-[#F7F9F7] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("commoditiesReported")}</div>
              <div className="text-xl font-bold text-[#105C35] mt-0.5">
                {formatNumber(overview.counts.commodities_reporting, language)}
              </div>
            </div>
            <div className="bg-[#F7F9F7] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("lastUpdated")}</div>
              <div className="text-sm font-semibold text-[#202820] mt-1">{latestSyncTime}</div>
            </div>
          </div>
        )}
      </section>

      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}
      {loading && <LoadingCard label={t("loading")} />}

      {/* Favorites & Recently Viewed */}
      {(user?.favorites?.length || recentCommodities.length > 0) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {user?.favorites && user.favorites.length > 0 && (
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-5">
              <h2 className="font-semibold text-[#202820] flex items-center gap-2 mb-3">
                <Heart className="w-4 h-4 text-[#168447]" />
                <span>{t("favoriteCrops")}</span>
              </h2>
              <div className="flex flex-wrap gap-2">
                {user.favorites.map((fav) => (
                  <Link
                    key={fav.id}
                    href={
                      fav.entity_type === "commodity"
                        ? `/prices?commodity_id=${fav.entity_id}`
                        : `/prices?mandi_id=${fav.entity_id}`
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#EAF6EE] text-[#105C35] text-xs font-medium hover:bg-[#CBE4D3]"
                  >
                    {fav.name || `#${fav.entity_id}`} ({fav.entity_type})
                  </Link>
                ))}
              </div>
            </div>
          )}

          {recentCommodities.length > 0 && (
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-5">
              <h2 className="font-semibold text-[#202820] flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-[#E9A23B]" />
                <span>{t("recentlyViewed")}</span>
              </h2>
              <div className="flex flex-wrap gap-2">
                {recentCommodities.map((item) => (
                  <Link
                    key={item.id}
                    href={`/prices?commodity_id=${item.id}`}
                    className="px-3 py-1.5 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC] text-[#202820] text-xs font-medium hover:border-[#168447]"
                  >
                    {item.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Popular Commodities */}
      {!loading && commodities.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#202820]">{t("popularCommodities")}</h2>
            <Link
              href="/prices"
              className="text-sm text-[#168447] font-medium inline-flex items-center gap-1 hover:underline"
            >
              <span>{t("viewAll")}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {commodities.map((c) => (
              <Link
                key={c.id}
                href={`/prices?commodity_id=${c.id}`}
                className="bg-white border border-[#DCE5DC] hover:border-[#168447] rounded-xl p-4 transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-center gap-2.5">
                  <CommodityImage commodityName={c.name} />
                  <div className="min-w-0">
                    <div className="font-semibold text-[#202820] text-sm truncate">
                      {translateCommodityName(c.name, language)}
                    </div>
                    <div className="text-xs text-[#5A665A] mt-0.5">
                      {c.latest ? `${c.latest.mandis_latest} ${t("mandisLabel")}` : "—"}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-[#F0F4F0] flex items-baseline justify-between">
                  <span className="text-xs text-[#5A665A]">{t("avgModalShort")}</span>
                  <span className="text-sm font-bold text-[#105C35]">
                    {c.latest?.avg_modal_price ? formatINR(c.latest.avg_modal_price, language) : "—"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Best Available Reported Prices */}
      {!loading && bestPrices.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#202820] flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#168447]" />
              <span>{t("bestPrices")}</span>
            </h2>
            <Link
              href="/compare"
              className="text-sm text-[#168447] font-medium inline-flex items-center gap-1 hover:underline"
            >
              <span>{t("compareAction")}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {bestPrices.map((row) => (
              <div
                key={row.id}
                className="bg-white border border-[#DCE5DC] rounded-xl p-4 flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <CommodityImage commodityName={row.commodity_name} />
                    <div>
                      <div className="font-semibold text-[#202820]">
                        {translateCommodityName(row.commodity_name, language)}
                      </div>
                      <div className="text-xs text-[#5A665A]">
                        {row.mandi_name} • {row.district_name}, {row.state_name}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <SpeakPriceButton
                      commodityName={translateCommodityName(row.commodity_name, language)}
                      mandiName={row.mandi_name}
                      modalPrice={row.modal_price}
                      language={language}
                    />
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EAF6EE] text-[#105C35] font-medium">
                      {row.market_date}
                    </span>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center bg-[#F7F9F7] rounded-lg p-2.5">
                  <div>
                    <div className="text-[10px] text-[#5A665A]">{t("minPrice")}</div>
                    <div className="text-xs font-semibold">{formatINR(row.min_price, language)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#5A665A]">{t("modalPrice")}</div>
                    <div className="text-xs font-bold text-[#105C35]">
                      {formatINR(row.modal_price, language)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#5A665A]">{t("maxPrice")}</div>
                    <div className="text-xs font-semibold">{formatINR(row.max_price, language)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Latest Reported Prices Table */}
      {!loading && latestPrices.length > 0 && (
        <section className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5DC] flex items-center justify-between">
            <h2 className="font-bold text-[#202820]">{t("todaysPrices")}</h2>
            <Link href="/prices" className="text-sm text-[#168447] font-medium hover:underline">
              {t("fullSearch")} →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">{t("commodityLabel")}</th>
                  <th className="px-4 py-3">{t("mandiLabel")}</th>
                  <th className="px-4 py-3">{t("stateLabel")}</th>
                  <th className="px-4 py-3 text-right">{t("minPrice")}</th>
                  <th className="px-4 py-3 text-right">{t("modalPrice")}</th>
                  <th className="px-4 py-3 text-right">{t("maxPrice")}</th>
                  <th className="px-4 py-3">{t("dateLabel")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F0]">
                {latestPrices.map((row) => (
                  <tr key={row.id} className="hover:bg-[#F7F9F7]">
                    <td className="px-4 py-3 font-medium text-[#202820]">
                      <div className="flex items-center gap-2.5">
                        <CommodityImage commodityName={row.commodity_name} />
                        <div>
                          {translateCommodityName(row.commodity_name, language)}
                          {row.variety ? (
                            <span className="block text-xs text-[#5A665A] font-normal">
                              {row.variety}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{row.mandi_name}</td>
                    <td className="px-4 py-3 text-[#5A665A]">
                      {row.district_name}, {row.state_name}
                    </td>
                    <td className="px-4 py-3 text-right">{formatINR(row.min_price, language)}</td>
                    <td className="px-4 py-3 text-right font-bold text-[#105C35]">
                      {formatINR(row.modal_price, language)}
                    </td>
                    <td className="px-4 py-3 text-right">{formatINR(row.max_price, language)}</td>
                    <td className="px-4 py-3 text-xs text-[#5A665A]">{row.market_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!loading && !error && latestPrices.length === 0 && (
        <EmptyState
          title={t("noData")}
          description="Synchronize official market data from the Admin portal or try adjusting your location."
        />
      )}
    </div>
  );
}
