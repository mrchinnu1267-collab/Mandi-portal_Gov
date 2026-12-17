"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Filter, Heart, RefreshCw, TrendingUp } from "lucide-react";
import {
  DataFreshnessBadge,
  EmptyState,
  ErrorBanner,
  LoadingCard,
} from "@/components/StatusStates";
import { CommodityImage, SpeakPriceButton } from "@/components/CommodityImage";
import { SearchableSelect } from "@/components/SearchableSelect";
import { getCommoditySearchAlias, getStateSearchAlias, translateCommodityName } from "@/i18n/localNames";
import { formatINR } from "@/i18n/translations";
import {
  apiFetch,
  ApiError,
  recordRecentCommodity,
  recordRecentPrices,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  CommodityItem,
  DistrictItem,
  MandiItem,
  PriceListResponse,
  PriceRecord,
  StateItem,
} from "@/types/api";

function PricesSearchContent() {
  const searchParams = useSearchParams();
  const { user, language, t } = useAuth();

  const [states, setStates] = useState<StateItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [mandis, setMandis] = useState<MandiItem[]>([]);
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);

  const [stateId, setStateId] = useState<string>(searchParams.get("state_id") || "");
  const [districtId, setDistrictId] = useState<string>(searchParams.get("district_id") || "");
  const [mandiId, setMandiId] = useState<string>(searchParams.get("mandi_id") || "");
  const [commodityId, setCommodityId] = useState<string>(searchParams.get("commodity_id") || "");
  const [variety, setVariety] = useState("");
  const [marketDate, setMarketDate] = useState("");
  const [modalMin, setModalMin] = useState("");
  const [modalMax, setModalMax] = useState("");
  const [sort, setSort] = useState("latest");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [page, setPage] = useState(0);
  const limit = 25;

  const [prices, setPrices] = useState<PriceRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [asOfDate, setAsOfDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [favoriteMessage, setFavoriteMessage] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: StateItem[] }>("/api/v1/locations/states", { cacheable: true }),
      apiFetch<{ items: CommodityItem[] }>("/api/v1/commodities?limit=300", { cacheable: true }),
    ])
      .then(([sRes, cRes]) => {
        setStates(sRes.items);
        setCommodities(cRes.items);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!stateId) {
      setDistricts([]);
      setDistrictId("");
      return;
    }
    apiFetch<{ items: DistrictItem[] }>(`/api/v1/locations/districts?state_id=${stateId}`, {
      cacheable: true,
    })
      .then((res) => setDistricts(res.items))
      .catch(() => setDistricts([]));
  }, [stateId]);

  useEffect(() => {
    if (!districtId) {
      setMandis([]);
      setMandiId("");
      return;
    }
    apiFetch<{ items: MandiItem[] }>(`/api/v1/mandis?district_id=${districtId}&limit=300`, {
      cacheable: true,
    })
      .then((res) => setMandis(res.items))
      .catch(() => setMandis([]));
  }, [districtId]);

  const fetchPrices = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (stateId) params.set("state_id", stateId);
    if (districtId) params.set("district_id", districtId);
    if (mandiId) params.set("mandi_id", mandiId);
    if (commodityId) params.set("commodity_id", commodityId);
    if (variety.trim()) params.set("variety", variety.trim());
    if (marketDate) params.set("market_date", marketDate);
    if (modalMin) params.set("modal_min", modalMin);
    if (modalMax) params.set("modal_max", modalMax);
    params.set("sort", sort);
    params.set("limit", String(limit));
    params.set("offset", String(page * limit));

    try {
      const res = await apiFetch<PriceListResponse>(`/api/v1/prices?${params.toString()}`, {
        cacheable: true,
      });
      setPrices(res.items);
      setTotal(res.total);
      setAsOfDate(res.as_of_date);
      recordRecentPrices(res.items);
      if (commodityId) {
        const found = commodities.find((c) => String(c.id) === commodityId);
        if (found) recordRecentCommodity(found.id, found.name);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [
    stateId,
    districtId,
    mandiId,
    commodityId,
    variety,
    marketDate,
    modalMin,
    modalMax,
    sort,
    page,
    commodities,
    t,
  ]);

  useEffect(() => {
    fetchPrices();
  }, [fetchPrices]);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        fetchPrices();
      }
    }, 60000);
    return () => window.clearInterval(id);
  }, [autoRefresh, fetchPrices]);

  const handleFavorite = async (entityType: "commodity" | "mandi", entityId: number) => {
    if (!user) {
      setFavoriteMessage(t("signInPrompt"));
      return;
    }
    try {
      await apiFetch("/api/v1/farmer/favorites", {
        method: "POST",
        body: JSON.stringify({ entity_type: entityType, entity_id: entityId }),
      });
      setFavoriteMessage("Saved.");
      setTimeout(() => setFavoriteMessage(null), 2500);
    } catch (err) {
      setFavoriteMessage(err instanceof ApiError ? err.detail : t("errorGeneric"));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-[#202820]">{t("navPrices")}</h1>
          <p className="text-sm text-[#5A665A]">{t("welcomeSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
              autoRefresh
                ? "bg-[#EAF6EE] border-[#168447] text-[#105C35]"
                : "bg-white border-[#DCE5DC] text-[#5A665A]"
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${autoRefresh ? "animate-spin" : ""}`} />
            <span>{t("liveRefreshLabel")}</span>
          </button>
          <DataFreshnessBadge label={t("dailyReportedBadge")} dateStr={asOfDate} />
        </div>
      </div>

      {favoriteMessage && (
        <div className="bg-[#EAF6EE] border border-[#CBE4D3] text-[#105C35] px-4 py-2.5 rounded-xl text-sm">
          {favoriteMessage}
        </div>
      )}

      {/* Search & Filter Panel */}
      <div className="bg-white border border-[#DCE5DC] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#105C35]">
          <Filter className="w-4 h-4" />
          <span>{t("filtersLabel")}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("stateLabel")}
            </label>
            <SearchableSelect
              options={states.map((s) => ({
                value: String(s.id),
                label: s.name,
                sublabel: getStateSearchAlias(s.name),
              }))}
              value={stateId}
              onChange={(val) => {
                setStateId(val);
                setDistrictId("");
                setMandiId("");
                setPage(0);
              }}
              allLabel={t("allStates")}
              searchPlaceholder={t("searchStatePlaceholder")}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("districtLabel")}
            </label>
            <SearchableSelect
              options={districts.map((d) => ({ value: String(d.id), label: d.name }))}
              value={districtId}
              disabled={!stateId}
              onChange={(val) => {
                setDistrictId(val);
                setMandiId("");
                setPage(0);
              }}
              allLabel={t("allDistricts")}
              searchPlaceholder={t("searchDistrictPlaceholder")}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("mandiLabel")}
            </label>
            <SearchableSelect
              options={mandis.map((m) => ({ value: String(m.id), label: m.name }))}
              value={mandiId}
              disabled={!districtId}
              onChange={(val) => {
                setMandiId(val);
                setPage(0);
              }}
              allLabel={t("allMandis")}
              searchPlaceholder={t("searchMandiPlaceholder")}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("commodityLabel")}
            </label>
            <SearchableSelect
              options={commodities.map((c) => ({
                value: String(c.id),
                label: translateCommodityName(c.name, language),
                sublabel: getCommoditySearchAlias(c.name),
              }))}
              value={commodityId}
              onChange={(val) => {
                setCommodityId(val);
                setPage(0);
              }}
              allLabel={t("allCommodities")}
              searchPlaceholder={t("searchCommodityPlaceholder")}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("varietyLabel")}
            </label>
            <input
              type="text"
              value={variety}
              onChange={(e) => {
                setVariety(e.target.value);
                setPage(0);
              }}
              placeholder="e.g. Teja, BPT"
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("dateLabel")}
            </label>
            <input
              type="date"
              value={marketDate}
              onChange={(e) => {
                setMarketDate(e.target.value);
                setPage(0);
              }}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">
                {t("minPrice")}
              </label>
              <input
                type="number"
                min={0}
                value={modalMin}
                onChange={(e) => {
                  setModalMin(e.target.value);
                  setPage(0);
                }}
                placeholder="₹"
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">
                {t("maxPrice")}
              </label>
              <input
                type="number"
                min={0}
                value={modalMax}
                onChange={(e) => {
                  setModalMax(e.target.value);
                  setPage(0);
                }}
                placeholder="₹"
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("sortByLabel")}
            </label>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(0);
              }}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
            >
              <option value="latest">{t("sortLatest")}</option>
              <option value="modal_desc">{t("sortModalDesc")}</option>
              <option value="modal_asc">{t("sortModalAsc")}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F4F0]">
          <span className="text-xs text-[#5A665A]">
            {t("showingRecords")} <strong>{prices.length}</strong> {t("ofRecords")}{" "}
            <strong>{total}</strong> {t("recordsWord")}
          </span>
          <button
            type="button"
            onClick={() => {
              setStateId("");
              setDistrictId("");
              setMandiId("");
              setCommodityId("");
              setVariety("");
              setMarketDate("");
              setModalMin("");
              setModalMax("");
              setSort("latest");
              setPage(0);
            }}
            className="text-xs font-medium text-[#168447] hover:underline"
          >
            {t("resetFilters")}
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchPrices} />}
      {loading && <LoadingCard label={t("loading")} />}
      {!loading && !error && prices.length === 0 && <EmptyState title={t("noData")} />}

      {/* Desktop Table */}
      {!loading && prices.length > 0 && (
        <>
          <div className="hidden md:block bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">{t("commodityLabel")}</th>
                    <th className="px-4 py-3">{t("mandiLabel")}</th>
                    <th className="px-4 py-3">
                      {t("districtLabel")} / {t("stateLabel")}
                    </th>
                    <th className="px-4 py-3 text-right">{t("minPrice")}</th>
                    <th className="px-4 py-3 text-right">{t("modalPrice")}</th>
                    <th className="px-4 py-3 text-right">{t("maxPrice")}</th>
                    <th className="px-4 py-3">{t("dateLabel")}</th>
                    <th className="px-4 py-3 text-right">{t("actionsLabel")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F0]">
                  {prices.map((row) => (
                    <tr key={row.id} className="hover:bg-[#F7F9F7]">
                      <td className="px-4 py-3 font-medium">
                        <div className="flex items-center gap-2.5">
                          <CommodityImage commodityName={row.commodity_name} />
                          <div>
                            <div>{translateCommodityName(row.commodity_name, language)}</div>
                            {row.variety ? (
                              <span className="block text-xs text-[#5A665A] font-normal">
                                {row.variety}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#202820]">{row.mandi_name}</td>
                      <td className="px-4 py-3 text-[#5A665A]">
                        {row.district_name}, {row.state_name}
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(row.min_price, language)}</td>
                      <td className="px-4 py-3 text-right font-bold text-[#105C35]">
                        {formatINR(row.modal_price, language)}
                      </td>
                      <td className="px-4 py-3 text-right">{formatINR(row.max_price, language)}</td>
                      <td className="px-4 py-3 text-xs text-[#5A665A]">
                        <div>{row.market_date}</div>
                        <div className="text-[11px]">{row.source_code}</div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <SpeakPriceButton
                            commodityName={translateCommodityName(row.commodity_name, language)}
                            mandiName={row.mandi_name}
                            modalPrice={row.modal_price}
                            language={language}
                          />
                          <Link
                            href={`/trends?commodity_id=${row.commodity_id}&mandi_id=${row.mandi_id}`}
                            className="p-2 rounded-lg border border-[#DCE5DC] hover:bg-[#EAF6EE] text-[#168447]"
                            title={t("navTrends")}
                          >
                            <TrendingUp className="w-4 h-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => handleFavorite("commodity", row.commodity_id)}
                            className="p-2 rounded-lg border border-[#DCE5DC] hover:bg-[#EAF6EE] text-[#168447]"
                            title={t("favoriteCrops")}
                          >
                            <Heart className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards (Big product image + audio button for low-literacy accessibility) */}
          <div className="md:hidden space-y-3">
            {prices.map((row) => (
              <div
                key={row.id}
                className="bg-white border border-[#DCE5DC] rounded-xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <CommodityImage commodityName={row.commodity_name} size="md" />
                    <div>
                      <div className="font-bold text-base text-[#202820]">
                        {translateCommodityName(row.commodity_name, language)}
                        {row.variety ? ` (${row.variety})` : ""}
                      </div>
                      <div className="text-xs text-[#5A665A]">
                        {row.mandi_name} • {row.district_name}, {row.state_name}
                      </div>
                    </div>
                  </div>
                  <SpeakPriceButton
                    commodityName={translateCommodityName(row.commodity_name, language)}
                    mandiName={row.mandi_name}
                    modalPrice={row.modal_price}
                    language={language}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-center bg-[#F7F9F7] rounded-lg p-3">
                  <div>
                    <div className="text-[11px] text-[#5A665A]">{t("minPrice")}</div>
                    <div className="text-sm font-semibold">{formatINR(row.min_price, language)}</div>
                  </div>
                  <div className="bg-[#EAF6EE] rounded-md py-0.5">
                    <div className="text-[11px] text-[#105C35]">{t("modalPrice")}</div>
                    <div className="text-sm font-bold text-[#105C35]">
                      {formatINR(row.modal_price, language)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5A665A]">{t("maxPrice")}</div>
                    <div className="text-sm font-semibold">{formatINR(row.max_price, language)}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-[#5A665A]">
                  <span>{row.market_date}</span>
                  <Link
                    href={`/trends?commodity_id=${row.commodity_id}&mandi_id=${row.mandi_id}`}
                    className="text-[#168447] font-semibold inline-flex items-center gap-1"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    {t("navTrends")}
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {total > limit && (
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-4 py-2 rounded-lg border border-[#DCE5DC] bg-white text-sm disabled:opacity-50"
              >
                {t("previousPage")}
              </button>
              <span className="text-sm text-[#5A665A]">
                {t("pageLabel")} {page + 1} / {Math.ceil(total / limit)}
              </span>
              <button
                type="button"
                disabled={(page + 1) * limit >= total}
                onClick={() => setPage((p) => p + 1)}
                className="px-4 py-2 rounded-lg border border-[#DCE5DC] bg-white text-sm disabled:opacity-50"
              >
                {t("nextPage")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function PricesPage() {
  return (
    <Suspense fallback={<LoadingCard />}>
      <PricesSearchContent />
    </Suspense>
  );
}
