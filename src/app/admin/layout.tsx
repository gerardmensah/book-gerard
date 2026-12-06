import Link from "next/link";
import { requireArea } from "@/lib/auth";
import { Header } from "@/components/Header";

const NAV: [string, string][] = [
  ["/admin", "Live"],
  ["/admin/bookings", "Bookings"],
  ["/admin/drivers", "Drivers"],
  ["/admin/pricing", "Pricing"],
  ["/admin/businesses", "Hotels"],
  ["/admin/complaints", "Complaints"],
  ["/admin/payouts", "Payouts"],
  ["/admin/compliance", "Compliance"],
  ["/admin/settings", "Settings"],
];

export const metadata = { title: "Admin" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireArea("admin", "/admin");
  return (
    <>
      <Header area="admin" />
      <nav className="border-b border-line bg-white" aria-label="Admin sections">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 py-2 text-sm">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="whitespace-nowrap rounded-lg px-3 py-1.5 font-medium text-navy hover:bg-mist">{label}</Link>
          ))}
        </div>
      </nav>
      <main className="mx-auto max-w-6xl px-4 py-4">{children}</main>
    </>
  );
}
