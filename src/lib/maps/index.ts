import { env } from "../env";
import { fallbackProvider } from "./fallback";
import { mapboxProvider } from "./mapbox";
import type { MapsProvider } from "./types";

export type { MapsProvider, NavRoute, NavStep, Place, RouteResult } from "./types";

export function maps(): MapsProvider {
  const token = process.env.MAPBOX_SERVER_TOKEN || env.mapboxToken;
  return token ? mapboxProvider(token) : fallbackProvider;
}

/** Deep links for turn-by-turn navigation in the driver's own app. */
export function navLinks(dest: { lat: number; lng: number }) {
  const ll = `${dest.lat},${dest.lng}`;
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`,
    waze: `https://waze.com/ul?ll=${ll}&navigate=yes`,
    apple: `https://maps.apple.com/?daddr=${ll}&dirflg=d`,
  };
}
