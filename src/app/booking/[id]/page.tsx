import { notFound } from "next/navigation";
import { requireArea } from "@/lib/auth";
import { getBookingView } from "@/lib/services/bookings";
import { BookingLive } from "@/components/BookingLive";
import { Footer, Header } from "@/components/Header";

export const metadata = { title: "Your booking" };

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireArea("customer", `/booking/${id}`);
  const view = await getBookingView(s, id);
  if (!view) notFound();
  // Dates become strings when passed to the browser.
  const plain = JSON.parse(JSON.stringify(view));
  return (
    <>
      <Header area="customer" />
      <main className="mx-auto max-w-6xl px-4 pb-4">
        <BookingLive id={id} initial={plain} canCancelRoles backHref={s.role === "hotel_account" ? "/business" : s.role === "admin" ? "/admin/bookings" : "/"} />
      </main>
      <Footer />
    </>
  );
}
