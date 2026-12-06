import { route } from "@/lib/api";
import { quote } from "@/lib/services/bookings";

export const POST = route(async (req) => quote(await req.json()));
