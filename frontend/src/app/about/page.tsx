"use client";

import React, { useEffect, useState } from "react";
import { Database, FileCheck, Info, ShieldCheck } from "lucide-react";
import { LoadingCard } from "@/components/StatusStates";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { OverviewResponse } from "@/types/api";

export default function AboutPage() {
  const { t } = useAuth();
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<OverviewResponse>("/api/v1/analytics/overview", { cacheable: true })
      .then((res) => setOverview(res))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-[#DCE5DC] rounded-2xl p-6 sm:p-8 space-y-3">
        <div className="flex items-center gap-2 text-[#105C35]">
          <Info className="w-6 h-6" />
          <h1 className="text-2xl font-bold">{t("navAbout")}</h1>
        </div>
        <p className="text-sm text-[#202820] leading-relaxed">
          <strong>MandiMitra</strong> is an independent agricultural market intelligence and farmer
          decision-support platform built for Indian farmers, initially focused on{" "}
          <strong>Andhra Pradesh</strong> with full support for expansion across India.
        </p>
        <p className="text-sm text-[#5A665A] leading-relaxed">
          MandiMitra operates <strong>without external market-price API dependencies</strong>. All
          market prices are ingested through a controlled, auditable dataset import pipeline (CSV
          and ZIP uploads) with strict schema validation, unit normalization (INR/quintal),
          duplicate detection, and outlier flagging.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-2">
          <h2 className="font-bold text-[#202820] flex items-center gap-2">
            <FileCheck className="w-5 h-5 text-[#168447]" />
            <span>{t("aboutIntegrityTitle")}</span>
          </h2>
          <ul className="text-xs text-[#5A665A] space-y-1.5 list-disc pl-4">
            <li>Daily reported prices are never presented as live auction quotes.</li>
            <li>Missing prices or missing market days are never replaced with zero or interpolated.</li>
            <li>Observation date is always kept separate from dataset import timestamp.</li>
            <li>Suspicious outliers are flagged for administrative review, never silently deleted.</li>
            <li>Selling calculator results are planning estimates, not guaranteed mandi proceeds.</li>
          </ul>
        </div>

        <div className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-2">
          <h2 className="font-bold text-[#202820] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#168447]" />
            <span>{t("aboutPrivacyTitle")}</span>
          </h2>
          <p className="text-xs text-[#5A665A] leading-relaxed">
            MandiMitra is not an official Government of India or State Agricultural Marketing Board
            service. It collects only minimal profile information (name, preferred language,
            district/mandi preference) needed to personalize crop alerts and market views.
          </p>
        </div>
      </div>

      {loading && <LoadingCard />}

      {overview && (
        <section className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5DC] flex items-center gap-2">
            <Database className="w-5 h-5 text-[#168447]" />
            <h2 className="font-bold text-[#202820]">{t("aboutSourcesTitle")}</h2>
          </div>
          <div className="divide-y divide-[#F0F4F0]">
            {overview.data_sources.map((src) => (
              <div key={src.code} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-[#202820]">
                    {src.name}{" "}
                    <span className="text-xs font-mono text-[#5A665A]">({src.code})</span>
                  </div>
                  <div className="text-xs text-[#5A665A]">
                    {src.organization} • License: {src.license_name}
                  </div>
                </div>
                <div className="text-xs text-[#5A665A]">
                  {t("lastImportLabel")}:{" "}
                  <strong>
                    {src.last_success_at
                      ? new Date(src.last_success_at).toLocaleString("en-IN")
                      : t("notYetImportedLabel")}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
