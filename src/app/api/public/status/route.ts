import { route } from "@/lib/api";
import { publicStatus } from "@/lib/services/bookings";

export const GET = route(async () => publicStatus());
