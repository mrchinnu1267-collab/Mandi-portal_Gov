"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Info, TrendingUp } from "lucide-react";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { CommodityImage } from "@/components/CommodityImage";
import { SearchableSelect } from "@/components/SearchableSelect";
import { getCommoditySearchAlias, translateCommodityName } from "@/i18n/localNames";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CommodityItem, StateItem } from "@/types/api";

interface IntelligenceResponse {
  latest_market_date: string | null;
  counts: {
    reporting_coverage_pct: number;
    mandis_reporting: number;
    daily_price_records: number;
  };
  highest_modal_markets: Array<{
    mandi_id: number;
    mandi_name: string;
    district_name: string;
    state_name: string;
    commodity_name: string;
    modal_price: number | null;
    min_price: number | null;
    max_price: number | null;
    arrival_qty: number | null;
    market_date: string;
  }>;
  top_gainers: Array<{
    commodity_name: string;
    mandi_name: string;
    state_name: string;
    previous_modal: number;
    latest_modal: number;
    pct_change: number;
  }>;
  top_losers: Array<{
    commodity_name: string;
    mandi_name: string;
    state_name: string;
    previous_modal: number;
    latest_modal: number;
    pct_change: number;
  }>;
  historical_volatility: Array<{
    commodity_id: number;
    commodity_name: string;
    observations: number;
    avg_modal_price: number | null;
    min_modal_price: number | null;
    max_modal_price: number | null;
    volatility_pct: number | null;
  }>;
  arrival_price_observations: Array<{
    mandi_name: string;
    commodity_name: string;
    arrival_qty: number | null;
    modal_price: number | null;
    market_date: string;
  }>;
  methodology_note: string;
}

