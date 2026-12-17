"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Plus, Power, Trash2 } from "lucide-react";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { SearchableSelect } from "@/components/SearchableSelect";
import { getCommoditySearchAlias, translateCommodityName } from "@/i18n/localNames";
import { formatINR } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  CommodityItem,
  NotificationItem,
  PriceAlertItem,
  StateItem,
} from "@/types/api";

export default function AlertsPage() {
  const { user, loading: authLoading, language, t } = useAuth();
  const [alerts, setAlerts] = useState<PriceAlertItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [commodities, setCommodities] = useState<CommodityItem[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);

  const [commodityId, setCommodityId] = useState("");
  const [stateId, setStateId] = useState("");
  const [alertType, setAlertType] = useState<
    "target_price" | "pct_increase" | "pct_decrease" | "new_record"
  >("target_price");
  const [condition, setCondition] = useState<"above" | "below">("above");
  const [targetPrice, setTargetPrice] = useState("2500");
  const [thresholdPct, setThresholdPct] = useState("10");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [aRes, nRes, cRes, sRes] = await Promise.all([
        apiFetch<{ items: PriceAlertItem[] }>("/api/v1/farmer/price-alerts"),
        apiFetch<{ items: NotificationItem[] }>("/api/v1/farmer/notifications"),
        apiFetch<{ items: CommodityItem[] }>("/api/v1/commodities?limit=200", { cacheable: true }),
        apiFetch<{ items: StateItem[] }>("/api/v1/locations/states", { cacheable: true }),
      ]);
      setAlerts(aRes.items);
      setNotifications(nRes.items);
      setCommodities(cRes.items);
      setStates(sRes.items);
      if (!commodityId && cRes.items[0]) {
        setCommodityId(String(cRes.items[0].id));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [user, commodityId, t]);

  useEffect(() => {
    if (!authLoading) loadData();
  }, [authLoading, loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commodityId) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/api/v1/farmer/price-alerts", {
        method: "POST",
        body: JSON.stringify({
          commodity_id: Number(commodityId),
          state_id: stateId ? Number(stateId) : null,
          alert_type: alertType,
          condition,
          target_price: Number(targetPrice || 1),
          threshold_pct:
            alertType === "pct_increase" || alertType === "pct_decrease"
              ? Number(thresholdPct)
              : null,
        }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setBusy(false);
    }
  };

  const toggleAlert = async (alert: PriceAlertItem) => {
    try {
      await apiFetch(`/api/v1/farmer/price-alerts/${alert.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !alert.is_active }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    }
  };

  const deleteAlert = async (id: number) => {
    try {
      await apiFetch(`/api/v1/farmer/price-alerts/${id}`, { method: "DELETE" });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch("/api/v1/farmer/notifications/read-all", { method: "POST" });
      await loadData();
    } catch {
      // ignore
    }
  };

  if (authLoading) return <LoadingCard />;
  if (!user) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-[#DCE5DC] rounded-2xl p-8 text-center space-y-4">
        <Bell className="w-10 h-10 text-[#168447] mx-auto" />
        <h1 className="text-xl font-bold">{t("navAlerts")}</h1>
        <p className="text-sm text-[#5A665A]">
          Sign in or register as a farmer to create target price alerts and receive notifications when daily mandi reports match your price.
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
          <Bell className="w-6 h-6 text-[#168447]" />
          <span>{t("navAlerts")}</span>
        </h1>
        <p className="text-sm text-[#5A665A]">
          Get notified when a newly reported daily modal price meets your target threshold.
        </p>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadData} />}

      {/* Create Alert Form */}
      <form
        onSubmit={handleCreate}
        className="bg-white border border-[#DCE5DC] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
      >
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

        <div>
          <label className="block text-xs font-medium text-[#5A665A] mb-1">
            {t("alertTypeLabel")}
          </label>
          <select
            value={alertType}
            onChange={(e) =>
              setAlertType(
                e.target.value as "target_price" | "pct_increase" | "pct_decrease" | "new_record"
              )
            }
            className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
          >
            <option value="target_price">{t("targetPriceOption")}</option>
            <option value="pct_increase">{t("pctIncreaseOption")}</option>
            <option value="pct_decrease">{t("pctDecreaseOption")}</option>
            <option value="new_record">{t("newRecordOption")}</option>
          </select>
        </div>

        {alertType === "target_price" && (
          <>
            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">Condition</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as "above" | "below")}
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
              >
                <option value="above">At or above (≥)</option>
                <option value="below">At or below (≤)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">
                Target Price (INR/qtl)
              </label>
              <input
                type="number"
                min={1}
                required
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
              />
            </div>
          </>
        )}

        {(alertType === "pct_increase" || alertType === "pct_decrease") && (
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              Threshold (%)
            </label>
            <input
              type="number"
              min={1}
              max={500}
              required
              value={thresholdPct}
              onChange={(e) => setThresholdPct(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#168447] hover:bg-[#105C35] text-white text-sm font-medium"
        >
          <Plus className="w-4 h-4" />
          <span>{t("createAlert")}</span>
        </button>
      </form>

      {loading && <LoadingCard />}

      {!loading && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Active Alerts */}
          <section className="space-y-3">
            <h2 className="font-bold text-lg text-[#202820]">
              {t("yourAlertsTitle")} ({alerts.length})
            </h2>
            {alerts.length === 0 ? (
              <EmptyState title={t("noAlertsYet")} />
            ) : (
              <div className="space-y-2.5">
                {alerts.map((a) => (
                  <div
                    key={a.id}
                    className="bg-white border border-[#DCE5DC] rounded-xl p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-[#202820]">
                        {a.commodity_name
                          ? translateCommodityName(a.commodity_name, language)
                          : `Commodity #${a.commodity_id}`}
                      </div>
                      <div className="text-xs text-[#5A665A]">
                        {a.alert_type === "pct_increase"
                          ? `Notify when modal price increases by ≥ ${a.threshold_pct ?? 10}%`
                          : a.alert_type === "pct_decrease"
                          ? `Notify when modal price decreases by ≥ ${a.threshold_pct ?? 10}%`
                          : a.alert_type === "new_record"
                          ? "Notify on any newly imported daily price record"
                          : `Notify when modal price is ${a.condition === "above" ? "≥" : "≤"} ${formatINR(
                              a.target_price,
                              language
                            )} / qtl`}
                        {a.mandi_name ? ` • ${a.mandi_name}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleAlert(a)}
                        className={`p-2 rounded-lg border text-xs ${
                          a.is_active
                            ? "bg-[#EAF6EE] border-[#168447] text-[#105C35]"
                            : "bg-[#F7F9F7] border-[#DCE5DC] text-[#5A665A]"
                        }`}
                        title={a.is_active ? "Pause alert" : "Activate alert"}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteAlert(a.id)}
                        className="p-2 rounded-lg border border-[#DCE5DC] text-red-600 hover:bg-red-50"
                        title="Delete alert"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Notifications Inbox */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg text-[#202820]">
                {t("notificationsTitle")} ({notifications.length})
              </h2>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#168447] hover:underline"
                >
                  <CheckCheck className="w-4 h-4" />
                  {t("markAllRead")}
                </button>
              )}
            </div>
            {notifications.length === 0 ? (
              <EmptyState title={t("noNotificationsYet")} />
            ) : (
              <div className="space-y-2.5">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`border rounded-xl p-4 ${
                      n.is_read
                        ? "bg-white border-[#DCE5DC]"
                        : "bg-[#EAF6EE] border-[#168447]"
                    }`}
                  >
                    <div className="font-semibold text-sm text-[#202820]">{n.title}</div>
                    <p className="text-xs text-[#5A665A] mt-1">{n.message}</p>
                    {n.created_at && (
                      <div className="text-[11px] text-[#5A665A] mt-2">
                        {new Date(n.created_at).toLocaleString("en-IN")}
                      </div>
                    )}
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
