import { requireArea } from "@/lib/auth";
import { Footer, Header } from "@/components/Header";

export const metadata = { title: "Business portal" };

export default async function BusinessLayout({ children }: { children: React.ReactNode }) {
  await requireArea("business", "/business");
  return (
    <>
      <Header area="business" />
      <main className="mx-auto max-w-6xl px-4 py-4">{children}</main>
      <Footer />
    </>
  );
}
