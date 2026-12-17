"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MandiItem } from "@/types/api";

interface MandiMapProps {
  center: [number, number];
  mandis: (MandiItem & { mandi_type?: string })[];
  zoom?: number;
}

function markerColor(mandiType?: string): string {
  switch (mandiType) {
    case "Rythu Bazar":
      return "#0284C7";
    case "Uzhavar Sandhai":
      return "#9333EA";
    case "Krishi Upaj Mandi":
      return "#D97706";
    case "APMC":
      return "#168447";
    default:
      return "#105C35";
  }
}

export function MandiMap({ center, mandis, zoom = 7 }: MandiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current).setView(center, zoom);
    const tileUrl =
      process.env.NEXT_PUBLIC_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    map.setView(center, zoom);
    layer.clearLayers();

    // User reference marker
    L.circleMarker(center, {
      radius: 8,
      fillColor: "#E9A23B",
      color: "#202820",
      weight: 2,
      fillOpacity: 0.9,
    })
      .bindPopup("<strong>Selected Reference Location</strong>")
      .addTo(layer);

    mandis.forEach((m) => {
      if (m.latitude === null || m.longitude === null) return;
      const topPrice = m.latest_prices?.[0];
      const popupHtml = `
        <div style="min-width:180px">
          <strong>${m.name}</strong><br/>
          ${m.mandi_type ? `<span style="color:#105C35;font-size:11px;font-weight:600">${m.mandi_type}</span><br/>` : ""}
          <span style="color:#5A665A;font-size:12px">${m.district_name || ""}, ${m.state_name || ""}</span><br/>
          ${m.distance_km !== undefined ? `<div style="margin-top:4px;font-size:12px"><b>Distance:</b> ${m.distance_km} km</div>` : ""}
          ${
            topPrice
              ? `<div style="margin-top:4px;font-size:12px"><b>${topPrice.commodity_name}:</b> ₹${topPrice.modal_price ?? "—"} / qtl (${topPrice.market_date})</div>`
              : ""
          }
          ${
            m.external_directions_url
              ? `<div style="margin-top:6px"><a href="${m.external_directions_url}" target="_blank" rel="noreferrer" style="color:#168447;font-weight:600;font-size:12px">Open Directions &rarr;</a></div>`
              : ""
          }
        </div>
      `;
      L.circleMarker([m.latitude, m.longitude], {
        radius: 7,
        fillColor: markerColor(m.mandi_type),
        color: "#202820",
        weight: 1.5,
        fillOpacity: 0.88,
      })
        .bindPopup(popupHtml)
        .addTo(layer);
    });
  }, [center, mandis, zoom]);

  return <div ref={containerRef} className="w-full h-[380px] rounded-xl border border-[#DCE5DC]" />;
}
