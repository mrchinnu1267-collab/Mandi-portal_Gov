"use client";

import React, { useEffect, useState } from "react";
import { ImageIcon, MapPin, Satellite } from "lucide-react";

interface MandiImageProps {
  mandiName: string;
  districtName?: string | null;
  stateName?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  compact?: boolean;
}

interface ResolvedImage {
  url: string;
  sourceLabel: string;
}

const memoryCache = new Map<string, ResolvedImage | null>();

function toTileXY(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

async function searchWikimediaImage(query: string): Promise<string | null> {
  try {
    const params = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: query,
      gsrlimit: "3",
      prop: "imageinfo",
      iiprop: "url|mime",
      iiurlwidth: "480",
      format: "json",
      origin: "*",
    });
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`);
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data?.query?.pages;
    if (!pages) return null;
    const values = Object.values(pages) as Array<{
      imageinfo?: Array<{ thumburl?: string; url?: string; mime?: string }>;
    }>;
    for (const page of values) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      if (info.mime && !info.mime.startsWith("image/")) continue;
      if (info.mime === "image/svg+xml") continue;
      return info.thumburl || info.url || null;
    }
    return null;
  } catch {
    return null;
  }
}

export function MandiImage({
  mandiName,
  districtName,
  stateName,
  latitude,
  longitude,
  compact = false,
}: MandiImageProps) {
  const [resolved, setResolved] = useState<ResolvedImage | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const hasCoords =
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    !Number.isNaN(latitude) &&
    !Number.isNaN(longitude);

  useEffect(() => {
    let active = true;
    setImgFailed(false);

    if (hasCoords && latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined) {
      const z = 16;
      const { x, y } = toTileXY(latitude, longitude, z);
      setResolved({
        url: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
        sourceLabel: "Satellite View",
      });
      return;
    }

    const cacheKey = `${mandiName}|${districtName || ""}|${stateName || ""}`;
    if (memoryCache.has(cacheKey)) {
      setResolved(memoryCache.get(cacheKey) || null);
      return;
    }

    const cleanMandi = mandiName.replace(/\b(APMC|Mandi|Market|Yard|Krishi Upaj)\b/gi, "").trim();
    const queries = [
      cleanMandi ? `${cleanMandi} ${districtName || ""} market India`.trim() : "",
      districtName ? `${districtName} agricultural market India` : "",
      stateName ? `${stateName} vegetable market India` : "",
    ].filter(Boolean);

    (async () => {
      for (const q of queries) {
        const url = await searchWikimediaImage(q);
        if (url) {
          const item: ResolvedImage = { url, sourceLabel: "Wikimedia Commons" };
          memoryCache.set(cacheKey, item);
          if (active) setResolved(item);
          return;
        }
      }
      memoryCache.set(cacheKey, null);
      if (active) setResolved(null);
    })();

    return () => {
      active = false;
    };
  }, [mandiName, districtName, stateName, latitude, longitude, hasCoords]);

  if (compact) {
    return (
      <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#DCE5DC] bg-[#EAF6EE] shrink-0 flex items-center justify-center relative">
        {resolved && !imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={resolved.url}
            alt={`${mandiName} view`}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <MapPin className="w-5 h-5 text-[#168447]" />
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-36 rounded-xl overflow-hidden border border-[#DCE5DC] bg-gradient-to-br from-[#EAF6EE] to-[#DCE5DC]">
      {resolved && !imgFailed ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolved.url}
            alt={`${mandiName} (${districtName || stateName || "India"})`}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-medium">
            {hasCoords ? <Satellite className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
            {resolved.sourceLabel}
          </span>
        </>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center">
          <MapPin className="w-6 h-6 text-[#168447] mb-1" />
          <div className="text-xs font-semibold text-[#105C35] line-clamp-1">{mandiName}</div>
          <div className="text-[11px] text-[#5A665A]">
            {[districtName, stateName].filter(Boolean).join(", ") || "Agricultural Market"}
          </div>
        </div>
      )}
    </div>
  );
}
