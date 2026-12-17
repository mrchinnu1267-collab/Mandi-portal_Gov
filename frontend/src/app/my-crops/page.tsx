"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Calculator, GitCompare, Heart, Trash2, User, Wheat } from "lucide-react";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { translateCommodityName } from "@/i18n/localNames";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

interface SavedComparison {
  id: number;
  title: string;
  commodity_id: number;
  commodity_name: string | null;
  mandi_ids: number[];
  mandi_names: string[];
  notes: string | null;
  created_at: string | null;
}

interface SellingEstimateItem {
  id: number;
  commodity_name: string | null;
  mandi_name: string | null;
  quantity_entered: number;
  unit_entered: string;
  expected_price_per_quintal: number;
  gross_value: number;
  estimated_net_realization: number;
  created_at: string | null;
}

export default function MyCropsPage() {
  const { user, loading: authLoading, language, refreshUser, t } = useAuth();
  const [comparisons, setComparisons] = useState<SavedComparison[]>([]);
  const [estimates, setEstimates] = useState<SellingEstimateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [compRes, estRes] = await Promise.all([
        apiFetch<{ items: SavedComparison[] }>("/api/v1/farmer/saved-comparisons"),
        apiFetch<{ items: SellingEstimateItem[] }>("/api/v1/farmer/selling-estimates"),
      ]);
      setComparisons(compRes.items);
      setEstimates(estRes.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [user, t]);

  useEffect(() => {
    if (!authLoading) loadData();
  }, [authLoading, loadData]);

  const removeFavorite = async (entityType: "commodity" | "mandi", entityId: number) => {
    try {
      await apiFetch(`/api/v1/farmer/favorites/${entityType}/${entityId}`, { method: "DELETE" });
      await refreshUser();
    } catch {
      // ignore
    }
  };

  const removeComparison = async (id: number) => {
    try {
      await apiFetch(`/api/v1/farmer/saved-comparisons/${id}`, { method: "DELETE" });
      await loadData();
    } catch {
      // ignore
    }
  };

  if (authLoading) return <LoadingCard />;
  if (!user) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-[#DCE5DC] rounded-2xl p-8 text-center space-y-4">
        <Wheat className="w-10 h-10 text-[#168447] mx-auto" />
        <h1 className="text-xl font-bold">{t("navMyCrops")}</h1>
        <p className="text-sm text-[#5A665A]">
          Sign in to manage your selected crops, favorite mandis, saved comparisons, and selling estimates.
        </p>
        <div className="flex justify-center gap-3">
          <Link
            href="/login"
            className="px-5 py-2.5 rounded-xl bg-[#168447] text-white text-sm font-medium"
          >
            {t("navLogin")}
          </Link>
          <Link
            href="/register"
            className="px-5 py-2.5 rounded-xl border border-[#168447] text-[#168447] text-sm font-medium"
          >
            {t("navRegister")}
          </Link>
        </div>
      </div>
    );
  }

  const favCommodities = (user.favorites || []).filter((f) => f.entity_type === "commodity");
  const favMandis = (user.favorites || []).filter((f) => f.entity_type === "mandi");

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
            <Wheat className="w-6 h-6 text-[#168447]" />
            <span>{t("navMyCrops")}</span>
          </h1>
          <p className="text-sm text-[#5A665A]">
            Your watched crops, favorite mandis, saved comparisons, and selling estimate history.
          </p>
        </div>
        <Link
          href="/profile"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#DCE5DC] bg-white hover:bg-[#EAF6EE] text-sm font-medium text-[#105C35]"
        >
          <User className="w-4 h-4" />
          <span>{t("editProfileBtn")}</span>
        </Link>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}
      {loading && <LoadingCard />}

      {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Favorite Commodities */}
          <section className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#202820] flex items-center gap-2">
                <Heart className="w-4 h-4 text-[#168447]" />
                <span>{t("selectedCropsTitle")} ({favCommodities.length})</span>
              </h2>
              <Link href="/prices" className="text-xs text-[#168447] hover:underline">
                {t("addFromPrices")}
              </Link>
            </div>
            {favCommodities.length === 0 ? (
              <EmptyState title={t("noFavCrops")} />
            ) : (
              <div className="space-y-2">
                {favCommodities.map((fav) => (
                  <div
                    key={fav.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC]"
                  >
                    <Link
                      href={`/prices?commodity_id=${fav.entity_id}`}
                      className="text-sm font-medium text-[#105C35] hover:underline"
                    >
                      {fav.name ? translateCommodityName(fav.name, language) : `Commodity #${fav.entity_id}`}
                    </Link>
                    <button
                      type="button"
                      onClick={() => removeFavorite("commodity", fav.entity_id)}
                      className="text-red-600 hover:text-red-800 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Favorite Mandis */}
          <section className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#202820] flex items-center gap-2">
                <Heart className="w-4 h-4 text-[#E9A23B]" />
                <span>{t("favoriteMandisTitle")} ({favMandis.length})</span>
              </h2>
              <Link href="/prices" className="text-xs text-[#168447] hover:underline">
                {t("addFromPrices")}
              </Link>
            </div>
            {favMandis.length === 0 ? (
              <EmptyState title={t("noFavMandis")} />
            ) : (
              <div className="space-y-2">
                {favMandis.map((fav) => (
                  <div
                    key={fav.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC]"
                  >
                    <Link
                      href={`/prices?mandi_id=${fav.entity_id}`}
                      className="text-sm font-medium text-[#105C35] hover:underline"
                    >
                      {fav.name || `Mandi #${fav.entity_id}`}
                    </Link>
                    <button
                      type="button"
                      onClick={() => removeFavorite("mandi", fav.entity_id)}
                      className="text-red-600 hover:text-red-800 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Saved Comparisons */}
          <section className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#202820] flex items-center gap-2">
                <GitCompare className="w-4 h-4 text-[#168447]" />
                <span>{t("savedComparisonsTitle")} ({comparisons.length})</span>
              </h2>
              <Link href="/compare" className="text-xs text-[#168447] hover:underline">
                {t("compareAction")} →
              </Link>
            </div>
            {comparisons.length === 0 ? (
              <EmptyState title={t("noSavedComp")} />
            ) : (
              <div className="space-y-2">
                {comparisons.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC]"
                  >
                    <div>
                      <div className="text-sm font-semibold">{c.title}</div>
                      <div className="text-xs text-[#5A665A]">
                        {c.commodity_name ? translateCommodityName(c.commodity_name, language) : ""} •{" "}
                        {c.mandi_names.join(", ") || `${c.mandi_ids.length} mandis`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeComparison(c.id)}
                      className="text-red-600 hover:text-red-800 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Selling Estimates */}
          <section className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-[#202820] flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#E9A23B]" />
                <span>{t("recentEstimatesTitle")} ({estimates.length})</span>
              </h2>
              <Link href="/calculator" className="text-xs text-[#168447] hover:underline">
                {t("calcAction")} →
              </Link>
            </div>
            {estimates.length === 0 ? (
              <EmptyState title={t("noSavedEst")} />
            ) : (
              <div className="space-y-2">
                {estimates.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC] text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#202820]">
                        {e.commodity_name ? translateCommodityName(e.commodity_name, language) : "Crop"} (
                        {e.quantity_entered} {e.unit_entered})
                      </div>
                      <div className="text-[#5A665A]">
                        {e.mandi_name || "General"} • Gross: {formatINR(e.gross_value, language)}
                      </div>
                    </div>
                    <div className="text-right font-bold text-[#105C35]">
                      Net: {formatINR(e.estimated_net_realization, language)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
