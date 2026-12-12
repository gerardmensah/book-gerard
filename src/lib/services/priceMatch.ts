import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { asService } from "../db";
import { AppError } from "../env";
import { maps, type Place } from "../maps";
import { readRideScreenshot, visionReady } from "../vision";
import { getSettings } from "./core";

const Input = z.union([
  z.object({ image: z.string().min(100).max(4_000_000), mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]) }),
  z.object({ pricePence: z.number().int().min(300, "Enter a price of at least £3.").max(50_000, "Enter a price under £500.") }),
]);

export type PriceMatchCreated = { id: string; competitorPence: number; provider: string; source: "screenshot" | "typed"; pickup: Place | null; dropoff: Place | null };

const MAX_PER_HOUR = 8;

/** Records a price from another app so the next quote can try to beat it. */
export async function createPriceMatch(userId: string, raw: unknown): Promise<PriceMatchCreated> {
  const input = Input.parse(raw);
  const settings = await asService(async (tx) => {
    const s = await getSettings(tx);
    const [{ n }] = await tx`select count(*)::int as n from price_matches where user_id = ${userId} and created_at > now() - interval '1 hour'`;
    if (n >= MAX_PER_HOUR) throw new AppError("too_many", "You have checked a lot of prices. Please try again in an hour.", 429);
    return s;
  });
  if (!settings.price_beat_enabled) throw new AppError("off", "Price beat is not switched on.", 409);

  let competitorPence: number;
  let provider = "";
  let pickupText = "";
  let dropoffText = "";
  const source = "image" in input ? "screenshot" : "typed";
  if ("image" in input) {
    if (!visionReady()) throw new AppError("no_reader", "We cannot read screenshots yet. Type the price in instead.", 503);
    let read;
    try {
      read = await readRideScreenshot(input.image, input.mediaType);
    } catch (e) {
      if (e instanceof Anthropic.APIError) console.error("[price match] screenshot reader failed", e.status, e.message);
      else throw e;
      throw new AppError("reader_failed", "We could not read that screenshot just now. Type the price in instead.", 502);
    }
    if (!read || !read.is_ride_price || read.price_pence === null) throw new AppError("unreadable", "We could not find a ride price in that picture. Try a clearer screenshot, or type the price in.");
    if (read.currency && read.currency.toUpperCase() !== "GBP") throw new AppError("currency", "That price is not in pounds. Type the price in pounds instead.");
    competitorPence = Math.round(read.price_pence);
    if (competitorPence < 300 || competitorPence > 50_000) throw new AppError("unreadable", "That price does not look right. Type the price in instead.");
    provider = read.provider.slice(0, 40);
    pickupText = (read.pickup ?? "").slice(0, 200);
    dropoffText = (read.dropoff ?? "").slice(0, 200);
  } else {
    competitorPence = input.pricePence;
  }

  // Turn the places on the screenshot into map points so the form can fill itself in.
  const near = { lat: settings.community_lat, lng: settings.community_lng };
  const find = async (text: string): Promise<Place | null> => (text.trim().length >= 3 ? ((await maps().geocode(text, near).catch(() => []))[0] ?? null) : null);
  const [pickup, dropoff] = await Promise.all([find(pickupText), find(dropoffText)]);

  const id = await asService(async (tx) => {
    const [row] = await tx`insert into price_matches (user_id, source, provider, competitor_pence, pickup_text, dropoff_text)
      values (${userId}, ${source}, ${provider}, ${competitorPence}, ${pickupText}, ${dropoffText}) returning id`;
    return row.id as string;
  }, userId);
  return { id, competitorPence, provider, source, pickup, dropoff };
}
