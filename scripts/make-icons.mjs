// Draws the app icons from the theme colours. Run again after re-branding:  node scripts/make-icons.mjs
import { chromium } from "playwright";
const navy = "#0b1a33", accent = "#e0a526";
const svg = (size, pad) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
<rect width="100" height="100" fill="${navy}"/>
<g transform="translate(50 50) scale(${1 - pad}) translate(-50 -50)">
<path d="M28 36 50 77 72 36" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="50" cy="33" r="8.5" fill="${accent}"/></g></svg>`;
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, pad] of [["icon-192", 192, 0], ["icon-512", 512, 0], ["icon-maskable-512", 512, 0.22], ["apple-touch-icon", 180, 0.05]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${svg(size, pad)}</body>`);
  await page.screenshot({ path: `public/icons/${name}.png` });
}
await browser.close();
