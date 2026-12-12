// The single theme file. Re-brand a white-label deployment by changing these
// (the accent can also be changed live from Admin > Settings).
export const theme = {
  navy: "#141312",
  navyDeep: "#0a0908",
  navySoft: "#2b2824",
  white: "#ffffff",
  mist: "#f6f1e7",
  line: "#e6dfd0",
  ink: "#141312",
  muted: "#6f695e",
  accent: "#b9975b",
  accentInk: "#141312",
  danger: "#a8362b",
  success: "#1f6f4a",
} as const;

export function themeCssVars(accentOverride?: string): string {
  const t = { ...theme, accent: accentOverride && /^#[0-9a-fA-F]{6}$/.test(accentOverride) ? accentOverride : theme.accent };
  return `:root{--navy:${t.navy};--navy-deep:${t.navyDeep};--navy-soft:${t.navySoft};--white:${t.white};--mist:${t.mist};--line:${t.line};--ink:${t.ink};--muted:${t.muted};--accent:${t.accent};--accent-ink:${t.accentInk};--danger:${t.danger};--success:${t.success};}`;
}
