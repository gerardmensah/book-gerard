// Draws the app icons from the brand mark. Run after scripts/make-brand.mjs:  node scripts/make-icons.mjs
import fs from "node:fs";
import { chromium } from "playwright";
const inner = fs.readFileSync("brand/vicino/mark-on-dark.svg", "utf8").replace(/^<svg[^>]*>|<\/svg>\s*$/g, "").replace('stroke-width="2.4"', 'stroke-width="2.8"');
const svg = (size, pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
<rect width="100" height="100" fill="#141312"/><g transform="translate(50 50) scale(${1 - pad}) translate(-50 -50)">${inner}</g></svg>`;
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of [["icon-192", 192, 0], ["icon-512", 512, 0], ["icon-maskable-512", 512, 0.22], ["apple-touch-icon", 180, 0.05]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size, pad)}</body>`);
  await page.screenshot({ path: `public/icons/${name}.png` });
}
await browser.close();
