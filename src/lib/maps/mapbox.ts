import type { LatLng } from "../fare";
import type { MapsProvider, Place, RouteResult } from "./types";

const LONDON_BBOX = "-0.75,51.2,0.45,51.8"; // Greater London plus Heathrow, Gatwick edge, Stansted side
const BASE = "https://api.mapbox.com";

type Feature = { properties: { name?: string; full_address?: string; place_formatted?: string; coordinates: { latitude: number; longitude: number } } };

function toPlace(f: Feature): Place {
  const p = f.properties;
  return {
    label: p.name ?? p.full_address ?? "Pinned location",
    address: p.full_address ?? [p.name, p.place_formatted].filter(Boolean).join(", "),
    lat: p.coordinates.latitude,
    lng: p.coordinates.longitude,
  };
}

export function mapboxProvider(token: string): MapsProvider {
  return {
    name: "mapbox",
    async geocode(query: string, near?: LatLng): Promise<Place[]> {
      const u = new URL(`${BASE}/search/geocode/v6/forward`);
      u.searchParams.set("q", query);
      u.searchParams.set("country", "gb");
      u.searchParams.set("bbox", LONDON_BBOX);
      u.searchParams.set("limit", "6");
      u.searchParams.set("language", "en");
      if (near) u.searchParams.set("proximity", `${near.lng},${near.lat}`);
      u.searchParams.set("access_token", token);
      const r = await fetch(u);
      if (!r.ok) throw new Error(`Mapbox geocode failed: ${r.status}`);
      const data = (await r.json()) as { features: Feature[] };
      return data.features.map(toPlace);
    },
    async reverse(point: LatLng): Promise<Place | null> {
      const u = new URL(`${BASE}/search/geocode/v6/reverse`);
      u.searchParams.set("longitude", String(point.lng));
      u.searchParams.set("latitude", String(point.lat));
      u.searchParams.set("limit", "1");
      u.searchParams.set("access_token", token);
      const r = await fetch(u);
      if (!r.ok) throw new Error(`Mapbox reverse failed: ${r.status}`);
      const data = (await r.json()) as { features: Feature[] };
      return data.features[0] ? { ...toPlace(data.features[0]), lat: point.lat, lng: point.lng } : null;
    },
    async route(points: LatLng[]): Promise<RouteResult> {
      const coords = points.map((p) => `${p.lng},${p.lat}`).join(";");
      const u = new URL(`${BASE}/directions/v5/mapbox/driving-traffic/${coords}`);
      u.searchParams.set("geometries", "geojson");
      u.searchParams.set("overview", "simplified");
      u.searchParams.set("access_token", token);
      const r = await fetch(u);
      if (!r.ok) throw new Error(`Mapbox directions failed: ${r.status}`);
      const data = (await r.json()) as { routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] };
      const best = data.routes[0];
      if (!best) throw new Error("No route found");
      return { distanceM: Math.round(best.distance), durationS: Math.round(best.duration), geometry: best.geometry.coordinates, provider: "mapbox" };
    },
  };
}
