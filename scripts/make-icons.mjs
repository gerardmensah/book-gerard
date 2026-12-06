// Draws the app icons from the theme colours. Run again after re-branding:  node scripts/make-icons.mjs
import { chromium } from "playwright";
const navy = "#0b1a33", accent = "#e0a526";
const svg = (size, pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
<rect width="100" height="100" fill="${navy}"/>
<g transform="translate(50 50) scale(${1 - pad}) translate(-50 -50)">
<text x="50" y="66" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="52" fill="#fff">BG</text>
<rect x="24" y="76" width="52" height="6" rx="3" fill="${accent}"/></g></svg>`;
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of [["icon-192", 192, 0], ["icon-512", 512, 0], ["icon-maskable-512", 512, 0.22], ["apple-touch-icon", 180, 0.05]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size, pad)}</body>`);
  await page.screenshot({ path: `public/icons/${name}.png` });
}
await browser.close();
