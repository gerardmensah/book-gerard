import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import { Header } from "@/components/Header";
import { Icon } from "@/components/icons";
import { demoSignInAction } from "../actions";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in" };

const ROLE_LABEL: Record<string, string> = { admin: "Operator (admin + driver)", driver: "Driver", customer: "Customer", hotel_account: "Hotel staff" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next = "", error } = await searchParams;
  const s = await getSession();
  if (s) redirect(next.startsWith("/") && !next.startsWith("//") ? next : homeFor(s.role));
  const demoUsers = env.demoAuth
    ? await asService((tx) => tx`select id, full_name, role, email from profiles where deleted_at is null order by case role when 'customer' then 1 when 'admin' then 2 when 'driver' then 3 else 4 end, created_at`)
    : [];
  const supabaseReady = !!(env.supabaseUrl && env.supabaseAnonKey);
  const initial = (n: string) => n.trim().charAt(0).toUpperCase();
  return (
    <>
      <Header />
      <main className="mx-auto max-w-md px-4 py-6">
        <div className="panel animate-rise rounded-[1.75rem] p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">Pre-booked private hire · London</p>
          <h1 className="mt-2 text-[2rem] font-bold leading-[1.1] tracking-tight">Driven by<br />your neighbours.</h1>
          <p className="mt-2 text-sm text-white/70">Licensed private hire drivers who live in your development. Book ahead, track your driver, see your receipts.</p>
        </div>
        {error && <p className="mt-3 rounded-2xl bg-danger/10 p-3 text-sm text-danger">That sign-in link did not work. Please try again.</p>}
        {supabaseReady && (
          <div className="card mt-3 animate-rise">
            <h2 className="h2 mb-3">Sign in</h2>
            <LoginForm supabaseUrl={env.supabaseUrl} supabaseAnonKey={env.supabaseAnonKey} next={next} />
          </div>
        )}
        {env.demoAuth && (
          <div className="card mt-3 animate-rise" data-testid="demo-login">
            <h2 className="h2">Try the demo</h2>
            <p className="mt-1 text-sm text-muted">One tap, no password. Pick who you want to be.</p>
            <div className="mt-3 space-y-2">
              {demoUsers.map((u) => (
                <form key={u.id} action={demoSignInAction}>
                  <input type="hidden" name="userId" value={u.id} />
                  <input type="hidden" name="next" value={next} />
                  <button className="group flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-line p-3 text-left transition hover:border-navy/40 hover:bg-mist active:scale-[0.99]" data-testid={`demo-${u.role}`} data-email={u.email}>
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-navy text-base font-bold text-white">{initial(u.full_name)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-ink">{u.full_name}</span>
                      <span className="block text-xs text-muted">{ROLE_LABEL[u.role]}</span>
                    </span>
                    <span className="text-muted transition group-hover:translate-x-0.5 group-hover:text-navy"><Icon name="chevron" size={18} /></span>
                  </button>
                </form>
              ))}
            </div>
          </div>
        )}
        {!supabaseReady && !env.demoAuth && (
          <p className="card mt-3 text-sm text-danger">Sign-in is not set up yet. Add the Supabase keys (see README).</p>
        )}
      </main>
    </>
  );
}
