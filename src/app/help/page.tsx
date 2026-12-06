import { redirect } from "next/navigation";
import { errorMessage } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { createComplaint } from "@/lib/services/bookings";
import { getSettings } from "@/lib/services/core";
import { Footer, Header } from "@/components/Header";
import { Flash } from "@/components/ui";

export const metadata = { title: "Complaints & lost property" };

async function submit(f: FormData) {
  "use server";
  const s = await getSession();
  let note: string;
  try {
    const r = await createComplaint(s, {
      kind: f.get("kind") === "lost_property" ? "lost_property" : "complaint",
      bookingId: String(f.get("booking_id") ?? "") || null,
      contactName: String(f.get("contact_name") ?? ""),
      contactDetails: String(f.get("contact_details") ?? ""),
      description: String(f.get("description") ?? ""),
    });
    note = "ok=" + encodeURIComponent(`Thank you. Your report is logged as ${r.reference}. We will reply as soon as we can.`);
  } catch (e) {
    note = "error=" + encodeURIComponent(errorMessage(e).message);
  }
  redirect("/help?" + note);
}

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ booking?: string; kind?: string; ok?: string; error?: string }> }) {
  const q = await searchParams;
  const [s, st] = [await getSession(), await getSettings()];
  return (
    <>
      <Header />
      <main className="mx-auto max-w-xl space-y-3 px-4 py-6">
        <h1 className="h1">Report a problem</h1>
        <p className="text-sm text-muted">Tell us about a complaint or something you left in the car. Every report is logged and looked at by the operator.</p>
        <Flash q={q} />
        {!q.ok && (
          <form action={submit} className="card space-y-3" data-testid="complaint-form">
            <input type="hidden" name="booking_id" value={q.booking ?? ""} />
            <div>
              <label className="label" htmlFor="kind">What is it about?</label>
              <select id="kind" name="kind" defaultValue={q.kind === "lost_property" ? "lost_property" : "complaint"} className="input">
                <option value="complaint">A complaint</option>
                <option value="lost_property">Lost property</option>
              </select>
            </div>
            {q.booking && <p className="text-xs text-muted">This report will be linked to your booking.</p>}
            <div>
              <label className="label" htmlFor="description">What happened?</label>
              <textarea id="description" name="description" rows={5} required minLength={10} maxLength={4000} className="input" placeholder="Date, time, where, and what happened or what you lost." />
            </div>
            {!s && (
              <>
                <div><label className="label" htmlFor="contact_name">Your name</label><input id="contact_name" name="contact_name" className="input" required /></div>
                <div><label className="label" htmlFor="contact_details">Email or phone so we can reply</label><input id="contact_details" name="contact_details" className="input" required /></div>
              </>
            )}
            <button className="btn-primary w-full" data-testid="submit-complaint">Send report</button>
          </form>
        )}
        <div className="card text-sm">
          <p>You can also contact the operator directly: {st.operator_name}{st.support_phone ? ` · ${st.support_phone}` : ""}{st.support_email ? ` · ${st.support_email}` : ""}.</p>
          <p className="mt-2 text-muted">If you are not happy with our reply, you can complain to Transport for London (TfL), who license private hire operators in London.</p>
        </div>
      </main>
      <Footer />
    </>
  );
}
