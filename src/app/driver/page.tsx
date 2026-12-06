import { redirect } from "next/navigation";
import { requireArea } from "@/lib/auth";
import { getDriverState } from "@/lib/services/driver";
import { DriverApp } from "@/components/DriverApp";
import { Header } from "@/components/Header";

export const metadata = { title: "Driver" };

export default async function DriverPage() {
  const s = await requireArea("driver", "/driver");
  if (!s.driverId) redirect("/admin/drivers");
  const state = JSON.parse(JSON.stringify(await getDriverState(s)));
  return (
    <>
      <Header area="driver" />
      <main className="px-4 py-4">
        <DriverApp initial={state} />
      </main>
    </>
  );
}
