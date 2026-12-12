"use client";
import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useMemo, useRef } from "react";
import type { Map as MbMap, Marker as MbMarker, GeoJSONSource } from "mapbox-gl";

export type MapMarker = { id: string; lat: number; lng: number; kind: "driver" | "pickup" | "dropoff"; label?: string };
/** `follow` keeps the camera on a moving point (in-app navigation). */
export type Follow = { lat: number; lng: number; heading?: number | null };
type Props = { markers: MapMarker[]; route?: [number, number][] | null; className?: string; follow?: Follow | null; padBottom?: number; /** "drive" has stronger road contrast for the driver. */ look?: "calm" | "drive" };

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";
// Default view: Royal Wharf, London E16 (used only until there is something to show).
const LONDON = { lat: 51.5022, lng: 0.0297 };
const COLOR = { driver: "var(--navy)", pickup: "var(--success)", dropoff: "var(--navy)" } as const;
const TITLE = { driver: "Driver", pickup: "Pickup", dropoff: "Drop-off" } as const;
const CAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14M4 13l1.600-4.600A2 2 0 0 1 7.500 7h9a2 2 0 0 1 1.900 1.400L20 13M4 13h16v4H4z"/></svg>';

/** Live map. Uses Mapbox GL when a token is set; otherwise a simple built-in drawing (demo and tests). */
export function MapView(props: Props) {
  return TOKEN ? <MapboxMap {...props} /> : <FallbackMap {...props} />;
}

function bounds(points: { lat: number; lng: number }[]) {
  const pts = points.length ? points : [LONDON];
  let minLat = Math.min(...pts.map((p) => p.lat));
  let maxLat = Math.max(...pts.map((p) => p.lat));
  let minLng = Math.min(...pts.map((p) => p.lng));
  let maxLng = Math.max(...pts.map((p) => p.lng));
  const padLat = Math.max(0.006, (maxLat - minLat) * 0.25);
  const padLng = Math.max(0.01, (maxLng - minLng) * 0.25);
  minLat -= padLat; maxLat += padLat; minLng -= padLng; maxLng += padLng;
  return { minLat, maxLat, minLng, maxLng };
}

function FallbackMap({ markers, route, className }: Props) {
  const W = 800;
  const H = 520;
  const all = useMemo(() => [...markers, ...(route ?? []).map(([lng, lat]) => ({ lat, lng }))], [markers, route]);
  const b = bounds(all);
  const x = (lng: number) => ((lng - b.minLng) / (b.maxLng - b.minLng)) * W;
  const y = (lat: number) => H - ((lat - b.minLat) / (b.maxLat - b.minLat)) * H;
  return (
    <div className={`map-fallback relative overflow-hidden ${className ?? ""}`} data-testid="map" data-provider="fallback">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="h-full w-full" role="img" aria-label="Map">
        {route && route.length > 1 && (
          <>
            <polyline points={route.map(([lng, lat]) => `${x(lng)},${y(lat)}`).join(" ")} fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
            <polyline points={route.map(([lng, lat]) => `${x(lng)},${y(lat)}`).join(" ")} fill="none" stroke="var(--navy)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          </>
        )}
        {markers.map((m) => (
          <g key={m.id} transform={`translate(${x(m.lng)},${y(m.lat)})`} data-testid={`marker-${m.kind}`}>
            {m.kind === "driver" && <circle r="18" fill="var(--accent)" className="pulse-ring" />}
            {m.kind === "dropoff" ? <rect x="-10" y="-10" width="20" height="20" rx="5" fill={COLOR.dropoff} stroke="#fff" strokeWidth="3.5" /> : <circle r={m.kind === "driver" ? 15 : 11} fill={COLOR[m.kind]} stroke="#fff" strokeWidth="3.5" />}
            {m.kind === "driver" && <path d="M-6 2h12l-1.5-5h-9zM-5 4.5a1.4 1.4 0 1 0 .01 0M5 4.5a1.4 1.4 0 1 0 .01 0" fill="#fff" />}
            <text y="-24" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--navy)" stroke="#fff" strokeWidth="5" paintOrder="stroke">{m.label ?? TITLE[m.kind]}</text>
          </g>
        ))}
      </svg>
      <span className="absolute bottom-1.5 right-3 text-[10px] text-muted">Demo map – add a Mapbox token for real maps</span>
    </div>
  );
}

