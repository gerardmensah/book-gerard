import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getBranding } from "@/lib/services/core";
import { signOutAction } from "@/app/actions";
import { TabBar, type Tab } from "./TabBar";

export async function Header({ area }: { area?: "customer" | "driver" | "business" | "admin" }) {
  const [s, b] = [await getSession(), await getBranding()];
  const tabs: Tab[] = [];
  if (s) {
    if (s.role === "customer") tabs.push({ href: "/", label: "Book", icon: "car" }, { href: "/account", label: "My trips", icon: "list" }, { href: "/help", label: "Help", icon: "shield" });
    if (s.role === "hotel_account") tabs.push({ href: "/business", label: "Bookings", icon: "list" }, { href: "/business/new", label: "Book a guest", icon: "plus" }, { href: "/business/statements", label: "Statements", icon: "doc" });
    if (s.role === "driver") tabs.push({ href: "/driver", label: "Drive", icon: "nav" }, { href: "/driver/earnings", label: "Earnings", icon: "chart" }, { href: "/driver/documents", label: "Documents", icon: "doc" });
    if (s.role === "admin") {
      tabs.push({ href: "/admin", label: "Admin", icon: "home" });
      if (s.driverId) tabs.push({ href: "/driver", label: "Drive", icon: "nav" }, { href: "/driver/earnings", label: "Earnings", icon: "chart" });
    }
  }
  const name = b?.brand_name ?? "Vicino";
  return (
    <>
      <header className="sticky top-0 z-30 bg-navy text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <svg viewBox="0 0 100 100" className="h-8 w-8" aria-hidden="true"><rect width="100" height="100" rx="24" fill="#fff" /><path d="M28 36 50 77 72 36" fill="none" stroke="var(--navy)" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" /><circle cx="50" cy="33" r="8.5" fill="var(--accent)" /></svg>
            <span className="leading-none">
              <span className="block text-[15px] font-bold tracking-tight">{name}</span>
              <span className="mt-0.5 block text-[10px] uppercase tracking-[0.18em] text-white/55">{b?.community_name ?? "Royal Wharf"}</span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-1 text-sm" aria-label={area ?? "main"}>
            {tabs.map((t) => (
              <Link key={t.href} href={t.href} className="hidden rounded-full px-3 py-1.5 font-medium text-white/80 transition hover:bg-white/10 hover:text-white md:block">{t.label}</Link>
            ))}
            {s ? (
              <form action={signOutAction}>
                <button className="cursor-pointer rounded-full px-3 py-1.5 font-medium text-white/60 transition hover:bg-white/10 hover:text-white">Sign out</button>
              </form>
            ) : (
              <Link href="/login" className="rounded-full bg-white px-4 py-1.5 font-semibold text-navy transition hover:bg-white/90">Sign in</Link>
            )}
          </nav>
        </div>
      </header>
      {tabs.length > 1 && <TabBar tabs={tabs} />}
    </>
  );
}

export async function Footer() {
  const b = await getBranding();
  return (
    <footer className="mx-auto max-w-6xl px-4 py-10 text-xs leading-relaxed text-muted">
      <p>
        {b?.operator_name} {b?.tfl_operator_licence ? `· TfL private hire operator licence ${b.tfl_operator_licence}` : "· TfL operator licence: pending (demo)"}
        {b?.operating_centre_address ? ` · ${b.operating_centre_address}` : ""}
      </p>
      <p className="mt-1">All journeys must be pre-booked through this app. We cannot accept street pickups.</p>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        <Link className="font-medium text-navy underline-offset-4 hover:underline" href="/legal/terms">Terms</Link>
        <Link className="font-medium text-navy underline-offset-4 hover:underline" href="/legal/privacy">Privacy</Link>
        <Link className="font-medium text-navy underline-offset-4 hover:underline" href="/help">Complaints &amp; lost property</Link>
        {b?.support_phone && <span>Help: {b.support_phone}</span>}
        {b?.support_email && <span>{b.support_email}</span>}
      </p>
    </footer>
  );
}
