"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { LANGUAGES, getTranslation, type TranslationKey } from "@/i18n/translations";
import { apiFetch, getStoredToken, setStoredToken } from "@/lib/api";
import type { AuthResponse, LanguageCode, UserProfileData } from "@/types/api";

const LANG_KEY = "bmc_language";

function normalizeUser(raw: UserProfileData & { profile?: Partial<UserProfileData> }): UserProfileData {
  const p = raw.profile || {};
  return {
    ...raw,
    preferred_language: (p.preferred_language || raw.preferred_language || "en") as LanguageCode,
    state_id: p.state_id ?? raw.state_id ?? null,
    state_name: p.state_name ?? raw.state_name ?? null,
    district_id: p.district_id ?? raw.district_id ?? null,
    district_name: p.district_name ?? raw.district_name ?? null,
    mandi_id: p.mandi_id ?? raw.mandi_id ?? null,
    mandi_name: p.mandi_name ?? raw.mandi_name ?? null,
    village: p.village ?? raw.village ?? null,
    notification_preferences: p.notification_preferences || raw.notification_preferences || {
      in_app: true,
      email: false,
    },
  };
}

interface AuthContextValue {
  user: UserProfileData | null;
  loading: boolean;
  language: LanguageCode;
  isOnline: boolean;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: TranslationKey) => string;
  login: (email: string, password: string) => Promise<UserProfileData>;
  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    preferred_language: LanguageCode;
  }) => Promise<UserProfileData>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [language, setLanguageState] = useState<LanguageCode>("en");
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(window.navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    const savedLang = window.localStorage.getItem(LANG_KEY) as LanguageCode | null;
    if (savedLang && LANGUAGES.some((l) => l.code === savedLang)) {
      setLanguageState(savedLang);
    }

    if ("serviceWorker" in window.navigator) {
      window.navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{ user: UserProfileData }>("/api/v1/auth/me");
      const normalized = normalizeUser(res.user);
      setUser(normalized);
      if (normalized.preferred_language) {
        setLanguageState(normalized.preferred_language);
        if (typeof window !== "undefined") {
          window.localStorage.setItem(LANG_KEY, normalized.preferred_language);
        }
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const setLanguage = useCallback(
    (lang: LanguageCode) => {
      setLanguageState(lang);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LANG_KEY, lang);
      }
      if (user && getStoredToken()) {
        apiFetch("/api/v1/farmer/profile", {
          method: "PATCH",
          body: JSON.stringify({ preferred_language: lang }),
        }).catch(() => undefined);
      }
    },
    [user]
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(res.access_token);
    const normalized = normalizeUser(res.user);
    setUser(normalized);
    if (normalized.preferred_language) {
      setLanguageState(normalized.preferred_language);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LANG_KEY, normalized.preferred_language);
      }
    }
    return normalized;
  }, []);

  const register = useCallback(
    async (payload: {
      full_name: string;
      email: string;
      password: string;
      preferred_language: LanguageCode;
    }) => {
      const res = await apiFetch<AuthResponse>("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setStoredToken(res.access_token);
      const normalized = normalizeUser(res.user);
      setUser(normalized);
      setLanguageState(normalized.preferred_language || payload.preferred_language);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LANG_KEY, normalized.preferred_language || payload.preferred_language);
      }
      return normalized;
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await apiFetch("/api/v1/auth/logout", { method: "POST" });
      }
    } catch {
      // ignore
    } finally {
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  const t = useCallback((key: TranslationKey) => getTranslation(language, key), [language]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        language,
        isOnline,
        setLanguage,
        t,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