function markerEl(m: MapMarker): HTMLDivElement {
  const el = document.createElement("div");
  el.title = m.label ?? TITLE[m.kind];
  const base = "border:3px solid #fff;box-shadow:0 4px 14px rgba(20,19,18,.35);display:grid;place-items:center;";
  if (m.kind === "driver") {
    el.style.cssText = `${base}width:36px;height:36px;border-radius:50%;background:var(--navy);outline:6px solid color-mix(in srgb, var(--accent) 35%, transparent);`;
    el.innerHTML = CAR;
  } else if (m.kind === "pickup") el.style.cssText = `${base}width:20px;height:20px;border-radius:50%;background:var(--white);border:5px solid var(--navy);`;
  else el.style.cssText = `${base}width:20px;height:20px;border-radius:5px;background:var(--accent);border:4px solid var(--navy);`;
  return el;
}

function MapboxMap({ markers, route, className, follow, padBottom = 0, look = "calm" }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MbMap | null>(null);
  const live = useRef(new Map<string, MbMarker>());
  const lib = useRef<typeof import("mapbox-gl").default | null>(null);
  const fitKey = useRef("");
  const wasFollowing = useRef(false);
  const latest = useRef({ markers, route, follow, padBottom });
  useEffect(() => {
    latest.current = { markers, route, follow, padBottom };
  });

  useEffect(() => {
    let dead = false;
    import("mapbox-gl").then((m) => {
      if (dead || !el.current) return;
      lib.current = m.default;
      m.default.accessToken = TOKEN;
      const mp = new m.default.Map({ container: el.current, style: look === "drive" ? "mapbox://styles/mapbox/streets-v12" : "mapbox://styles/mapbox/light-v11", center: [LONDON.lng, LONDON.lat], zoom: 13, attributionControl: false });
      mp.addControl(new m.default.AttributionControl({ compact: true }), "bottom-right");
      mp.on("load", () => {
        mp.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } } });
        const layout = { "line-cap": "round", "line-join": "round" } as const;
        mp.addLayer({ id: "route-case", type: "line", source: "route", layout, paint: { "line-color": "#000000", "line-width": 10, "line-opacity": 1 } });
        mp.addLayer({ id: "route", type: "line", source: "route", layout, paint: { "line-color": "#ffe600", "line-width": 5.5 } });
        map.current = mp;
        draw();
      });
    });
    const ro = new ResizeObserver(() => map.current?.resize());
    if (el.current) ro.observe(el.current);
    return () => {
      dead = true;
      ro.disconnect();
      map.current?.remove();
      map.current = null;
    };
    // The look is fixed for the life of the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const mp = map.current;
    const mb = lib.current;
    if (!mp || !mb) return;
    const { markers, route, follow, padBottom } = latest.current;
    const seen = new Set<string>();
    for (const m of markers) {
      seen.add(m.id);
      const existing = live.current.get(m.id);
      if (existing) existing.setLngLat([m.lng, m.lat]);
      else live.current.set(m.id, new mb.Marker({ element: markerEl(m) }).setLngLat([m.lng, m.lat]).addTo(mp));
    }
    for (const [id, mk] of live.current) if (!seen.has(id)) { mk.remove(); live.current.delete(id); }
    (mp.getSource("route") as GeoJSONSource | undefined)?.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route ?? [] } });

    if (follow) {
      // Navigation camera: close, tilted, facing the way the car is heading.
      wasFollowing.current = true;
      const bearing = typeof follow.heading === "number" && Number.isFinite(follow.heading) ? follow.heading : mp.getBearing();
      mp.easeTo({ center: [follow.lng, follow.lat], zoom: Math.max(mp.getZoom(), 15.5), pitch: 50, bearing, duration: 900, padding: { top: 0, left: 0, right: 0, bottom: padBottom } });
      return;
    }
    // Re-fit only when the set of things on the map changes, not on every driver movement.
    const key = markers.map((m) => m.id).join("|") + (route?.length ? "r" : "");
    if ((key !== fitKey.current || wasFollowing.current) && (markers.length || route?.length)) {
      fitKey.current = key;
      wasFollowing.current = false;
      const b = bounds([...markers, ...(route ?? []).map(([lng, lat]) => ({ lat, lng }))]);
      mp.fitBounds([[b.minLng, b.minLat], [b.maxLng, b.maxLat]], { padding: { top: 60, left: 40, right: 40, bottom: 40 + padBottom }, maxZoom: 15, duration: 600, pitch: 0, bearing: 0 });
    }
  }

  useEffect(() => {
    draw();
  });

  return <div ref={el} className={className} data-testid="map" data-provider="mapbox" />;
}
