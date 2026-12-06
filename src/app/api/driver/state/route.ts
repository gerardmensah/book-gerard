import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { getDriverState } from "@/lib/services/driver";

export const GET = route(async () => getDriverState(await requireSession("driver")));
