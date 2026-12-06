// The single theme file. Re-brand a white-label deployment by changing these
// (the accent can also be changed live from Admin > Settings).
export const theme = {
  navy: "#0b1a33",
  navyDeep: "#071226",
  navySoft: "#16294d",
  white: "#ffffff",
  mist: "#f3f5f9",
  line: "#dfe4ee",
  ink: "#101828",
  muted: "#5b667a",
  accent: "#e0a526",
  accentInk: "#0b1a33",
  danger: "#c0362c",
  success: "#1f8a4c",
} as const;

export function themeCssVars(accentOverride?: string): string {
  const t = { ...theme, accent: accentOverride && /^#[0-9a-fA-F]{6}$/.test(accentOverride) ? accentOverride : theme.accent };
  return `:root{--navy:${t.navy};--navy-deep:${t.navyDeep};--navy-soft:${t.navySoft};--white:${t.white};--mist:${t.mist};--line:${t.line};--ink:${t.ink};--muted:${t.muted};--accent:${t.accent};--accent-ink:${t.accentInk};--danger:${t.danger};--success:${t.success};}`;
}
