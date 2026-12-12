import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { createPriceMatch } from "@/lib/services/priceMatch";

export const POST = route(async (req) => {
  const s = await requireSession();
  return createPriceMatch(s.userId, await req.json());
});
