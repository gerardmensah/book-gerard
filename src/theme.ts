// The single theme file. Re-brand a white-label deployment by changing these
// (the accent can also be changed live from Admin > Settings).
export const theme = {
  navy: "#000000",
  navyDeep: "#000000",
  navySoft: "#1c1c1e",
  white: "#ffffff",
  mist: "#f3f3f3",
  line: "#e6e6e6",
  ink: "#000000",
  muted: "#6b6b6b",
  accent: "#ffe600",
  accentInk: "#000000",
  // A pale tint of the accent, for small details on dark panels.
  accentSoft: "#ffe600",
  danger: "#a8362b",
  success: "#1f6f4a",
} as const;

export function themeCssVars(accentOverride?: string): string {
  const t = { ...theme, accent: accentOverride && /^#[0-9a-fA-F]{6}$/.test(accentOverride) ? accentOverride : theme.accent };
  return `:root{--navy:${t.navy};--navy-deep:${t.navyDeep};--navy-soft:${t.navySoft};--white:${t.white};--mist:${t.mist};--line:${t.line};--ink:${t.ink};--muted:${t.muted};--accent:${t.accent};--accent-ink:${t.accentInk};--accent-soft:${t.accentSoft};--danger:${t.danger};--success:${t.success};}`;
}
