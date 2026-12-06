import { getSettings } from "@/lib/services/core";
import { Footer, Header } from "@/components/Header";

export const metadata = { title: "Privacy policy" };

export default async function Privacy() {
  const s = await getSettings();
  return (
    <>
      <Header />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6 text-sm leading-relaxed">
        <div className="card border-danger bg-danger/5 text-danger" data-testid="solicitor-notice">
          <b>PLACEHOLDER – NOT LEGAL ADVICE.</b> This page is a starting draft written by the app developer. It must be reviewed and approved by a solicitor, and the ICO registration number added, before the app goes live.
        </div>
        <h1 className="h1">Privacy policy</h1>
        <p><b>Who we are.</b> {s.operator_name} (&quot;we&quot;) runs {s.brand_name}. Operating centre: {s.operating_centre_address || "[ADDRESS – TO ADD]"}. Contact: {s.support_email || "[EMAIL – TO ADD]"}. ICO registration number: [TO ADD].</p>
        <h2 className="h2">What we collect and why</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><b>Account details</b> (name, email, mobile) – to sign you in and contact you about bookings. Lawful basis: contract.</li>
          <li><b>Booking details</b> (pickup, destination, times, passenger name, fare) – to provide the ride. We must also keep booking records for at least 12 months under private hire law. Lawful basis: contract and legal obligation.</li>
          <li><b>Location</b> – your pickup point if you choose &quot;use my location&quot;. Driver location is collected only while a driver is available or on a trip. Lawful basis: contract.</li>
          <li><b>Payment</b> – card payments are handled by Stripe. We never see or store your full card number.</li>
          <li><b>Complaints and lost property reports</b> – to deal with them and because we must keep records. Lawful basis: legal obligation.</li>
          <li><b>Driver documents</b> (licences, insurance) – to check drivers are legally allowed to work. Lawful basis: legal obligation.</li>
        </ul>
        <h2 className="h2">Who we share it with</h2>
        <p>Your driver (name, pickup, destination, phone for the trip). Our service providers: Supabase (database and sign-in), Cloudflare (hosting), Stripe (payments), Mapbox (maps), Twilio (text messages), Resend (email). Transport for London or the police if the law requires it. [SOLICITOR: confirm international transfer wording for each provider.]</p>
        <h2 className="h2">How long we keep it</h2>
        <p>Booking, complaint and lost property records: at least 12 months, then [RETENTION PERIOD – TO CONFIRM]. Trip route history: [PERIOD – TO CONFIRM]. Account details: until you delete your account.</p>
        <h2 className="h2">Your rights</h2>
        <p>You can see, correct, download or delete your data. In the app: My account → My data. You can also email us. You have the right to complain to the Information Commissioner&apos;s Office (ico.org.uk).</p>
        <h2 className="h2">Cookies</h2>
        <p>We use only essential cookies: to keep you signed in and to take payments securely. We do not use advertising or tracking cookies.</p>
      </main>
      <Footer />
    </>
  );
}
