import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import { getSettings } from "@/lib/services/core";
import { Header } from "@/components/Header";
import { Icon, type IconName } from "@/components/icons";
import { Splash } from "@/components/Splash";
import { demoSignInAction } from "../actions";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Welcome" };

const ROLE_LABEL: Record<string, string> = { admin: "Operator", driver: "Driver", customer: "Customer", hotel_account: "Hotel staff" };
// The three doors. Each one opens the part of the app made for that person.
const DOORS: { role: string; icon: IconName; title: string; text: string }[] = [
  { role: "customer", icon: "user", title: "I need a ride", text: "Book a local driver. See the price first." },
  { role: "driver", icon: "car", title: "I am a driver", text: "Go online. Take jobs close to home." },
  { role: "admin", icon: "chart", title: "I run the service", text: "Operator: bookings, drivers and prices." },
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = "", error } = await searchParams;
  const s = await getSession();
  if (s) redirect(next.startsWith("/") && !next.startsWith("//") ? next : homeFor(s.role));
  const [demoUsers, brand] = await asService(async (tx) => [
    env.demoAuth
      ? await tx`select id, full_name, role, email from profiles where deleted_at is null order by case role when 'customer' then 1 when 'driver' then 2 when 'admin' then 3 else 4 end, created_at`
      : [],
    await getSettings(tx),
  ] as const);
  const supabaseReady = !!(env.supabaseUrl && env.supabaseAnonKey);
  const first = (role: string) => demoUsers.find((u) => u.role === role);
  const hotel = first("hotel_account");
  const emailForm = supabaseReady && <LoginForm supabaseUrl={env.supabaseUrl} supabaseAnonKey={env.supabaseAnonKey} next={next} />;
  return (
    <>
      <Splash name={brand.brand_name} line={brand.community_name} />
      <Header />
      <main className="mx-auto max-w-md px-4 py-6">
        {error && <p className="mb-3 rounded-2xl bg-danger/10 p-3 text-sm text-danger">That sign-in link did not work. Please try again.</p>}
        {env.demoAuth ? (
          <div data-testid="demo-login">
            <p className="eyebrow">Welcome to {brand.brand_name}</p>
            <h1 className="mt-1 text-[2rem] leading-[1.1] text-navy">Who are you?</h1>
            <p className="mt-2 text-sm text-muted">Pick one. We will show you the right screen. This is a demo, so no password is needed.</p>
            <div className="mt-5 space-y-3">
              {DOORS.map((d, i) => {
                const u = first(d.role);
                if (!u) return null;
                return (
                  <form key={d.role} action={demoSignInAction} className="animate-rise" style={{ animationDelay: `${i * 70}ms` }}>
                    <input type="hidden" name="userId" value={u.id} />
                    <input type="hidden" name="next" value={next} />
                    <button className="group flex w-full cursor-pointer items-center gap-4 rounded-2xl border border-line bg-white p-5 text-left transition hover:border-navy/40 active:scale-[0.99]" data-testid={`role-${d.role}`}>
                      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-navy text-white"><Icon name={d.icon} size={26} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-xl font-extrabold tracking-[-0.03em] text-navy">{d.title}</span>
                        <span className="mt-0.5 block text-sm text-muted">{d.text}</span>
                      </span>
                      <span className="text-muted transition group-hover:translate-x-0.5 group-hover:text-navy"><Icon name="chevron" size={20} /></span>
                    </button>
                  </form>
                );
              })}
            </div>
            {hotel && (
              <form action={demoSignInAction} className="mt-4 text-center">
                <input type="hidden" name="userId" value={hotel.id} />
                <input type="hidden" name="next" value={next} />
                <button className="cursor-pointer text-sm font-semibold text-navy underline underline-offset-4" data-testid="role-hotel_account">I book for a hotel or business</button>
              </form>
            )}
            <details className="card mt-6 p-4" data-testid="demo-all">
              <summary className="cursor-pointer text-sm font-semibold text-navy">More sign-in options</summary>
              <p className="mt-3 text-sm text-muted">Sign in as one demo person:</p>
              <div className="mt-2 space-y-2">
                {demoUsers.map((u) => (
                  <form key={u.id} action={demoSignInAction}>
                    <input type="hidden" name="userId" value={u.id} />
                    <input type="hidden" name="next" value={next} />
                    <button className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line p-3 text-left text-sm transition hover:bg-mist" data-testid={`demo-${u.role}`} data-email={u.email}>
                      <span className="font-semibold text-ink">{u.full_name}</span>
                      <span className="text-xs text-muted">{ROLE_LABEL[u.role]}</span>
                    </button>
                  </form>
                ))}
              </div>
              {emailForm && <div className="mt-5 border-t border-line pt-4"><p className="mb-3 text-sm text-muted">Or sign in with your own email:</p>{emailForm}</div>}
            </details>
          </div>
        ) : emailForm ? (
          <div className="card animate-rise">
            <h1 className="h2 mb-3">Sign in</h1>
            {emailForm}
          </div>
        ) : (
          <p className="card text-sm text-danger">Sign-in is not set up yet. Add the Supabase keys (see README).</p>
        )}
      </main>
    </>
  );
}
