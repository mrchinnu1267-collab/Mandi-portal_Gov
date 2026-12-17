"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  GitCompare,
  Globe,
  Home,
  Info,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Search,
  ShieldCheck,
  Sprout,
  TrendingUp,
  User,
  Wheat,
  WifiOff,
  X,
} from "lucide-react";
import { LANGUAGES } from "@/i18n/translations";
import { useAuth } from "@/lib/auth-context";
import type { LanguageCode } from "@/types/api";

const ADMIN_ROLES = new Set([
  "mandi_officer",
  "district_officer",
  "state_admin",
  "central_admin",
  "super_admin",
]);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, language, setLanguage, isOnline, t, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = Boolean(user && ADMIN_ROLES.has(user.role));

  const navItems = [
    { href: "/", label: t("navDashboard"), icon: Home },
    { href: "/prices", label: t("navPrices"), icon: Search },
    { href: "/compare", label: t("navCompare"), icon: GitCompare },
    { href: "/nearby", label: t("navMap"), icon: MapPin },
    { href: "/trends", label: t("navTrends"), icon: BarChart3 },
    { href: "/intelligence", label: t("navIntelligence"), icon: TrendingUp },
    { href: "/my-crops", label: t("navMyCrops"), icon: Wheat },
    { href: "/alerts", label: t("navAlerts"), icon: Bell },
    { href: "/about", label: t("navAbout"), icon: Info },
    ...(isAdmin ? [{ href: "/admin", label: t("navAdmin"), icon: ShieldCheck }] : []),
  ];

  const mobileBottomItems = [
    { href: "/", label: t("navDashboard"), icon: Home },
    { href: "/prices", label: t("navPrices"), icon: Search },
    { href: "/nearby", label: t("navMap"), icon: MapPin },
    { href: "/compare", label: t("navCompare"), icon: GitCompare },
    { href: "/profile", label: t("navProfile"), icon: User },
  ];

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F9F7] text-[#202820]">
      {/* Non-official disclaimer bar */}
      <div className="bg-[#105C35] text-white text-xs py-1.5 px-4 text-center">
        <span>{t("disclaimerBanner")}</span>
      </div>

      {/* Offline warning bar */}
      {!isOnline && (
        <div className="bg-[#E9A23B] text-[#202820] text-xs font-medium py-2 px-4 flex items-center justify-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>{t("offlineBanner")}</span>
        </div>
      )}

      {/* Main Navigation Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#DCE5DC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="lg:hidden p-2 rounded-lg border border-[#DCE5DC] text-[#202820] hover:bg-[#EAF6EE]"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#168447] text-white flex items-center justify-center shrink-0">
                <Sprout className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <div className="font-bold text-base text-[#105C35] tracking-tight">
                  {t("appName")}
                </div>
                <div className="text-[11px] text-[#5A665A] hidden sm:block">
                  {t("appTagline")}
                </div>
              </div>
            </Link>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
            {navItems.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#EAF6EE] text-[#105C35]"
                      : "text-[#202820] hover:bg-[#F7F9F7] hover:text-[#168447]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Language & Account Actions */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#DCE5DC] bg-[#F7F9F7] p-0.5">
              <button
                type="button"
                onClick={() => setLanguage("en")}
                className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors ${
                  language === "en"
                    ? "bg-[#168447] text-white"
                    : "text-[#5A665A] hover:text-[#202820]"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLanguage("te")}
                className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors ${
                  language === "te"
                    ? "bg-[#168447] text-white"
                    : "text-[#5A665A] hover:text-[#202820]"
                }`}
              >
                తెలుగు
              </button>
              <button
                type="button"
                onClick={() => setLanguage("hi")}
                className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors ${
                  language === "hi"
                    ? "bg-[#168447] text-white"
                    : "text-[#5A665A] hover:text-[#202820]"
                }`}
              >
                हिन्दी
              </button>
            </div>
            <div className="hidden sm:flex items-center gap-1 border border-[#DCE5DC] rounded-lg px-2 py-1.5 bg-white">
              <Globe className="w-3.5 h-3.5 text-[#168447] shrink-0" />
              <select
                aria-label="Select language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="text-xs bg-transparent text-[#202820] focus:outline-none cursor-pointer"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            {user ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/profile"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE5DC] text-sm font-medium hover:bg-[#EAF6EE] text-[#105C35]"
                >
                  <User className="w-4 h-4" />
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {user.full_name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-[#5A665A] hover:text-[#202820] hover:bg-[#F7F9F7]"
                  title={t("navLogout")}
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden xl:inline">{t("navLogout")}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#168447] hover:bg-[#105C35] text-white text-sm font-medium transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{t("navLogin")}</span>
                </Link>
                <Link
                  href="/register"
                  className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg border border-[#168447] text-[#168447] hover:bg-[#EAF6EE] text-sm font-medium transition-colors"
                >
                  {t("navRegister")}
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileOpen && (
          <nav className="lg:hidden border-t border-[#DCE5DC] bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    active
                      ? "bg-[#EAF6EE] text-[#105C35]"
                      : "text-[#202820] hover:bg-[#F7F9F7]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            {!user && (
              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-[#168447] hover:bg-[#EAF6EE]"
              >
                <User className="w-4 h-4" />
                <span>{t("navRegister")}</span>
              </Link>
            )}
          </nav>
        )}
      </header>

      {/* Main Page Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 pb-24 lg:pb-6">
        {children}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#DCE5DC] grid grid-cols-5"
        aria-label="Mobile bottom navigation"
      >
        {mobileBottomItems.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center py-2 px-1 text-[11px] font-medium ${
                active ? "text-[#168447] bg-[#EAF6EE]/60" : "text-[#5A665A]"
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="truncate max-w-full">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <footer className="bg-white border-t border-[#DCE5DC] mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[#5A665A]">
          <div>
            <p className="font-semibold text-[#202820]">{t("appName")}</p>
            <p className="mt-0.5">
              Controlled agricultural dataset architecture — works without external price APIs.
              Daily reported market snapshots; not an official Government of India portal.
            </p>
          </div>
          <div className="flex flex-wrap gap-4">
            <Link href="/prices" className="hover:text-[#168447]">
              {t("navPrices")}
            </Link>
            <Link href="/calculator" className="hover:text-[#168447]">
              {t("navCalculator")}
            </Link>
            <Link href="/nearby" className="hover:text-[#168447]">
              {t("navNearby")}
            </Link>
            <Link href="/about" className="hover:text-[#168447]">
              {t("navAbout")}
            </Link>
            <Link href="/admin" className="hover:text-[#168447]">
              {t("navAdmin")}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
