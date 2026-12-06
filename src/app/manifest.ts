import type { MetadataRoute } from "next";
import { getBranding } from "@/lib/services/core";
import { theme } from "@/theme";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const b = await getBranding();
  const name = b?.brand_name ?? "Book Gerard";
  return {
    name: `${name} – ${b?.brand_tagline ?? "by Mensah Labs"}`,
    short_name: name,
    description: "Pre-booked private hire in London.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: theme.navy,
    theme_color: theme.navy,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Driver", url: "/driver" }, { name: "My trips", url: "/account" }],
  };
}
