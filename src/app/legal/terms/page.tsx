import { getSettings } from "@/lib/services/core";
import { Footer, Header } from "@/components/Header";

export const metadata = { title: "Terms" };

export default async function Terms() {
  const s = await getSettings();
  return (
    <>
      <Header />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6 text-sm leading-relaxed">
        <div className="card border-danger bg-danger/5 text-danger" data-testid="solicitor-notice">
          <b>PLACEHOLDER – NOT LEGAL ADVICE.</b> This page is a starting draft written by the app developer. It must be reviewed and approved by a solicitor before the app goes live.
        </div>
        <h1 className="h1">Terms of booking</h1>
        <p><b>1. Who you are booking with.</b> Your booking is accepted by {s.operator_name}, a private hire operator licensed by Transport for London{ s.tfl_operator_licence ? ` (licence ${s.tfl_operator_licence})` : " (licence number: [TO ADD ONCE GRANTED])"}. The operator accepts your booking as principal and is responsible for the journey.</p>
        <p><b>2. Pre-booked only.</b> Every journey must be booked through this app before it starts. Drivers cannot accept passengers who have not booked.</p>
        <p><b>3. Fares.</b> You are shown a fare estimate before you book. Waiting time after the free period and extra stops are added at the rates shown in the app. [SOLICITOR: confirm fare wording.]</p>
        <p><b>4. Payment.</b> Your card is authorised when you book and charged when the trip ends. Business accounts are invoiced monthly on the agreed credit terms.</p>
        <p><b>5. Cancelling.</b> You can cancel in the app before the passenger is on board. [CANCELLATION AND NO-SHOW FEES – TO DECIDE.]</p>
        <p><b>6. Your responsibilities.</b> Be ready at the pickup point, wear a seatbelt, and treat the driver and vehicle with respect. Tell us when booking if you need a child seat or have accessibility needs.</p>
        <p><b>7. Lost property and complaints.</b> Use &quot;Report a problem&quot; in the app. We log every report and will reply. You can also complain to TfL.</p>
        <p><b>8. Liability.</b> [SOLICITOR TO DRAFT – must comply with the Consumer Rights Act 2015.]</p>
        <p><b>9. Law.</b> These terms are governed by the law of England and Wales.</p>
      </main>
      <Footer />
    </>
  );
}
