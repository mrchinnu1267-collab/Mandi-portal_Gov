"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ExternalLink, MapPin, Navigation } from "lucide-react";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { MandiContactLookup, MandiImage } from "@/components/MandiImage";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { CommodityItem, MandiItem } from "@/types/api";

const MandiMap = dynamic(
  () => import("@/components/MandiMap").then((mod) => mod.MandiMap),
  { ssr: false, loading: () => <LoadingCard label="Loading interactive map..." /> }
);

const HUB_PRESETS = [
  { label: "Indore, MP", lat: 22.7196, lon: 75.8577 },
  { label: "Pune, MH", lat: 18.5204, lon: 73.8567 },
  { label: "Lucknow, UP", lat: 26.8467, lon: 80.9462 },
  { label: "Guntur, AP", lat: 16.3067, lon: 80.4365 },
  { label: "Ludhiana, PB", lat: 30.901, lon: 75.8573 },
  { label: "Jaipur, RJ", lat: 26.9124, lon: 75.7873 },
];

export default function NearbyMandisPage() {
  const { language, t } = useAuth();
  const [lat, setLat] = useState<number>(22.7196);
  const [lon, setLon] = useState<number>(75.8577);
  const [radiusKm, setRadiusKm] = useState<number>(120);
  const [commodityId, setCommodityId] = useState<string>("");
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);
  const [mandis, setMandis] = useState<MandiItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string>("");

  useEffect(() => {
    apiFetch<{ items: CommodityItem[] }>("/api/v1/commodities?limit=150", { cacheable: true })
      .then((res) => setCommodities(res.items))
      .catch(() => undefined);
  }, []);

  const fetchNearby = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      radius_km: String(radiusKm),
      limit: "25",
    });
    if (commodityId) params.set("commodity_id", commodityId);
    try {
      const res = await apiFetch<{ items: MandiItem[]; note: string }>(
        `/api/v1/mandis/nearby?${params.toString()}`,
        { cacheable: true }
      );
      setMandis(res.items);
      setNote(res.note);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [lat, lon, radiusKm, commodityId, t]);

  useEffect(() => {
    fetchNearby();
  }, [fetchNearby]);

  const useBrowserLocation = () => {
    if (typeof window === "undefined" || !window.navigator.geolocation) {
      setError("Geolocation is not supported by your browser.");
      return;
    }
    window.navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Number(pos.coords.latitude.toFixed(4)));
        setLon(Number(pos.coords.longitude.toFixed(4)));
      },
      () => setError("Unable to access GPS location. Choose a regional preset below.")
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
          <MapPin className="w-6 h-6 text-[#168447]" />
          <span>{t("navNearby")}</span>
        </h1>
        <p className="text-sm text-[#5A665A]">
          Discover mandis near your location on the map. Remember: the nearest mandi does not always offer the highest price.
        </p>
      </div>

      <div className="bg-white border border-[#DCE5DC] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={useBrowserLocation}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#168447] hover:bg-[#105C35] text-white text-sm font-medium"
          >
            <Navigation className="w-4 h-4" />
            <span>Use My GPS Location</span>
          </button>
          {HUB_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setLat(preset.lat);
                setLon(preset.lon);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                Math.abs(lat - preset.lat) < 0.05 && Math.abs(lon - preset.lon) < 0.05
                  ? "bg-[#EAF6EE] border-[#168447] text-[#105C35]"
                  : "border-[#DCE5DC] text-[#5A665A] hover:bg-[#F7F9F7]"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              Radius: {radiusKm} km
            </label>
            <input
              type="range"
              min={25}
              max={300}
              step={25}
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="w-full accent-[#168447]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              Filter by Commodity (Optional)
            </label>
            <select
              value={commodityId}
              onChange={(e) => setCommodityId(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
            >
              <option value="">Any Commodity</option>
              {commodities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end text-xs text-[#5A665A] pb-2">
            Coordinates: {lat.toFixed(4)}, {lon.toFixed(4)}
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={fetchNearby} />}

      <MandiMap center={[lat, lon]} mandis={mandis} />

      {note && (
        <div className="bg-[#EAF6EE] border border-[#CBE4D3] text-[#105C35] rounded-xl px-4 py-2.5 text-xs">
          {note}
        </div>
      )}

      {loading && <LoadingCard label={t("loading")} />}

      {!loading && mandis.length === 0 && (
        <EmptyState
          title="No geocoded mandis within this radius"
          description="Try increasing the search radius or selecting another regional hub."
        />
      )}

      {!loading && mandis.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {mandis.map((m) => (
            <div
              key={m.id}
              className="bg-white border border-[#DCE5DC] rounded-xl p-4 flex flex-col justify-between gap-3"
            >
              <MandiImage
                mandiName={m.name}
                districtName={m.district_name}
                stateName={m.state_name}
                latitude={m.latitude}
                longitude={m.longitude}
              />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#202820]">{m.name}</div>
                  <div className="text-xs text-[#5A665A]">
                    {m.district_name}, {m.state_name}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#EAF6EE] text-[#105C35] text-xs font-semibold shrink-0">
                  {m.distance_km} km
                </span>
              </div>

              {m.latest_prices && m.latest_prices.length > 0 ? (
                <div className="space-y-1.5 bg-[#F7F9F7] rounded-lg p-3">
                  {m.latest_prices.map((p) => (
                    <div
                      key={`${m.id}-${p.commodity_id}`}
                      className="flex items-center justify-between text-xs"
                    >
                      <span className="font-medium text-[#202820]">{p.commodity_name}</span>
                      <span className="text-[#105C35] font-bold">
                        {formatINR(p.modal_price, language)} / qtl ({p.market_date})
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-[#5A665A]">No recent daily prices reported.</div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <MandiContactLookup
                  mandiName={m.name}
                  districtName={m.district_name}
                  stateName={m.state_name}
                />
                {m.external_directions_url && (
                  <a
                    href={m.external_directions_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#168447] hover:underline"
                  >
                    <span>Open Directions in Google Maps</span>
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
