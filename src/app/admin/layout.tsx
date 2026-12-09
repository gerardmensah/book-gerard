import { requireArea } from "@/lib/auth";
import { AdminNav } from "@/components/AdminNav";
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
      <AdminNav items={NAV} />
      <main className="mx-auto max-w-6xl px-4 py-5">{children}</main>
    </>
  );
}
