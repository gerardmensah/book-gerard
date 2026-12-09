import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { AppError } from "@/lib/env";
import type { TripAction } from "@/lib/permissions";
import { advanceTrip, respondToOffer } from "@/lib/services/bookings";
import { setDriverStatus, updateLocation } from "@/lib/services/driver";
import { maps } from "@/lib/maps";

const point = (v: unknown) => {
  const p = v as { lat?: unknown; lng?: unknown } | null;
  const lat = Number(p?.lat), lng = Number(p?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new AppError("invalid", "Bad map position.");
  return { lat, lng };
};

const TRIP_ACTIONS = ["en_route", "arrived", "on_board", "complete"];

export const POST = route(async (req) => {
  const s = await requireSession("driver");
  const body = (await req.json()) as Record<string, unknown>;
  switch (body.action) {
    case "status":
      return setDriverStatus(s, body.available === true);
    case "location":
      return updateLocation(s, body.position);
    case "offer":
      return respondToOffer(s, String(body.offerId), body.accept === true);
    case "trip":
      if (!TRIP_ACTIONS.includes(String(body.step))) throw new AppError("invalid", "Unknown trip step.");
      return advanceTrip(s, String(body.bookingId), body.step as TripAction, { extraStops: Number(body.extraStops ?? 0) });
    case "navigate":
      // In-app directions from where the driver is to the pickup or drop-off.
      return maps().navigate(point(body.from), point(body.to));
    default:
      throw new AppError("invalid", "Unknown action.");
  }
});
