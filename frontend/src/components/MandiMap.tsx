"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MandiItem } from "@/types/api";

export type MapMandiItem = MandiItem & { mandi_type?: string };

interface MandiMapProps {
  center: [number, number];
  mandis: MapMandiItem[];
  zoom?: number;
  onSelectMandi?: (mandi: MapMandiItem) => void;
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

export function MandiMap({ center, mandis, zoom = 6, onSelectMandi }: MandiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(zoom);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current).setView(center, zoom);
    const tileUrl =
      process.env.NEXT_PUBLIC_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
    L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);
    map.on("zoomend", () => {
      setCurrentZoom(map.getZoom());
    });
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
    if (!map) return;
    map.setView(center, zoom);
    setCurrentZoom(zoom);
  }, [center, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    // Cluster markers when zoomed out and there are many markets
    const valid = mandis.filter((m) => m.latitude !== null && m.longitude !== null);
    if (currentZoom < 9 && valid.length > 35) {
      const cellDeg = currentZoom <= 5 ? 1.8 : currentZoom <= 7 ? 0.75 : 0.35;
      const buckets = new Map<string, MapMandiItem[]>();
      for (const m of valid) {
        const key = `${Math.floor((m.latitude as number) / cellDeg)}:${Math.floor(
          (m.longitude as number) / cellDeg
        )}`;
        const arr = buckets.get(key) || [];
        arr.push(m);
        buckets.set(key, arr);
      }

      buckets.forEach((group) => {
        if (group.length === 1) {
          const m = group[0];
          const marker = L.circleMarker([m.latitude as number, m.longitude as number], {
            radius: 7,
            fillColor: markerColor(m.mandi_type),
            color: "#202820",
            weight: 1.5,
            fillOpacity: 0.9,
          });
          marker.on("click", () => onSelectMandi?.(m));
          marker.bindTooltip(`${m.name} (${m.district_name || ""})`);
          marker.addTo(layer);
        } else {
          const avgLat =
            group.reduce((acc, m) => acc + (m.latitude as number), 0) / group.length;
          const avgLon =
            group.reduce((acc, m) => acc + (m.longitude as number), 0) / group.length;
          const icon = L.divIcon({
            className: "bmc-cluster-icon",
            html: `<div style="background:#168447;color:#fff;border:2px solid #fff;border-radius:9999px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;box-shadow:0 2px 6px rgba(0,0,0,0.25);">${group.length}</div>`,
            iconSize: [34, 34],
            iconAnchor: [17, 17],
          });
          const clusterMarker = L.marker([avgLat, avgLon], { icon });
          clusterMarker.on("click", () => {
            map.setView([avgLat, avgLon], Math.min(12, currentZoom + 2));
          });
          clusterMarker.addTo(layer);
        }
      });
      return;
    }

    valid.forEach((m) => {
      const marker = L.circleMarker([m.latitude as number, m.longitude as number], {
        radius: 8,
        fillColor: markerColor(m.mandi_type),
        color: "#202820",
        weight: 1.5,
        fillOpacity: 0.9,
      });
      marker.on("click", () => onSelectMandi?.(m));
      marker.bindTooltip(`${m.name}${m.mandi_type ? ` • ${m.mandi_type}` : ""}`);
      marker.addTo(layer);
    });
  }, [mandis, currentZoom, onSelectMandi]);

  return <div ref={containerRef} className="w-full h-[380px] rounded-xl border border-[#DCE5DC]" />;
}