export default function MarketIntelligencePage() {
  const { language, t } = useAuth();
  const [states, setStates] = useState<StateItem[]>([]);
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);
  const [stateId, setStateId] = useState("");
  const [commodityId, setCommodityId] = useState("");
  const [data, setData] = useState<IntelligenceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ items: StateItem[] }>("/api/v1/locations/states", { cacheable: true }),
      apiFetch<{ items: CommodityItem[] }>("/api/v1/commodities?limit=150", { cacheable: true }),
    ])
      .then(([sRes, cRes]) => {
        setStates(sRes.items);
        setCommodities(cRes.items);
      })
      .catch(() => undefined);
  }, []);

  const loadIntelligence = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (stateId) params.set("state_id", stateId);
    if (commodityId) params.set("commodity_id", commodityId);
    try {
      const res = await apiFetch<IntelligenceResponse>(
        `/api/v1/analytics/intelligence?${params.toString()}`,
        { cacheable: true }
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [stateId, commodityId, t]);

  useEffect(() => {
    loadIntelligence();
  }, [loadIntelligence]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
          <TrendingUp className="w-6 h-6 text-[#168447]" />
          <span>{t("navIntelligence")}</span>
        </h1>
        <p className="text-sm text-[#5A665A]">
          Explainable market insights derived strictly from stored daily-reported dataset records.
        </p>
      </div>

      <div className="bg-white border border-[#DCE5DC] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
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
            allLabel={t("allCommodities")}
            searchPlaceholder={t("searchCommodityPlaceholder")}
          />
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadIntelligence} />}
      {loading && <LoadingCard label={t("loading")} />}

      {data && !loading && (
        <>
          {/* Highest Modal Markets */}
          <section className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE5DC] flex items-center justify-between">
              <h2 className="font-bold text-[#202820]">
                {t("highestModalMarkets")} ({data.latest_market_date || "—"})
              </h2>
            </div>
            {data.highest_modal_markets.length === 0 ? (
              <div className="p-6">
                <EmptyState title={t("noData")} />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3">{t("mandiLabel")}</th>
                      <th className="px-4 py-3">{t("commodityLabel")}</th>
                      <th className="px-4 py-3 text-right">{t("minPrice")}</th>
                      <th className="px-4 py-3 text-right">{t("modalPrice")}</th>
                      <th className="px-4 py-3 text-right">{t("maxPrice")}</th>
                      <th className="px-4 py-3 text-right">{t("arrivalQty")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F4F0]">
                    {data.highest_modal_markets.map((m, idx) => (
                      <tr key={`${m.mandi_id}-${idx}`}>
                        <td className="px-4 py-3">
                          <div className="font-medium">{m.mandi_name}</div>
                          <div className="text-xs text-[#5A665A]">
                            {m.district_name}, {m.state_name}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <CommodityImage commodityName={m.commodity_name} />
                            <span>{translateCommodityName(m.commodity_name, language)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">{formatINR(m.min_price, language)}</td>
                        <td className="px-4 py-3 text-right font-bold text-[#105C35]">
                          {formatINR(m.modal_price, language)}
                        </td>
                        <td className="px-4 py-3 text-right">{formatINR(m.max_price, language)}</td>
                        <td className="px-4 py-3 text-right text-xs text-[#5A665A]">
                          {m.arrival_qty !== null ? `${m.arrival_qty} T` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Gainers & Losers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
              <h2 className="font-bold text-[#105C35] flex items-center gap-2">
                <ArrowUpRight className="w-5 h-5" />
                <span>{t("recentIncreases")}</span>
              </h2>
              {data.top_gainers.length === 0 ? (
                <p className="text-xs text-[#5A665A]">
                  Requires at least two reporting dates per mandi &amp; crop to compute day-over-day movement.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.top_gainers.map((g, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-[#EAF6EE]"
                    >
                      <div>
                        <div className="font-semibold text-[#202820]">
                          {translateCommodityName(g.commodity_name, language)}
                        </div>
                        <div className="text-[#5A665A]">
                          {g.mandi_name}, {g.state_name}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-[#105C35]">+{g.pct_change}%</div>
                        <div className="text-[#5A665A]">
                          {formatINR(g.previous_modal, language)} → {formatINR(g.latest_modal, language)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
              <h2 className="font-bold text-amber-800 flex items-center gap-2">
                <ArrowDownRight className="w-5 h-5" />
                <span>{t("recentDecreases")}</span>
              </h2>
              {data.top_losers.length === 0 ? (
                <p className="text-xs text-[#5A665A]">
                  Requires at least two reporting dates per mandi &amp; crop to compute day-over-day movement.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.top_losers.map((l, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between text-xs p-2.5 rounded-lg bg-amber-50 border border-amber-200"
                    >
                      <div>
                        <div className="font-semibold text-[#202820]">
                          {translateCommodityName(l.commodity_name, language)}
                        </div>
                        <div className="text-[#5A665A]">
                          {l.mandi_name}, {l.state_name}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-amber-900">{l.pct_change}%</div>
                        <div className="text-[#5A665A]">
                          {formatINR(l.previous_modal, language)} → {formatINR(l.latest_modal, language)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Historical Volatility */}
          {data.historical_volatility.length > 0 && (
            <section className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#DCE5DC] flex items-center gap-2">
                <Activity className="w-5 h-5 text-[#168447]" />
                <h2 className="font-bold text-[#202820]">{t("historicalVolatility")}</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3">{t("commodityLabel")}</th>
                      <th className="px-4 py-3 text-right">{t("observationsLabel")}</th>
                      <th className="px-4 py-3 text-right">{t("periodLowLabel")}</th>
                      <th className="px-4 py-3 text-right">{t("periodAvgLabel")}</th>
                      <th className="px-4 py-3 text-right">{t("periodHighLabel")}</th>
                      <th className="px-4 py-3 text-right">{t("volatilityCvLabel")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F4F0]">
                    {data.historical_volatility.map((v) => (
                      <tr key={v.commodity_id}>
                        <td className="px-4 py-3 font-medium">
                          {translateCommodityName(v.commodity_name, language)}
                        </td>
                        <td className="px-4 py-3 text-right">{v.observations}</td>
                        <td className="px-4 py-3 text-right">
                          {formatINR(v.min_modal_price, language)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-[#105C35]">
                          {formatINR(v.avg_modal_price, language)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatINR(v.max_modal_price, language)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {v.volatility_pct !== null ? `${v.volatility_pct}%` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <div className="flex items-start gap-2 text-xs text-[#5A665A] bg-white border border-[#DCE5DC] p-3.5 rounded-xl">
            <Info className="w-4 h-4 text-[#168447] shrink-0 mt-0.5" />
            <span>{data.methodology_note}</span>
          </div>
        </>
      )}
    </div>
  );
}
