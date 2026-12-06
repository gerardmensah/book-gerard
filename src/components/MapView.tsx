"use client";
import "mapbox-gl/dist/mapbox-gl.css";
import { useEffect, useMemo, useRef } from "react";
import type { Map as MbMap, Marker as MbMarker, GeoJSONSource } from "mapbox-gl";

export type MapMarker = { id: string; lat: number; lng: number; kind: "driver" | "pickup" | "dropoff"; label?: string };
type Props = { markers: MapMarker[]; route?: [number, number][] | null; className?: string };

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";
const LONDON = { lat: 51.5074, lng: -0.1278 };
const COLOR = { driver: "var(--navy)", pickup: "var(--success)", dropoff: "var(--danger)" } as const;
const TITLE = { driver: "Driver", pickup: "Pickup", dropoff: "Drop-off" } as const;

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
          <polyline points={route.map(([lng, lat]) => `${x(lng)},${y(lat)}`).join(" ")} fill="none" stroke="var(--navy)" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 12" />
        )}
        {markers.map((m) => (
          <g key={m.id} transform={`translate(${x(m.lng)},${y(m.lat)})`} data-testid={`marker-${m.kind}`}>
            {m.kind === "driver" && <circle r="16" fill="var(--accent)" className="pulse-ring" />}
            <circle r={m.kind === "driver" ? 13 : 11} fill={COLOR[m.kind]} stroke="#fff" strokeWidth="3" />
            {m.kind === "driver" && <path d="M-6 2h12l-1.5-5h-9zM-5 4.5a1.4 1.4 0 1 0 .01 0M5 4.5a1.4 1.4 0 1 0 .01 0" fill="#fff" />}
            <text y="-20" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--navy)" stroke="#fff" strokeWidth="4" paintOrder="stroke">{m.label ?? TITLE[m.kind]}</text>
          </g>
        ))}
      </svg>
      <span className="absolute bottom-1 right-2 text-[10px] text-muted">Demo map – add a Mapbox token for real maps</span>
    </div>
  );
}

function MapboxMap({ markers, route, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MbMap | null>(null);
  const live = useRef(new Map<string, MbMarker>());
  const lib = useRef<typeof import("mapbox-gl").default | null>(null);
  const fitKey = useRef("");
  const latest = useRef({ markers, route });
  useEffect(() => {
    latest.current = { markers, route };
  });

  useEffect(() => {
    let dead = false;
    import("mapbox-gl").then((m) => {
      if (dead || !el.current) return;
      lib.current = m.default;
      m.default.accessToken = TOKEN;
      const mp = new m.default.Map({ container: el.current, style: "mapbox://styles/mapbox/navigation-day-v1", center: [LONDON.lng, LONDON.lat], zoom: 11, attributionControl: true });
      mp.on("load", () => {
        mp.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } } });
        mp.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0b1a33", "line-width": 5, "line-opacity": 0.85 } });
        map.current = mp;
        draw();
      });
    });
    return () => {
      dead = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  function draw() {
    const mp = map.current;
    const mb = lib.current;
    if (!mp || !mb) return;
    const { markers, route } = latest.current;
    const seen = new Set<string>();
    for (const m of markers) {
      seen.add(m.id);
      const existing = live.current.get(m.id);
      if (existing) existing.setLngLat([m.lng, m.lat]);
      else {
        const dot = document.createElement("div");
        dot.title = m.label ?? TITLE[m.kind];
        dot.style.cssText = `width:${m.kind === "driver" ? 26 : 20}px;height:${m.kind === "driver" ? 26 : 20}px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35);background:${COLOR[m.kind]}`;
        live.current.set(m.id, new mb.Marker({ element: dot }).setLngLat([m.lng, m.lat]).addTo(mp));
      }
    }
    for (const [id, mk] of live.current) if (!seen.has(id)) { mk.remove(); live.current.delete(id); }
    (mp.getSource("route") as GeoJSONSource | undefined)?.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route ?? [] } });
    // Re-fit only when the set of things on the map changes, not on every driver movement.
    const key = markers.map((m) => m.id).join("|") + (route?.length ? "r" : "");
    if (key !== fitKey.current && (markers.length || route?.length)) {
      fitKey.current = key;
      const b = bounds([...markers, ...(route ?? []).map(([lng, lat]) => ({ lat, lng }))]);
      mp.fitBounds([[b.minLng, b.minLat], [b.maxLng, b.maxLat]], { padding: 40, maxZoom: 15, duration: 500 });
    }
  }

  useEffect(() => {
    draw();
  });

  return <div ref={el} className={className} data-testid="map" data-provider="mapbox" />;
}
