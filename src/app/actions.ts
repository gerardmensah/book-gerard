"use server";
import { redirect } from "next/navigation";
import { demoSignIn, homeFor, signOut } from "@/lib/auth";
import { asService } from "@/lib/db";
import { env } from "@/lib/env";
import type { Role } from "@/lib/permissions";

export async function signOutAction() {
  await signOut();
  redirect("/");
}

export async function demoSignInAction(formData: FormData) {
  if (!env.demoAuth) redirect("/login");
  const userId = String(formData.get("userId") ?? "");
  const next = String(formData.get("next") ?? "");
  const rows = await asService((tx) => tx`select id, role from profiles where id = ${userId} and deleted_at is null`);
  if (!rows[0]) redirect("/login");
  await demoSignIn(rows[0].id);
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : homeFor(rows[0].role as Role));
}
