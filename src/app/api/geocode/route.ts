import { route } from "@/lib/api";
import { maps } from "@/lib/maps";

export const GET = route(async (req) => {
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get("lat"));
  const lng = Number(u.searchParams.get("lng"));
  const hasPoint = Number.isFinite(lat) && Number.isFinite(lng) && u.searchParams.has("lat");
  if (u.searchParams.get("reverse") && hasPoint) return { place: await maps().reverse({ lat, lng }) };
  const q = (u.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 3) return { places: [] };
  return { places: await maps().geocode(q, hasPoint ? { lat, lng } : undefined) };
});
