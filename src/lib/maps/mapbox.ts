import type { LatLng } from "../fare";
import type { MapsProvider, NavRoute, Place, RouteResult } from "./types";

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
      // Search Box finds named places (hotels, stations, landmarks); Geocoding finds street addresses and postcodes.
      // Ask both and show named places first.
      const ask = async (path: string, limit: number): Promise<Place[]> => {
        const u = new URL(`${BASE}${path}`);
        u.searchParams.set("q", query);
        u.searchParams.set("country", "gb");
        u.searchParams.set("bbox", LONDON_BBOX);
        u.searchParams.set("limit", String(limit));
        u.searchParams.set("language", "en");
        if (near) u.searchParams.set("proximity", `${near.lng},${near.lat}`);
        u.searchParams.set("access_token", token);
        const r = await fetch(u);
        if (!r.ok) throw new Error(`Mapbox search failed: ${r.status}`);
        const data = (await r.json()) as { features: Feature[] };
        return data.features.filter((f) => f.properties?.coordinates).map(toPlace);
      };
      const [named, addresses] = await Promise.allSettled([ask("/search/searchbox/v1/forward", 4), ask("/search/geocode/v6/forward", 5)]);
      if (named.status === "rejected" && addresses.status === "rejected") throw addresses.reason;
      const seen = new Set<string>();
      const out: Place[] = [];
      for (const pl of [...(named.status === "fulfilled" ? named.value : []), ...(addresses.status === "fulfilled" ? addresses.value : [])]) {
        const key = `${pl.lat.toFixed(4)},${pl.lng.toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(pl);
      }
      return out.slice(0, 7);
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
    async navigate(from: LatLng, to: LatLng): Promise<NavRoute> {
      const u = new URL(`${BASE}/directions/v5/mapbox/driving-traffic/${from.lng},${from.lat};${to.lng},${to.lat}`);
      u.searchParams.set("geometries", "geojson");
      u.searchParams.set("overview", "full");
      u.searchParams.set("steps", "true");
      u.searchParams.set("language", "en-GB");
      u.searchParams.set("access_token", token);
      const r = await fetch(u);
      if (!r.ok) throw new Error(`Mapbox directions failed: ${r.status}`);
      type Step = { name?: string; distance: number; duration: number; maneuver: { instruction: string; type: string; modifier?: string; location: [number, number] } };
      const data = (await r.json()) as { routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: Step[] }[] }[] };
      const best = data.routes[0];
      if (!best) throw new Error("No route found");
      return {
        distanceM: Math.round(best.distance),
        durationS: Math.round(best.duration),
        geometry: best.geometry.coordinates,
        provider: "mapbox",
        steps: best.legs.flatMap((l) => l.steps).map((st) => ({
          instruction: st.maneuver.instruction, type: st.maneuver.type, modifier: st.maneuver.modifier ?? "",
          distanceM: Math.round(st.distance), durationS: Math.round(st.duration), at: st.maneuver.location, road: st.name ?? "",
        })),
      };
    },
  };
}
