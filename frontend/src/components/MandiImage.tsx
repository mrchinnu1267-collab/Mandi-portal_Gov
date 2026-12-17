"use client";

import React from "react";
import { MapPin, Store } from "lucide-react";

interface MandiImageProps {
  mandiName: string;
  districtName?: string | null;
  stateName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  compact?: boolean;
}

const PALETTES = [
  "from-[#EAF6EE] to-[#CBE4D3] text-[#105C35]",
  "from-[#FEF5E7] to-[#F9E1B8] text-[#7E5109]",
  "from-[#EBF5FB] to-[#D4E6F1] text-[#1B4F72]",
  "from-[#F4ECF7] to-[#E8DAEF] text-[#5B2C6F]",
];

function hashCode(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) >>> 0;
  }
  return h;
}

export function MandiImage({
  mandiName,
  districtName,
  stateName,
  latitude,
  longitude,
  compact = false,
}: MandiImageProps) {
  const palette = PALETTES[hashCode(mandiName) % PALETTES.length];
  const initials = mandiName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  if (compact) {
    return (
      <div
        className={`w-10 h-10 rounded-lg border border-[#DCE5DC] bg-gradient-to-br ${palette} shrink-0 flex items-center justify-center font-bold text-xs`}
        title={`${mandiName}${districtName ? `, ${districtName}` : ""}`}
      >
        {initials || <Store className="w-4 h-4" />}
      </div>
    );
  }

  return (
    <div
      className={`w-full h-28 rounded-xl border border-[#DCE5DC] bg-gradient-to-br ${palette} p-3 flex flex-col justify-between`}
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide">
          <Store className="w-3.5 h-3.5" />
          APMC / Mandi
        </span>
        {typeof latitude === "number" && typeof longitude === "number" && (
          <span className="text-[10px] font-mono opacity-80">
            {latitude.toFixed(2)}, {longitude.toFixed(2)}
          </span>
        )}
      </div>
      <div>
        <div className="font-bold text-sm line-clamp-1">{mandiName}</div>
        <div className="text-xs opacity-85 flex items-center gap-1">
          <MapPin className="w-3 h-3 shrink-0" />
          <span className="line-clamp-1">
            {[districtName, stateName].filter(Boolean).join(", ") || "India"}
          </span>
        </div>
      </div>
    </div>
  );
}

export function MandiContactLookup({
  mandiName,
  districtName,
  stateName,
}: {
  mandiName: string;
  districtName?: string | null;
  stateName?: string | null;
}) {
  return (
    <span className="text-[11px] text-[#5A665A]">
      {[districtName, stateName].filter(Boolean).join(", ") || mandiName}
    </span>
  );
}
