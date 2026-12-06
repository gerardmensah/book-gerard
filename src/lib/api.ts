import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./env";

/** Wraps a route handler: turns known errors into clean JSON, hides everything else. */
export function route<C>(fn: (req: Request, ctx: C) => Promise<Response | object>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      const out = await fn(req, ctx);
      return out instanceof Response ? out : NextResponse.json(out);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorMessage(e: unknown): { code: string; message: string; status: number } {
  if (e instanceof AppError) return { code: e.code, message: e.message, status: e.status };
  if (e instanceof ZodError) return { code: "invalid", message: e.issues[0]?.message ?? "Invalid input.", status: 400 };
  const msg = e instanceof Error ? e.message : String(e);
  // Database guard triggers raise readable codes, e.g. "DRIVER_NOT_ELIGIBLE: ...".
  const m = /^([A-Z_]{6,}): (.+)$/.exec(msg);
  if (m) return { code: m[1].toLowerCase(), message: m[2], status: 409 };
  console.error("[server error]", e);
  return { code: "server_error", message: "Something went wrong. Please try again.", status: 500 };
}

export function errorResponse(e: unknown) {
  const { code, message, status } = errorMessage(e);
  return NextResponse.json({ error: message, code }, { status });
}

export function csv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return "";
    let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n") + "\r\n";
}

export function csvResponse(name: string, body: string) {
  return new Response(body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
