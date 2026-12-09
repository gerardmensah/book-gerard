import type { LatLng } from "../fare";

export type Place = { label: string; address: string; lat: number; lng: number };
export type RouteResult = { distanceM: number; durationS: number; geometry: [number, number][]; provider: string };

/** One instruction on the way, for in-app navigation. `at` is where the manoeuvre happens. */
export type NavStep = { instruction: string; type: string; modifier: string; distanceM: number; durationS: number; at: [number, number]; road: string };
export type NavRoute = RouteResult & { steps: NavStep[] };

/** The thin maps adapter. Add a google.ts that implements this to swap providers. */
export interface MapsProvider {
  name: string;
  geocode(query: string, near?: LatLng): Promise<Place[]>;
  reverse(point: LatLng): Promise<Place | null>;
  route(points: LatLng[]): Promise<RouteResult>;
  /** A driving route with turn-by-turn steps and full-detail geometry. */
  navigate(from: LatLng, to: LatLng): Promise<NavRoute>;
}
