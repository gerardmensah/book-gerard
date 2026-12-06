import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireArea, requireSession } from "@/lib/auth";
import { errorMessage } from "@/lib/api";
import { day, statusTone } from "@/lib/format";
import { DOC_LABELS, DOC_TYPES, daysUntil, type DocType } from "@/lib/permissions";
import { listDocuments, uploadDocument } from "@/lib/services/driver";
import { Header } from "@/components/Header";

export const metadata = { title: "My documents" };

async function upload(formData: FormData) {
  "use server";
  const s = await requireSession("driver");
  let note = "ok=1";
  try {
    await uploadDocument(s, String(formData.get("doc_type")), String(formData.get("expires_on")), formData.get("file") as File);
  } catch (e) {
    note = "error=" + encodeURIComponent(errorMessage(e).message);
  }
  revalidatePath("/driver/documents");
  redirect("/driver/documents?" + note);
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await requireArea("driver", "/driver/documents");
  if (!s.driverId) redirect("/admin");
  const q = await searchParams;
  const { docs, eligibility } = await listDocuments(s);
  const today = new Date();
  return (
    <>
      <Header area="driver" />
      <main className="mx-auto max-w-xl space-y-3 px-4 py-4">
        <h1 className="h1">My documents</h1>
        <p className="text-sm text-muted">You can only go available when all three are verified by the operator and in date.</p>
        {q.ok && <p className="card bg-success/10 text-sm">Uploaded. The operator will check it.</p>}
        {q.error && <p className="card bg-danger/10 text-sm text-danger">{q.error}</p>}
        <div className={`card ${eligibility.ok ? "bg-success/10" : "bg-danger/5"}`} data-testid="doc-eligibility">
          <b>{eligibility.ok ? "All good. You can go available." : "Action needed"}</b>
          {!eligibility.ok && <ul className="mt-1 list-disc pl-5 text-sm">{eligibility.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        </div>
        {DOC_TYPES.map((t) => {
          const mine = docs.filter((d) => d.doc_type === t);
          return (
            <div key={t} className="card">
              <h2 className="h2">{DOC_LABELS[t as DocType]}</h2>
              {mine.length === 0 && <p className="mt-1 text-sm text-muted">Nothing uploaded yet.</p>}
              <ul className="mt-1 divide-y divide-line text-sm">
                {mine.map((d) => {
                  const left = daysUntil(d.expires_on, today);
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                      <span>
                        {d.file_name || "Document"}<br />
                        <span className={left < 0 ? "text-danger" : left <= 30 ? "font-semibold text-accent-ink" : "text-muted"}>
                          {left < 0 ? `Expired ${day(d.expires_on)}` : `Expires ${day(d.expires_on)} (${left} days)`}
                        </span>
                        {d.notes && <span className="block text-xs text-muted">Operator note: {d.notes}</span>}
                      </span>
                      <span className={`pill ${statusTone(left < 0 ? "rejected" : d.status)}`}>{left < 0 ? "expired" : d.status}</span>
                    </li>
                  );
                })}
              </ul>
              <form action={upload} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <input type="hidden" name="doc_type" value={t} />
                <div>
                  <label className="label" htmlFor={`file-${t}`}>New file (PDF or photo)</label>
                  <input id={`file-${t}`} name="file" type="file" required accept="application/pdf,image/*" className="input py-2 text-sm" />
                </div>
                <div>
                  <label className="label" htmlFor={`exp-${t}`}>Expiry date</label>
                  <input id={`exp-${t}`} name="expires_on" type="date" required className="input py-2 text-sm" />
                </div>
                <button className="btn-navy btn-sm h-11">Upload</button>
              </form>
            </div>
          );
        })}
      </main>
    </>
  );
}
