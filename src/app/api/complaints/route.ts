import { route } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { createComplaint } from "@/lib/services/bookings";

export const POST = route(async (req) => createComplaint(await getSession(), await req.json()));
