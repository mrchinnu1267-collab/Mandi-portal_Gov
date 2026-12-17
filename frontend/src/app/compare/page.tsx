"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ExternalLink, GitCompare, Navigation } from "lucide-react";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { MandiContactLookup, MandiImage } from "@/components/MandiImage";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CommodityItem, CompareResponse, StateItem } from "@/types/api";

export default function ComparePage() {
  const { language, t } = useAuth();
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);
  const [commodityId, setCommodityId] = useState<string>("");
  const [stateId, setStateId] = useState<string>("");
  const [sortBy, setSortBy] = useState<"modal_desc" | "modal_asc" | "distance_asc">("modal_desc");
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [data, setData] = useState<CompareResponse | null>(null);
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
        if (cRes.items.length > 0) {
          setCommodityId(String(cRes.items[0].id));
        }
      })
      .catch(() => undefined);
  }, []);

  const runCompare = useCallback(async () => {
    if (!commodityId) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ commodity_id: commodityId, sort: sortBy, limit: "30" });
    if (stateId) params.set("state_id", stateId);
    if (coords) {
      params.set("latitude", String(coords.lat));
      params.set("longitude", String(coords.lon));
    }
    try {
      const res = await apiFetch<CompareResponse>(`/api/v1/prices/compare?${params.toString()}`, {
        cacheable: true,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [commodityId, stateId, sortBy, coords, t]);

  useEffect(() => {
    runCompare();
  }, [runCompare]);

  const requestLocation = () => {
    if (typeof window === "undefined" || !window.navigator.geolocation) return;
    window.navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setSortBy("distance_asc");
      },
      () => setError("Location permission denied. You can still compare prices by state.")
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
          <GitCompare className="w-6 h-6 text-[#168447]" />
          <span>{t("navCompare")}</span>
        </h1>
        <p className="text-sm text-[#5A665A]">
          Compare reported modal prices, spread, data freshness, and distance across mandis for the same crop.
        </p>
      </div>

      <div className="bg-white border border-[#DCE5DC] rounded-xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-[#5A665A] mb-1">
            {t("commodityLabel")}
          </label>
          <select
            value={commodityId}
            onChange={(e) => setCommodityId(e.target.value)}
            className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
          >
            {commodities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A665A] mb-1">
            {t("stateLabel")} (Optional)
          </label>
          <select
            value={stateId}
            onChange={(e) => setStateId(e.target.value)}
            className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
          >
            <option value="">All States</option>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5A665A] mb-1">Sort By</label>
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "modal_desc" | "modal_asc" | "distance_asc")
            }
            className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
          >
            <option value="modal_desc">Highest Modal Price</option>
            <option value="modal_asc">Lowest Modal Price</option>
            <option value="distance_asc">Nearest Distance</option>
          </select>
        </div>

        <button
          type="button"
          onClick={requestLocation}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-[#168447] text-[#168447] hover:bg-[#EAF6EE] text-sm font-medium"
        >
          <Navigation className="w-4 h-4" />
          <span>{coords ? "Location Active" : "Use My Location"}</span>
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={runCompare} />}
      {loading && <LoadingCard label={t("loading")} />}

      {data && !loading && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-4">
              <div className="text-xs text-[#5A665A]">Best Modal Price</div>
              <div className="text-xl font-bold text-[#105C35] mt-1">
                {formatINR(data.best_modal_price, language)}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-4">
              <div className="text-xs text-[#5A665A]">Average Modal Price</div>
              <div className="text-xl font-bold text-[#202820] mt-1">
                {formatINR(data.average_modal_price, language)}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-4">
              <div className="text-xs text-[#5A665A]">Mandis Compared</div>
              <div className="text-xl font-bold text-[#202820] mt-1">{data.total}</div>
            </div>
          </div>

          {data.items.length === 0 ? (
            <EmptyState title={t("noData")} />
          ) : (
            <div className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3">{t("mandiLabel")}</th>
                      <th className="px-4 py-3">{t("distanceLabel")}</th>
                      <th className="px-4 py-3 text-right">{t("minPrice")}</th>
                      <th className="px-4 py-3 text-right">{t("modalPrice")}</th>
                      <th className="px-4 py-3 text-right">{t("maxPrice")}</th>
                      <th className="px-4 py-3 text-right">{t("priceDiffLabel")}</th>
                      <th className="px-4 py-3">{t("freshnessLabel")}</th>
                      <th className="px-4 py-3 text-right">Map</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F4F0]">
                    {data.items.map((row) => (
                      <tr key={`${row.mandi_id}-${row.variety}`} className="hover:bg-[#F7F9F7]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <MandiImage
                              mandiName={row.mandi_name}
                              districtName={row.district_name}
                              stateName={row.state_name}
                              latitude={row.latitude}
                              longitude={row.longitude}
                              compact
                            />
                            <div>
                              <div className="font-medium text-[#202820]">{row.mandi_name}</div>
                              <div className="text-xs text-[#5A665A]">
                                {row.district_name}, {row.state_name}
                                {row.variety ? ` • ${row.variety}` : ""}
                              </div>
                              <div className="mt-0.5">
                                <MandiContactLookup
                                  mandiName={row.mandi_name}
                                  districtName={row.district_name}
                                  stateName={row.state_name}
                                />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#5A665A]">
                          {row.distance_km !== null ? `${row.distance_km} km` : "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatINR(row.min_price, language)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[#105C35]">
                          {formatINR(row.modal_price, language)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatINR(row.max_price, language)}
                        </td>
                        <td className="px-4 py-3 text-right text-xs">
                          {row.price_diff_from_best !== null
                            ? row.price_diff_from_best === 0
                              ? "Best"
                              : `${formatINR(row.price_diff_from_best, language)}`
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="px-2 py-0.5 rounded-full bg-[#EAF6EE] text-[#105C35]">
                            {row.freshness}
                          </span>
                          <div className="text-[11px] text-[#5A665A] mt-0.5">{row.market_date}</div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {row.external_directions_url ? (
                            <a
                              href={row.external_directions_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#168447] hover:underline"
                            >
                              <span>Directions</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-3 bg-[#F7F9F7] border-t border-[#DCE5DC] text-xs text-[#5A665A]">
                {data.disclaimer}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
