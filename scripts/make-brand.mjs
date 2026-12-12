// Builds the Vicino brand files in brand/vicino: logos (SVG), colour tokens and the brand strategy page.
// Run again after changing the name, colours or wording:  node scripts/make-brand.mjs
import fs from "node:fs";
import opentype from "opentype.js";

const C = { noir: "#141312", ivory: "#f6f1e7", champagne: "#b9975b", paper: "#fbf8f2", stone: "#6f695e", line: "#e6dfd0", pine: "#1f6f4a", brick: "#a8362b", white: "#ffffff" };
const woff = fs.readFileSync("node_modules/@fontsource/tenor-sans/files/tenor-sans-latin-400-normal.woff");
const font = opentype.parse(woff.buffer.slice(woff.byteOffset, woff.byteOffset + woff.byteLength));

function text(str, size, track = 0) {
  let x = 0, d = "", top = Infinity, bottom = -Infinity;
  for (const ch of str) {
    const g = font.charToGlyph(ch), p = g.getPath(x, 0, size), bb = p.getBoundingBox();
    if (Number.isFinite(bb.y1)) { top = Math.min(top, bb.y1); bottom = Math.max(bottom, bb.y2); }
    d += p.toPathData(2);
    x += (g.advanceWidth / font.unitsPerEm) * size + track;
  }
  return { d, w: x - track, top, bottom };
}

// The mark: a V inside a fine champagne ring. A seal, like a house crest.
const V = text("V", 58);
const markInner = (ink, ring = C.champagne, sw = 2.4) =>
  `<circle cx="50" cy="50" r="36" fill="none" stroke="${ring}" stroke-width="${sw}"/><path transform="translate(${(50 - V.w / 2).toFixed(2)} ${(50 - (V.top + V.bottom) / 2).toFixed(2)})" d="${V.d}" fill="${ink}"/>`;
const mark = (tile, ink) => `<rect width="100" height="100" rx="22" fill="${tile}"/>${markInner(ink)}`;
const svg = (w, h, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Vicino">${inner}</svg>\n`;

const WORD = text("VICINO", 100, 22);
const wordmark = (ink) => { const pad = 8; return svg(Math.round(WORD.w + pad * 2), Math.round(WORD.bottom - WORD.top + pad * 2), `<path transform="translate(${pad} ${pad - WORD.top})" d="${WORD.d}" fill="${ink}"/>`); };
const logo = (tile, markInk, ink) => { const s = 0.6, gap = 30, y = (100 - (WORD.bottom - WORD.top) * s) / 2 - WORD.top * s; return svg(Math.round(100 + gap + WORD.w * s + 4), 100, `${mark(tile, markInk)}<path transform="translate(${100 + gap} ${y.toFixed(2)}) scale(${s})" d="${WORD.d}" fill="${ink}"/>`); };
const stacked = (ink, ringInk) => { const s = 0.5, w = Math.round(WORD.w * s + 40); return svg(w, 190, `<g transform="translate(${w / 2 - 50} 0)">${markInner(ringInk)}</g><path transform="translate(20 ${(140 - WORD.top * s).toFixed(2)}) scale(${s})" d="${WORD.d}" fill="${ink}"/>`); };

fs.mkdirSync("brand/vicino", { recursive: true });
const out = (n, s) => fs.writeFileSync(`brand/vicino/${n}`, s);
out("mark.svg", svg(100, 100, mark(C.noir, C.ivory)));
out("mark-ivory.svg", svg(100, 100, mark(C.ivory, C.noir)));
out("mark-on-light.svg", svg(100, 100, markInner(C.noir)));
out("mark-on-dark.svg", svg(100, 100, markInner(C.ivory)));
out("wordmark.svg", wordmark(C.noir));
out("wordmark-ivory.svg", wordmark(C.ivory));
out("logo.svg", logo(C.noir, C.ivory, C.noir));
out("logo-ivory.svg", logo(C.ivory, C.noir, C.ivory));
out("logo-stacked.svg", stacked(C.noir, C.noir));
out("logo-stacked-ivory.svg", stacked(C.ivory, C.ivory));
for (const f of ["logo-white.svg", "wordmark-white.svg"]) fs.rmSync(`brand/vicino/${f}`, { force: true });
out("tokens.json", JSON.stringify({ name: "Vicino", tagline: "Close to home.", colour: C, font: { display: "Tenor Sans (400)", text: "Geist (400, 600, 700)" }, radius: { tile: "22%", card: 24, button: 16 } }, null, 2) + "\n");

if (process.argv.includes("--logos-only")) process.exit(0);
const { strategy } = await import("./brand-strategy.mjs");
out("brand-strategy.html", strategy({ C, read: (f) => fs.readFileSync(`brand/vicino/${f}`, "utf8").replace(/ width="\d+" height="\d+"/, ""), fontB64: fs.readFileSync("node_modules/@fontsource/tenor-sans/files/tenor-sans-latin-400-normal.woff2").toString("base64") }));
console.log("brand files written");
