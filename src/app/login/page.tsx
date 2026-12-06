import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import { Header } from "@/components/Header";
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
  return (
    <>
      <Header />
      <main className="mx-auto max-w-md px-4 py-8">
        <h1 className="h1">Sign in</h1>
        {error && <p className="mt-3 rounded-xl bg-danger/10 p-3 text-sm text-danger">That sign-in link did not work. Please try again.</p>}
        {supabaseReady && (
          <div className="card mt-5">
            <LoginForm supabaseUrl={env.supabaseUrl} supabaseAnonKey={env.supabaseAnonKey} next={next} />
          </div>
        )}
        {env.demoAuth && (
          <div className="card mt-5" data-testid="demo-login">
            <h2 className="h2">Demo sign-in</h2>
            <p className="mt-1 text-sm text-muted">One tap, no password. Only shown while the app is in demo mode.</p>
            <div className="mt-3 space-y-2">
              {demoUsers.map((u) => (
                <form key={u.id} action={demoSignInAction}>
                  <input type="hidden" name="userId" value={u.id} />
                  <input type="hidden" name="next" value={next} />
                  <button className="btn-ghost w-full justify-between text-left" data-testid={`demo-${u.role}`} data-email={u.email}>
                    <span>{u.full_name}</span>
                    <span className="text-xs font-normal text-muted">{ROLE_LABEL[u.role]}</span>
                  </button>
                </form>
              ))}
            </div>
          </div>
        )}
        {!supabaseReady && !env.demoAuth && (
          <p className="card mt-5 text-sm text-danger">Sign-in is not set up yet. Add the Supabase keys (see README).</p>
        )}
      </main>
    </>
  );
}
