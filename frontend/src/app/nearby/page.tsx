"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, ExternalLink, MapPin, Navigation, X } from "lucide-react";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { CommodityImage, SpeakPriceButton } from "@/components/CommodityImage";
import { SearchableSelect } from "@/components/SearchableSelect";
import type { MapMandiItem } from "@/components/MandiMap";
import { getCommoditySearchAlias, getStateSearchAlias, translateCommodityName } from "@/i18n/localNames";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CommodityItem, DistrictItem, StateItem } from "@/types/api";

const MandiMap = dynamic(
  () => import("@/components/MandiMap").then((mod) => mod.MandiMap),
  { ssr: false, loading: () => <LoadingCard label="Loading map..." /> }
);

const MANDI_TYPES = [
  "APMC",
  "Rythu Bazar",
  "Uzhavar Sandhai",
  "Krishi Upaj Mandi",
  "Wholesale / Local Market",
];

export default function NearbyMandisPage() {
  const { language, t } = useAuth();
  const [mode, setMode] = useState<"all_map" | "nearby">("all_map");
  const [lat, setLat] = useState<number>(16.3067);
  const [lon, setLon] = useState<number>(80.4365);
  const [radiusKm, setRadiusKm] = useState<number>(150);

  const [states, setStates] = useState<StateItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);

  const [stateId, setStateId] = useState<string>("");
  const [districtId, setDistrictId] = useState<string>("");
  const [mandiType, setMandiType] = useState<string>("");
  const [mandiSearch, setMandiSearch] = useState<string>("");
  const [commodityId, setCommodityId] = useState<string>("");

  const [mandis, setMandis] = useState<MapMandiItem[]>([]);
  const [selectedMandi, setSelectedMandi] = useState<MapMandiItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  const fetchMandis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === "nearby") {
        const params = new URLSearchParams({
          latitude: String(lat),
          longitude: String(lon),
          radius_km: String(radiusKm),
          limit: "150",
        });
        if (commodityId) params.set("commodity_id", commodityId);
        const res = await apiFetch<{ items: MapMandiItem[] }>(
          `/api/v1/mandis/nearby?${params.toString()}`,
          { cacheable: true }
        );
        setMandis(res.items);
      } else {
        const params = new URLSearchParams({ limit: "400" });
        if (stateId) params.set("state_id", stateId);
        if (districtId) params.set("district_id", districtId);
        if (mandiType) params.set("mandi_type", mandiType);
        if (mandiSearch.trim()) params.set("search", mandiSearch.trim());
        if (commodityId) params.set("commodity_id", commodityId);
        const res = await apiFetch<{ items: MapMandiItem[] }>(
          `/api/v1/mandis/map?${params.toString()}`,
          { cacheable: true }
        );
        setMandis(res.items);
        if (res.items.length > 0 && res.items[0].latitude && res.items[0].longitude) {
          setLat(res.items[0].latitude);
          setLon(res.items[0].longitude);
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [mode, lat, lon, radiusKm, stateId, districtId, mandiType, mandiSearch, commodityId, t]);

  useEffect(() => {
    fetchMandis();
  }, [fetchMandis]);

  const useBrowserLocation = () => {
    if (typeof window === "undefined" || !window.navigator.geolocation) {
      setError(t("errorGeneric"));
      return;
    }
    window.navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(4)));
        setLon(Number(pos.coords.longitude.toFixed(4)));
        setMode("nearby");
      },
      () => setError(t("errorGeneric"))
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
            <MapPin className="w-6 h-6 text-[#168447]" />
            <span>{t("navNearby")}</span>
          </h1>
          <p className="text-sm text-[#5A665A]">{t("welcomeSubtitle")}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMode("all_map")}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium ${
              mode === "all_map"
                ? "bg-[#168447] text-white"
                : "bg-white border border-[#DCE5DC] text-[#202820]"
            }`}
          >
            {t("allMandiTypes")}
          </button>
          <button
            type="button"
            onClick={useBrowserLocation}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium ${
              mode === "nearby"
                ? "bg-[#168447] text-white"
                : "bg-white border border-[#168447] text-[#168447]"
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>{t("useMyLocation")}</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#DCE5DC] rounded-xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {mode === "all_map" ? (
          <>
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
                onChange={(val) => setDistrictId(val)}
                allLabel={t("allDistricts")}
                searchPlaceholder={t("searchDistrictPlaceholder")}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">
                {t("mandiTypeLabel")}
              </label>
              <select
                value={mandiType}
                onChange={(e) => setMandiType(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
              >
                <option value="">{t("allMandiTypes")}</option>
                {MANDI_TYPES.map((mt) => (
                  <option key={mt} value={mt}>
                    {mt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">
                {t("mandiLabel")}
              </label>
              <input
                type="text"
                value={mandiSearch}
                onChange={(e) => setMandiSearch(e.target.value)}
                placeholder={t("searchMandiPlaceholder")}
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
              />
            </div>
          </>
        ) : (
          <div className="sm:col-span-2 lg:col-span-4">
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              {t("radiusLabel")}: {radiusKm} km ({lat.toFixed(3)}, {lon.toFixed(3)})
            </label>
            <input
              type="range"
              min={25}
              max={500}
              step={25}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="w-full accent-[#168447]"
            />
          </div>
        )}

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

      {error && <ErrorBanner message={error} onRetry={fetchMandis} />}

      <MandiMap
        center={[lat, lon]}
        mandis={mandis}
        zoom={stateId || mode === "nearby" ? 8 : 5}
        onSelectMandi={(m) => setSelectedMandi(m)}
      />

      {/* Selected Market Information Panel */}
      {selectedMandi && (
        <div className="bg-white border-2 border-[#168447] rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-[#168447] uppercase">
                {t("selectedMarketLabel")} • {selectedMandi.mandi_type || "APMC"}
              </div>
              <h2 className="text-lg font-bold text-[#202820]">{selectedMandi.name}</h2>
              <p className="text-xs text-[#5A665A]">
                {selectedMandi.district_name}, {selectedMandi.state_name}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/prices?mandi_id=${selectedMandi.id}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#168447] text-white text-xs font-medium hover:bg-[#105C35]"
              >
                <span>{t("openMarketPricesBtn")}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setSelectedMandi(null)}
                className="p-1.5 rounded-lg border border-[#DCE5DC] text-[#5A665A]"
                aria-label="Close market panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {selectedMandi.latest_prices && selectedMandi.latest_prices.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {selectedMandi.latest_prices.map((p) => (
                <div
                  key={`${selectedMandi.id}-${p.commodity_id}`}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC] text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <CommodityImage commodityName={p.commodity_name} />
                    <div className="min-w-0">
                      <div className="font-semibold truncate">
                        {translateCommodityName(p.commodity_name, language)}
                      </div>
                      <div className="text-[11px] text-[#5A665A]">{p.market_date}</div>
                    </div>
                  </div>
                  <span className="font-bold text-[#105C35] shrink-0">
                    {formatINR(p.modal_price, language)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#5A665A]">{t("noData")}</p>
          )}
        </div>
      )}

      {/* Map Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#5A665A] bg-white border border-[#DCE5DC] rounded-xl px-4 py-2.5">
        <span className="font-semibold text-[#202820]">
          {t("mandisShownLabel")}: {mandis.length}
        </span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#168447]" /> APMC</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#0284C7]" /> Rythu Bazar</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#9333EA]" /> Uzhavar Sandhai</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" /> Krishi Upaj Mandi</span>
        <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#105C35]" /> Wholesale / Local</span>
      </div>

      {loading && <LoadingCard label={t("loading")} />}

      {!loading && mandis.length === 0 && <EmptyState title={t("noData")} />}

      {!loading && mandis.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {mandis.slice(0, 40).map((m) => (
            <div
              key={m.id}
              className="bg-white border border-[#DCE5DC] rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#202820]">{m.name}</div>
                  <div className="text-xs text-[#5A665A]">
                    {m.mandi_type ? `${m.mandi_type} • ` : ""}
                    {m.district_name}, {m.state_name}
                    {m.latitude === null ? ` • ${t("mapLocationUnavailable")}` : ""}
                  </div>
                </div>
                {m.distance_km !== undefined && (
                  <span className="px-2.5 py-1 rounded-full bg-[#EAF6EE] text-[#105C35] text-xs font-semibold shrink-0">
                    {m.distance_km} km
                  </span>
                )}
              </div>

              {m.latest_prices && m.latest_prices.length > 0 ? (
                <div className="space-y-2 bg-[#F7F9F7] rounded-lg p-3">
                  {m.latest_prices.map((p) => (
                    <div
                      key={`${m.id}-${p.commodity_id}`}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CommodityImage commodityName={p.commodity_name} />
                        <span className="font-medium text-[#202820] truncate">
                          {translateCommodityName(p.commodity_name, language)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[#105C35] font-bold">
                          {formatINR(p.modal_price, language)} / qtl
                        </span>
                        <SpeakPriceButton
                          commodityName={translateCommodityName(p.commodity_name, language)}
                          mandiName={m.name}
                          modalPrice={p.modal_price}
                          language={language}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[#5A665A]">{t("noDataShort")}</div>
              )}

              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/prices?mandi_id=${m.id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#168447] hover:underline"
                >
                  <span>{t("openMarketPricesBtn")}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                {m.external_directions_url && (
                  <a
                    href={m.external_directions_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5A665A] hover:underline"
                  >
                    <span>{t("directionsLabel")}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
