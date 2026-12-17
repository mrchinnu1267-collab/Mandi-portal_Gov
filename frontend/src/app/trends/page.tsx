"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, Info } from "lucide-react";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { CommodityImage } from "@/components/CommodityImage";
import { SearchableSelect } from "@/components/SearchableSelect";
import { getCommoditySearchAlias, translateCommodityName } from "@/i18n/localNames";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CommodityItem, PriceHistoryResponse, StateItem } from "@/types/api";

function TrendsContent() {
  const searchParams = useSearchParams();
  const { language, t } = useAuth();
  const WINDOWS = [
    { label: t("days7"), days: 7 },
    { label: t("days30"), days: 30 },
    { label: t("days90"), days: 90 },
    { label: t("months6"), days: 180 },
    { label: t("year1"), days: 365 },
  ];

  const [commodities, setCommodities] = useState<CommodityItem[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);
  const [commodityId, setCommodityId] = useState<string>(searchParams.get("commodity_id") || "");
  const [stateId, setStateId] = useState<string>(searchParams.get("state_id") || "");
  const [mandiId] = useState<string>(searchParams.get("mandi_id") || "");
  const [days, setDays] = useState<number>(30);

  const [history, setHistory] = useState<PriceHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: CommodityItem[] }>("/api/v1/commodities?limit=200", { cacheable: true }),
      apiFetch<{ items: StateItem[] }>("/api/v1/locations/states", { cacheable: true }),
    ])
      .then(([cRes, sRes]) => {
        setCommodities(cRes.items);
        setStates(sRes.items);
        if (!commodityId && cRes.items.length > 0) {
          setCommodityId(String(cRes.items[0].id));
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchHistory = useCallback(async () => {
    if (!commodityId) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ commodity_id: commodityId, days: String(days) });
    if (stateId) params.set("state_id", stateId);
    if (mandiId) params.set("mandi_id", mandiId);
    try {
      const res = await apiFetch<PriceHistoryResponse>(
        `/api/v1/prices/history?${params.toString()}`,
        { cacheable: true }
      );
      setHistory(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [commodityId, stateId, mandiId, days, t]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
          <BarChart3 className="w-6 h-6 text-[#168447]" />
          <span>{t("navTrends")}</span>
        </h1>
        <p className="text-sm text-[#5A665A]">
          Historical price movement across stored daily observations. Missing market days are never filled or interpolated.
        </p>
      </div>

      <div className="bg-white border border-[#DCE5DC] rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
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
              onChange={(val) => setCommodityId(val)}
              allowAll={false}
              searchPlaceholder={t("searchCommodityPlaceholder")}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("stateLabel")}
            </label>
            <SearchableSelect
              options={states.map((s) => ({ value: String(s.id), label: s.name }))}
              value={stateId}
              onChange={(val) => setStateId(val)}
              allLabel={t("allStates")}
              searchPlaceholder={t("searchStatePlaceholder")}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {WINDOWS.map((w) => (
            <button
              key={w.days}
              type="button"
              onClick={() => setDays(w.days)}
              className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                days === w.days
                  ? "bg-[#168447] text-white"
                  : "bg-[#F7F9F7] border border-[#DCE5DC] text-[#202820] hover:bg-[#EAF6EE]"
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchHistory} />}
      {loading && <LoadingCard label={t("loading")} />}

      {history && !loading && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("observationsLabel")}</div>
              <div className="text-lg font-bold text-[#202820] mt-0.5">
                {history.summary.observations}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("latestModalLabel")}</div>
              <div className="text-lg font-bold text-[#105C35] mt-0.5">
                {formatINR(history.summary.latest_modal_price, language)}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("periodLowLabel")}</div>
              <div className="text-lg font-bold text-[#202820] mt-0.5">
                {formatINR(history.summary.period_low_modal, language)}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("periodHighLabel")}</div>
              <div className="text-lg font-bold text-[#202820] mt-0.5">
                {formatINR(history.summary.period_high_modal, language)}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-3.5">
              <div className="text-xs text-[#5A665A]">{t("periodAvgLabel")}</div>
              <div className="text-lg font-bold text-[#202820] mt-0.5">
                {formatINR(history.summary.period_avg_modal, language)}
              </div>
            </div>
          </div>

          {history.points.length === 0 ? (
            <EmptyState
              title="No historical observations in this window"
              description="As daily syncs run over time, historical price points will accumulate here without fabricated backfill."
            />
          ) : (
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <CommodityImage commodityName={history.commodity_name} />
                  <h2 className="font-bold text-[#202820]">
                    {translateCommodityName(history.commodity_name, language)}
                    {history.mandi_name ? ` — ${history.mandi_name}` : ""}
                  </h2>
                </div>
                <span className="text-xs text-[#5A665A]">{t("unitQuintal")}</span>
              </div>
              <div className="w-full h-[340px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history.points} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE5DC" />
                    <XAxis dataKey="market_date" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="min_price"
                      name={t("minPrice")}
                      stroke="#5A665A"
                      strokeWidth={1.5}
                      dot={{ r: 3 }}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="modal_price"
                      name={t("modalPrice")}
                      stroke="#168447"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      connectNulls={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="max_price"
                      name={t("maxPrice")}
                      stroke="#E9A23B"
                      strokeWidth={1.5}
                      dot={{ r: 3 }}
                      connectNulls={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-start gap-2 text-xs text-[#5A665A] bg-[#F7F9F7] p-3 rounded-lg">
                <Info className="w-4 h-4 text-[#168447] shrink-0 mt-0.5" />
                <span>{history.data_notice || t("forecastNotice")}</span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function TrendsPage() {
  return (
    <Suspense fallback={<LoadingCard />}>
      <TrendsContent />
    </Suspense>
  );
}
