"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export async function api<T = unknown>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { error?: string }).error ?? "Something went wrong. Please try again.");
  return data as T;
}

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPA_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/**
 * Keeps data fresh. Polls every `ms` (always works), and when Supabase Realtime is configured
 * it also refetches the moment one of the watched tables changes.
 */
export function useLive<T>(url: string | null, ms: number, initial: T | null = null, tables: string[] = []) {
  const [data, setData] = useState<T | null>(initial);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const refresh = useCallback(async () => {
    if (!url || busy.current) return;
    busy.current = true;
    try {
      setData(await api<T>(url));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Offline");
    } finally {
      busy.current = false;
    }
  }, [url]);

  useEffect(() => {
    if (!url) return;
    const first = setTimeout(refresh, 0);
    const t = setInterval(() => document.visibilityState === "visible" && refresh(), ms);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, ms, refresh]);

  const tableKey = tables.join(",");
  useEffect(() => {
    if (!SUPA_URL || !SUPA_KEY || !tableKey) return;
    const supabase = createBrowserClient(SUPA_URL, SUPA_KEY);
    let channel = supabase.channel(`live-${tableKey}-${Math.random().toString(36).slice(2)}`);
    for (const table of tableKey.split(",")) channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, () => refresh());
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [tableKey, refresh]);

  return { data, error, refresh, setData };
}
