import { route } from "@/lib/api";
import { requireSession } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { AppError, env } from "@/lib/env";
import { invoicePdf } from "@/lib/invoice-pdf";
import { getSettings } from "@/lib/services/core";

type Ctx = { params: Promise<{ id: string }> };

// RLS decides who can fetch an invoice: staff of that business, or an admin.
export const GET = route<Ctx>(async (_req, ctx) => {
  const s = await requireSession();
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new AppError("not_found", "Invoice not found.", 404);
  const [inv] = await asUser(s.userId, (tx) => tx`
    select i.*, i.period_start::text as ps, i.period_end::text as pe, i.due_on::text as due, b.name, b.billing_address
    from invoices i join business_accounts b on b.id = i.business_account_id where i.id = ${id}`);
  if (!inv) throw new AppError("not_found", "Invoice not found.", 404);
  const st = await getSettings();
  const bytes = await invoicePdf({
    number: inv.number,
    issued: new Date(inv.issued_at).toISOString().slice(0, 10),
    due: inv.due,
    period: `${inv.ps} to ${inv.pe}`,
    status: inv.status,
    operator: { name: st.operator_name, address: st.operating_centre_address, licence: st.tfl_operator_licence, email: st.support_email, phone: st.support_phone },
    customer: { name: inv.name, address: inv.billing_address },
    lines: inv.lines,
    total_pence: inv.total_pence,
    demo: !env.liveBookings,
  });
  return new Response(bytes as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${inv.number}.pdf"`, "Cache-Control": "no-store" } });
});
