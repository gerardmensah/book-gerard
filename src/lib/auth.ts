import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { createServerClient } from "@supabase/ssr";
import { asService } from "./db";
import { AppError, env } from "./env";
import { canAccessArea, type Actor, type Area, type Role } from "./permissions";

export type Session = Actor & { name: string; email: string | null; phone: string | null };

const DEMO_COOKIE = "bg_demo_session";

function demoKey() {
  if (env.demoAuthSecret.length < 16) throw new AppError("config", "DEMO_AUTH_SECRET must be at least 16 characters", 500);
  return new TextEncoder().encode(env.demoAuthSecret);
}

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const c of list) store.set(c.name, c.value, c.options);
        } catch {
          /* called from a Server Component: cookies are read-only there */
        }
      },
    },
  });
}

async function currentUserId(): Promise<string | null> {
  const store = await cookies();
  if (env.demoAuth) {
    const token = store.get(DEMO_COOKIE)?.value;
    if (token) {
      try {
        const { payload } = await jwtVerify(token, demoKey());
        if (typeof payload.sub === "string") return payload.sub;
      } catch {
        /* bad or expired demo cookie */
      }
    }
  }
  if (env.supabaseUrl && env.supabaseAnonKey) {
    const supabase = await supabaseServer();
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
  }
  return null;
}

export const getSession = cache(async (): Promise<Session | null> => {
  const userId = await currentUserId();
  if (!userId) return null;
  const rows = await asService(
    (tx) => tx`
      select p.id, p.role, p.full_name, p.email, p.phone, d.id as driver_id, bu.business_account_id
      from profiles p
      left join drivers d on d.user_id = p.id
      left join business_users bu on bu.user_id = p.id
      where p.id = ${userId} and p.deleted_at is null`,
  );
  const p = rows[0];
  if (!p) return null;
  return {
    userId: p.id,
    role: p.role as Role,
    driverId: p.driver_id,
    businessAccountId: p.business_account_id,
    name: p.full_name,
    email: p.email,
    phone: p.phone,
  };
});

/** For pages: sends the visitor to sign in (or home) if they may not be here. */
export async function requireArea(area: Area, next: string): Promise<Session> {
  const s = await getSession();
  if (!s) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!canAccessArea(s.role, area)) redirect("/");
  return s;
}

/** For API routes and server actions: throws instead of redirecting. */
export async function requireSession(area?: Area): Promise<Session> {
  const s = await getSession();
  if (!s) throw new AppError("unauthenticated", "Please sign in.", 401);
  if (area && !canAccessArea(s.role, area)) throw new AppError("forbidden", "You do not have access to this.", 403);
  return s;
}

export async function demoSignIn(userId: string) {
  if (!env.demoAuth) throw new AppError("forbidden", "Demo sign-in is switched off.", 403);
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setExpirationTime("12h").sign(demoKey());
  (await cookies()).set(DEMO_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: env.appUrl.startsWith("https"), path: "/", maxAge: 43200 });
}

export async function signOut() {
  const store = await cookies();
  store.delete(DEMO_COOKIE);
  if (env.supabaseUrl && env.supabaseAnonKey) {
    const supabase = await supabaseServer();
    await supabase.auth.signOut();
  }
}

export function homeFor(role: Role): string {
  if (role === "admin") return "/admin";
  if (role === "driver") return "/driver";
  if (role === "hotel_account") return "/business";
  return "/";
}
