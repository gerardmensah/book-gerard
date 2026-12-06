import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { exportMyData } from "@/lib/services/account";

export const GET = route(async () => {
  const s = await requireSession();
  return new Response(JSON.stringify(await exportMyData(s), null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="my-data.json"', "Cache-Control": "no-store" },
  });
});
