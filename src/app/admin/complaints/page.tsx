import Link from "next/link";
import { asService } from "@/lib/db";
import { when } from "@/lib/format";
import { Flash, Pill } from "@/components/ui";
import { updateComplaint } from "../actions";

export default async function AdminComplaints({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; show?: string }> }) {
  const q = await searchParams;
  const { rows, notes } = await asService(async (tx) => ({
    rows: await tx`select c.*, b.reference as booking_reference from complaints c left join bookings b on b.id = c.booking_id
      where (${q.show === "all"} or c.status <> 'resolved') order by c.created_at desc limit 300`,
    notes: await tx`select n.complaint_id, n.note, n.created_at, p.full_name from complaint_notes n left join profiles p on p.id = n.author_id order by n.id`,
  }));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Complaints &amp; lost property</h1>
        <div className="flex gap-2">
          <Link href={q.show === "all" ? "/admin/complaints" : "/admin/complaints?show=all"} className="btn-ghost btn-sm">{q.show === "all" ? "Hide resolved" : "Show resolved"}</Link>
          <a href="/api/admin/export?kind=complaints" className="btn-navy btn-sm">Complaints CSV</a>
          <a href="/api/admin/export?kind=lost_property" className="btn-navy btn-sm">Lost property CSV</a>
        </div>
      </div>
      <Flash q={q} />
      {rows.length === 0 && <p className="card text-sm text-muted">Nothing open.</p>}
      {rows.map((c) => (
        <section key={c.id} className="card space-y-2" data-testid="complaint">
          <div className="flex flex-wrap items-center gap-2">
            <b>{c.reference}</b>
            <span className="pill bg-navy/10 text-navy">{c.kind === "lost_property" ? "Lost property" : "Complaint"}</span>
            <Pill status={c.status}>{c.status}</Pill>
            <span className="ml-auto text-xs text-muted">{when(c.created_at)}</span>
          </div>
          <p className="text-sm">{c.description}</p>
          <p className="text-xs text-muted">
            From: {c.contact_name || "unknown"} {c.contact_details}
            {c.booking_id && <> · Booking <Link className="underline" href={`/admin/bookings/${c.booking_id}`}>{c.booking_reference}</Link></>}
          </p>
          {notes.filter((n) => n.complaint_id === c.id).map((n, i) => (
            <p key={i} className="rounded-lg bg-mist p-2 text-sm"><span className="text-xs text-muted">{when(n.created_at)} · {n.full_name}</span><br />{n.note}</p>
          ))}
          <form action={updateComplaint} className="grid items-end gap-2 sm:grid-cols-[1fr_auto_auto]">
            <input type="hidden" name="back" value="/admin/complaints" /><input type="hidden" name="complaint_id" value={c.id} />
            <div><label className="label" htmlFor={`n-${c.id}`}>Add a note</label><input id={`n-${c.id}`} name="note" className="input py-2" placeholder="What you did / found" /></div>
            <div><label className="label" htmlFor={`s-${c.id}`}>Status</label>
              <select id={`s-${c.id}`} name="status" defaultValue={c.status} className="input py-2"><option value="open">Open</option><option value="investigating">Investigating</option><option value="resolved">Resolved</option></select></div>
            <button className="btn-navy btn-sm h-11">Save</button>
          </form>
        </section>
      ))}
    </div>
  );
}
