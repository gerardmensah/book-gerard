import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getBranding } from "@/lib/services/core";
import { signOutAction } from "@/app/actions";

export async function Header({ area }: { area?: "customer" | "driver" | "business" | "admin" }) {
  const [s, b] = [await getSession(), await getBranding()];
  const links: [string, string][] = [];
  if (s) {
    if (s.role === "customer") links.push(["/", "Book"], ["/account", "My trips"]);
    if (s.role === "hotel_account") links.push(["/business", "Bookings"], ["/business/new", "Book a guest"], ["/business/statements", "Statements"]);
    if (s.role === "driver") links.push(["/driver", "Drive"], ["/driver/earnings", "Earnings"], ["/driver/documents", "Documents"]);
    if (s.role === "admin") {
      links.push(["/admin", "Admin"]);
      if (s.driverId) links.push(["/driver", "Drive"]);
    }
  }
  return (
    <header className="bg-navy text-white">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Link href="/" className="leading-tight">
          <span className="block text-lg font-bold tracking-tight">{b?.brand_name ?? "Book Gerard"}</span>
          <span className="block text-[11px] uppercase tracking-widest text-white/60">{b?.brand_tagline ?? "by Mensah Labs"}</span>
        </Link>
        <nav className="ml-auto flex items-center gap-1 text-sm" aria-label={area ?? "main"}>
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="rounded-lg px-2.5 py-1.5 text-white/85 hover:bg-white/10 hover:text-white">{label}</Link>
          ))}
          {s ? (
            <form action={signOutAction}>
              <button className="rounded-lg px-2.5 py-1.5 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer">Sign out</button>
            </form>
          ) : (
            <Link href="/login" className="rounded-lg bg-white/10 px-3 py-1.5 font-semibold hover:bg-white/20">Sign in</Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export async function Footer() {
  const b = await getBranding();
  return (
    <footer className="mx-auto max-w-6xl px-4 py-8 text-xs text-muted">
      <p>
        {b?.operator_name} {b?.tfl_operator_licence ? `· TfL private hire operator licence ${b.tfl_operator_licence}` : "· TfL operator licence: pending (demo)"}
        {b?.operating_centre_address ? ` · ${b.operating_centre_address}` : ""}
      </p>
      <p className="mt-1">All journeys must be pre-booked through this app. We cannot accept street pickups.</p>
      <p className="mt-2 flex flex-wrap gap-3">
        <Link className="underline" href="/legal/terms">Terms</Link>
        <Link className="underline" href="/legal/privacy">Privacy</Link>
        <Link className="underline" href="/help">Complaints &amp; lost property</Link>
        {b?.support_phone && <span>Help: {b.support_phone}</span>}
        {b?.support_email && <span>{b.support_email}</span>}
      </p>
    </footer>
  );
}
