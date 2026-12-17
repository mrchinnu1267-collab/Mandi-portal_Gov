"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Trash2, User } from "lucide-react";
import { ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { LANGUAGES } from "@/i18n/translations";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { DistrictItem, LanguageCode, MandiItem, StateItem } from "@/types/api";

export default function ProfilePage() {
  const { user, loading: authLoading, refreshUser, t } = useAuth();
  const [states, setStates] = useState<StateItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [mandis, setMandis] = useState<MandiItem[]>([]);

  const [fullName, setFullName] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>("en");
  const [stateId, setStateId] = useState("");
  const [districtId, setDistrictId] = useState("");
  const [mandiId, setMandiId] = useState("");
  const [village, setVillage] = useState("");
  const [inAppNotify, setInAppNotify] = useState(true);
  const [emailNotify, setEmailNotify] = useState(false);

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ items: StateItem[] }>("/api/v1/locations/states", { cacheable: true })
      .then((res) => setStates(res.items))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setPreferredLanguage(user.preferred_language || "en");
      setStateId(user.state_id ? String(user.state_id) : "");
      setDistrictId(user.district_id ? String(user.district_id) : "");
      setMandiId(user.mandi_id ? String(user.mandi_id) : "");
      setVillage(user.village || "");
      setInAppNotify(Boolean(user.notification_preferences?.in_app ?? true));
      setEmailNotify(Boolean(user.notification_preferences?.email ?? false));
    }
  }, [user]);

  useEffect(() => {
    if (!stateId) {
      setDistricts([]);
      return;
    }
    apiFetch<{ items: DistrictItem[] }>(`/api/v1/locations/districts?state_id=${stateId}`)
      .then((res) => setDistricts(res.items))
      .catch(() => setDistricts([]));
  }, [stateId]);

  useEffect(() => {
    if (!districtId) {
      setMandis([]);
      return;
    }
    apiFetch<{ items: MandiItem[] }>(`/api/v1/mandis?district_id=${districtId}&limit=200`)
      .then((res) => setMandis(res.items))
      .catch(() => setMandis([]));
  }, [districtId]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        full_name: fullName,
        preferred_language: preferredLanguage,
        village: village || null,
        notification_preferences: { in_app: inAppNotify, email: emailNotify },
      };
      if (user && ["farmer", "public_user"].includes(user.role)) {
        payload.state_id = stateId ? Number(stateId) : null;
        payload.district_id = districtId ? Number(districtId) : null;
        payload.mandi_id = mandiId ? Number(mandiId) : null;
      }
      await apiFetch("/api/v1/farmer/profile", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      await refreshUser();
      setMessage("Profile updated successfully.");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setSaving(false);
    }
  };

  const removeFavorite = async (id: number) => {
    try {
      await apiFetch(`/api/v1/farmer/favorites/${id}`, { method: "DELETE" });
      await refreshUser();
    } catch {
      // ignore
    }
  };

  if (authLoading) return <LoadingCard />;
  if (!user) {
    return (
      <div className="max-w-md mx-auto bg-white border border-[#DCE5DC] rounded-2xl p-8 text-center space-y-4">
        <User className="w-10 h-10 text-[#168447] mx-auto" />
        <h1 className="text-xl font-bold">{t("navProfile")}</h1>
        <p className="text-sm text-[#5A665A]">Sign in to manage your farmer profile and preferences.</p>
        <Link
          href="/login"
          className="inline-block px-5 py-2.5 rounded-xl bg-[#168447] text-white text-sm font-medium"
        >
          {t("navLogin")}
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#202820]">{t("navProfile")}</h1>
        <p className="text-sm text-[#5A665A]">
          Role: <strong className="text-[#105C35]">{user.role}</strong> • {user.email}
        </p>
      </div>

      {error && <ErrorBanner message={error} />}
      {message && (
        <div className="bg-[#EAF6EE] border border-[#CBE4D3] text-[#105C35] rounded-xl px-4 py-2.5 text-sm">
          {message}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white border border-[#DCE5DC] rounded-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">
              Preferred Language
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as LanguageCode)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeLabel} ({l.label})
                </option>
              ))}
            </select>
          </div>

          {["farmer", "public_user"].includes(user.role) && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#5A665A] mb-1">
                  {t("stateLabel")}
                </label>
                <select
                  value={stateId}
                  onChange={(e) => {
                    setStateId(e.target.value);
                    setDistrictId("");
                    setMandiId("");
                  }}
                  className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
                >
                  <option value="">Select State</option>
                  {states.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A665A] mb-1">
                  {t("districtLabel")}
                </label>
                <select
                  value={districtId}
                  disabled={!stateId}
                  onChange={(e) => {
                    setDistrictId(e.target.value);
                    setMandiId("");
                  }}
                  className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white disabled:bg-[#F7F9F7]"
                >
                  <option value="">Select District</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A665A] mb-1">
                  Preferred Mandi
                </label>
                <select
                  value={mandiId}
                  disabled={!districtId}
                  onChange={(e) => setMandiId(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white disabled:bg-[#F7F9F7]"
                >
                  <option value="">Select Mandi</option>
                  {mandis.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#5A665A] mb-1">
                  Village (Optional)
                </label>
                <input
                  type="text"
                  value={village}
                  onChange={(e) => setVillage(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
                />
              </div>
            </>
          )}
        </div>

        <div className="pt-2 space-y-2">
          <div className="text-xs font-medium text-[#5A665A]">Notification Preferences</div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={inAppNotify}
              onChange={(e) => setInAppNotify(e.target.checked)}
              className="accent-[#168447]"
            />
            <span>In-app price alert notifications</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={emailNotify}
              onChange={(e) => setEmailNotify(e.target.checked)}
              className="accent-[#168447]"
            />
            <span>Email notifications (when email delivery is configured)</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-[#168447] hover:bg-[#105C35] text-white text-sm font-medium"
        >
          {saving ? "Saving..." : t("saveChanges")}
        </button>
      </form>

      {/* Saved Favorites */}
      <div className="bg-white border border-[#DCE5DC] rounded-2xl p-6 space-y-3">
        <h2 className="font-bold text-[#202820]">Saved Favorites</h2>
        {!user.favorites || user.favorites.length === 0 ? (
          <p className="text-sm text-[#5A665A]">
            No favorites saved yet. Click the heart icon on any commodity in Mandi Prices.
          </p>
        ) : (
          <div className="space-y-2">
            {user.favorites.map((fav) => (
              <div
                key={fav.id}
                className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC]"
              >
                <span className="text-sm font-medium">
                  {fav.name || `#${fav.entity_id}`}{" "}
                  <span className="text-xs text-[#5A665A]">({fav.entity_type})</span>
                </span>
                <button
                  type="button"
                  onClick={() => removeFavorite(fav.id)}
                  className="text-red-600 hover:text-red-800 p-1"
                  title="Remove favorite"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
