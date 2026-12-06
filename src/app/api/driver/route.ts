import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { AppError } from "@/lib/env";
import type { TripAction } from "@/lib/permissions";
import { advanceTrip, respondToOffer } from "@/lib/services/bookings";
import { setDriverStatus, updateLocation } from "@/lib/services/driver";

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
    default:
      throw new AppError("invalid", "Unknown action.");
  }
});
