"use client";

import type { FilterSpecification, GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";

const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
const SF_CENTER: [number, number] = [-122.4, 37.7849];
const BRIDGE = "#e5481f";
const INK = "#14233a";

type Props = {
  visibleSlugs: string[];
  selected: string | null;
  onSelect: (slug: string) => void;
};

/** MapLibre map with clustered company points from /api/map (CDN-cached GeoJSON). */
export default function MapView({ visibleSlugs, selected, onSelect }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ml = await import("maplibre-gl");
        if (cancelled || !el.current) return;
        ml.setWorkerUrl("/vendor/maplibre/maplibre-gl-worker.mjs");
        const m = new ml.Map({
          container: el.current,
          style: STYLE_URL,
          center: SF_CENTER,
          zoom: 12.6,
          minZoom: 10,
          maxZoom: 18,
          attributionControl: { compact: true },
          cooperativeGestures: window.matchMedia("(max-width: 820px)").matches,
        });
        map.current = m;
        m.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
        m.on("error", (e) => {
          if (String(e.error?.message ?? "").includes("/api/map")) setFailed(true);
        });
        m.on("load", () => {
          m.addSource("companies", {
            type: "geojson",
            data: "/api/map",
            cluster: true,
            clusterRadius: 36,
            clusterMaxZoom: 15,
            clusterProperties: { jobs: ["+", ["get", "openJobs"]] },
          });
          m.addLayer({
            id: "clusters",
            type: "circle",
            source: "companies",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": INK,
              "circle-radius": ["step", ["get", "point_count"], 16, 4, 20, 8, 26],
              "circle-stroke-width": 3,
              "circle-stroke-color": "#f7f9fa",
            },
          });
          m.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: "companies",
            filter: ["has", "point_count"],
            layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": ["Noto Sans Bold"] },
            paint: { "text-color": "#ffffff" },
          });
          m.addLayer({
            id: "points",
            type: "circle",
            source: "companies",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": ["case", [">", ["get", "openJobs"], 0], BRIDGE, "#9aa7b3"],
              "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "openJobs"]], 0, 6, 10, 10, 30, 18],
              "circle-stroke-width": 2,
              "circle-stroke-color": "#ffffff",
              "circle-opacity": 0.95,
            },
          });
          m.addLayer({
            id: "labels",
            type: "symbol",
            source: "companies",
            filter: ["!", ["has", "point_count"]],
            minzoom: 13.5,
            layout: {
              "text-field": ["get", "name"],
              "text-size": 12,
              "text-offset": [0, 1.7],
              "text-anchor": "top",
              "text-font": ["Noto Sans Bold"],
            },
            paint: { "text-color": INK, "text-halo-color": "#ffffff", "text-halo-width": 1.5 },
          });
          m.addLayer({
            id: "selected",
            type: "circle",
            source: "companies",
            filter: ["==", ["get", "slug"], ""],
            paint: {
              "circle-radius": ["+", ["interpolate", ["linear"], ["sqrt", ["get", "openJobs"]], 0, 6, 10, 10, 30, 18], 5],
              "circle-color": "rgba(0,0,0,0)",
              "circle-stroke-width": 3,
              "circle-stroke-color": INK,
            },
          });

          m.on("click", "clusters", async (e: MapLayerMouseEvent) => {
            const f = e.features?.[0];
            if (!f) return;
            const src = m.getSource("companies") as GeoJSONSource;
            const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id as number);
            m.easeTo({ center: (f.geometry as unknown as { coordinates: [number, number] }).coordinates, zoom });
          });
          m.on("click", "points", (e: MapLayerMouseEvent) => {
            const slug = e.features?.[0]?.properties?.slug as string | undefined;
            if (slug) onSelectRef.current(slug);
          });
          for (const layer of ["clusters", "points"]) {
            m.on("mouseenter", layer, () => (m.getCanvas().style.cursor = "pointer"));
            m.on("mouseleave", layer, () => (m.getCanvas().style.cursor = ""));
          }
          setReady(true);
        });
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Apply filters: hide points that are not in the visible list.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const filter = ["all", ["!", ["has", "point_count"]], ["in", ["get", "slug"], ["literal", visibleSlugs]]] as FilterSpecification;
    m.setFilter("points", filter);
    m.setFilter("labels", filter);
  }, [ready, visibleSlugs]);

  // Highlight and fly to the selected company.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    m.setFilter("selected", ["==", ["get", "slug"], selected ?? ""]);
    if (!selected) return;
    const src = m.getSource("companies") as GeoJSONSource | undefined;
    void src?.getData().then((data) => {
      const fc = data as { features: Array<{ geometry: { coordinates: [number, number] }; properties: { slug: string } }> };
      const f = fc.features.find((x) => x.properties.slug === selected);
      if (f) m.easeTo({ center: f.geometry.coordinates as [number, number], zoom: Math.max(m.getZoom(), 15), duration: 600 });
    });
  }, [ready, selected]);

  return (
    <div className="map" aria-label="Map of San Francisco startups">
      <div ref={el} className="map__canvas" />
      {failed && <p className="map__fallback">The map couldn’t load. The company list still works.</p>}
    </div>
  );
}
