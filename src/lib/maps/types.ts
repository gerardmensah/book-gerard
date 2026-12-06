import type { LatLng } from "../fare";

export type Place = { label: string; address: string; lat: number; lng: number };
export type RouteResult = { distanceM: number; durationS: number; geometry: [number, number][]; provider: string };

/** The thin maps adapter. Add a google.ts that implements this to swap providers. */
export interface MapsProvider {
  name: string;
  geocode(query: string, near?: LatLng): Promise<Place[]>;
  reverse(point: LatLng): Promise<Place | null>;
  route(points: LatLng[]): Promise<RouteResult>;
}
