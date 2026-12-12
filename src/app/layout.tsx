import type { Metadata, Viewport } from "next";
import "./globals.css";
import { GeistSans } from "geist/font/sans";
import { themeCssVars } from "@/theme";
import { getBranding } from "@/lib/services/core";
import { env } from "@/lib/env";
import { CookieConsent } from "@/components/CookieConsent";
import { ServiceWorker } from "@/components/ServiceWorker";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBranding();
  const name = b?.brand_name ?? "Neighbour Drivers";
  return {
    title: { default: `${name} – ${b?.brand_tagline ?? "Driven by your neighbours"}`, template: `%s · ${name}` },
    description: `${name} · ${b?.community_name ?? "Royal Wharf"}. Pre-booked private hire with licensed drivers who live in your development.`,
    manifest: "/manifest.webmanifest",
    appleWebApp: { capable: true, title: name, statusBarStyle: "black-translucent" },
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = { themeColor: "#0b1a33", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const b = await getBranding();
  return (
    <html lang="en-GB" className={GeistSans.variable}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: themeCssVars(b?.accent_color) }} />
      </head>
      <body className="min-h-full font-sans">
        {!env.liveBookings && (
          <div role="status" data-testid="demo-banner" className="bg-accent px-3 py-1 text-center text-[12px] font-semibold leading-snug text-accent-ink">
            Demo – not taking bookings yet. No real rides, no card is charged.
          </div>
        )}
        {children}
        <CookieConsent />
        <ServiceWorker />
      </body>
    </html>
  );
}
