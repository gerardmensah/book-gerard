// Builds the Vicino logo files in brand/vicino from the brand font (Geist) and colours.
// Run again after changing the name or colours:  node scripts/make-brand.mjs
import fs from "node:fs";
import opentype from "opentype.js";

const NAME = "vicino";
const C = { midnight: "#0b1a33", lamp: "#e0a526", white: "#ffffff" };
const buf = fs.readFileSync("node_modules/geist/dist/fonts/geist-sans/Geist-Bold.ttf");
const font = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const SIZE = 100, TRACK = -2.2;

// Outline each letter. The dot of every "i" is split off so it can be gold: two dots, close together.
function wordmark(ink) {
  let x = 0, body = "", dots = "";
  for (const ch of NAME) {
    const g = font.charToGlyph(ch);
    const path = g.getPath(x, 0, SIZE);
    if (ch === "i") {
      // split the outline into its closed shapes; the one that sits highest is the dot
      const shapes = [];
      for (const c of path.commands) { if (c.type === "M") shapes.push([]); shapes.at(-1).push(c); }
      const top = (cmds) => Math.min(...cmds.filter((c) => "y" in c).map((c) => c.y));
      shapes.sort((p, q) => top(p) - top(q));
      const toD = (cmds) => { const q = new opentype.Path(); q.commands = cmds; return q.toPathData(2); };
      // Geist has square dots; ours are round, to match the dot in the mark
      const xs = shapes[0].filter((c) => "x" in c).map((c) => c.x), ys = shapes[0].filter((c) => "y" in c).map((c) => c.y);
      const r = ((Math.max(...xs) - Math.min(...xs)) / 2) * 1.12;
      dots += `<circle cx="${((Math.max(...xs) + Math.min(...xs)) / 2).toFixed(2)}" cy="${(Math.max(...ys) - r / 1.12).toFixed(2)}" r="${r.toFixed(2)}" fill="${C.lamp}"/>`;
      body += shapes.slice(1).map(toD).join("");
    } else body += path.toPathData(2);
    x += (g.advanceWidth / font.unitsPerEm) * SIZE + TRACK;
  }
  const box = font.getPath(NAME, 0, 0, SIZE).getBoundingBox();
  return { w: x - TRACK, top: box.y1, bottom: box.y2, svg: `<path d="${body}" fill="${ink}"/>${dots}` };
}

// The mark: a V that is also a map pin, with a lamp-gold dot. "Someone close by."
const mark = (ink, tile) => `${tile ? `<rect width="100" height="100" rx="24" fill="${tile}"/>` : ""}<path d="M28 36 50 77 72 36" fill="none" stroke="${ink}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="33" r="8.5" fill="${C.lamp}"/>`;

const svg = (w, h, inner, vb) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb ?? `0 0 ${w} ${h}`}" width="${w}" height="${h}" role="img" aria-label="Vicino">${inner}</svg>\n`;
const out = (name, s) => fs.writeFileSync(`brand/vicino/${name}`, s);

out("mark.svg", svg(100, 100, mark(C.white, C.midnight)));
out("mark-on-light.svg", svg(100, 100, mark(C.midnight, null)));
out("mark-on-dark.svg", svg(100, 100, mark(C.white, null)));

for (const [file, ink] of [["wordmark.svg", C.midnight], ["wordmark-white.svg", C.white]]) {
  const w = wordmark(ink), pad = 6, h = w.bottom - w.top + pad * 2;
  out(file, svg(Math.round(w.w + pad * 2), Math.round(h), `<g transform="translate(${pad} ${pad - w.top})">${w.svg}</g>`));
}
for (const [file, ink, tile, markInk] of [["logo.svg", C.midnight, C.midnight, C.white], ["logo-white.svg", C.white, C.white, C.midnight]]) {
  const w = wordmark(ink), H = 100, gap = 26, scale = 0.86;
  const y = (H - (w.bottom - w.top) * scale) / 2 - w.top * scale + 3;
  out(file, svg(Math.round(100 + gap + w.w * scale + 4), H, `${mark(markInk, tile)}<g transform="translate(${100 + gap} ${y.toFixed(1)}) scale(${scale})">${w.svg}</g>`));
}
fs.writeFileSync("brand/vicino/tokens.json", JSON.stringify({ name: "Vicino", colour: { midnight: C.midnight, lamp: C.lamp, porch: "#f7f3ea", mist: "#f3f5f9", ink: "#101828", slate: "#5b667a", go: "#1f8a4c", stop: "#c0362c", white: C.white }, font: { family: "Geist", weights: { regular: 400, semibold: 600, bold: 700 } }, radius: { tile: "24%", card: 24, button: 16 } }, null, 2) + "\n");
console.log("brand files written");

// ---------------------------------------------------------------- brand guide (one page, opens in any browser)
const read = (f) => fs.readFileSync(`brand/vicino/${f}`, "utf8").replace(/ width="\d+" height="\d+"/, "");
const sw = (name, hex, use, dark) => `<div class="sw"><div class="chip" style="background:${hex};${dark ? "color:#fff" : ""}">${hex}</div><b>${name}</b><span>${use}</span></div>`;
const guide = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vicino – brand pack</title>
<style>
@font-face{font-family:Geist;src:local("Geist"),url(https://cdn.jsdelivr.net/npm/geist@1/dist/fonts/geist-sans/Geist-Variable.woff2) format("woff2");font-weight:100 900}
:root{--midnight:#0b1a33;--lamp:#e0a526;--porch:#f7f3ea;--mist:#f3f5f9;--ink:#101828;--slate:#5b667a}
*{box-sizing:border-box}body{margin:0;font-family:Geist,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--porch);line-height:1.55;font-size:17px}
.wrap{max-width:1000px;margin:auto;padding:0 20px}
.cover{background:var(--midnight);color:#fff;padding:72px 0 64px}.cover svg{width:min(420px,80%);height:auto}.cover p{font-size:28px;font-weight:600;margin:28px 0 0;letter-spacing:-.01em}.cover small{display:block;margin-top:8px;color:#ffffff99;font-size:15px}
section{padding:44px 0;border-bottom:1px solid #0b1a3314}h2{font-size:30px;letter-spacing:-.02em;margin:0 0 6px;color:var(--midnight)}h2 i{font-style:normal;color:var(--lamp);margin-right:10px}h3{font-size:18px;margin:26px 0 8px;color:var(--midnight)}
p.lead{color:var(--slate);margin:0 0 18px;max-width:60ch}ul{padding-left:20px;margin:8px 0}li{margin:5px 0;max-width:62ch}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.tile{border-radius:24px;padding:28px;display:grid;place-items:center;min-height:170px;background:#fff}.tile.dark{background:var(--midnight)}.tile svg{max-width:100%;height:auto;width:240px}.tile.sm svg{width:96px}
.cap{font-size:14px;color:var(--slate);margin-top:8px}
.sw{display:flex;flex-direction:column;gap:2px}.chip{height:96px;border-radius:20px;display:flex;align-items:flex-end;padding:12px;font-size:13px;font-weight:600;border:1px solid #0b1a3314}.sw b{margin-top:8px}.sw span{font-size:14px;color:var(--slate)}
.type{background:#fff;border-radius:24px;padding:28px}.type .big{font-size:56px;font-weight:700;letter-spacing:-.03em;line-height:1;color:var(--midnight)}
table{border-collapse:collapse;width:100%;background:#fff;border-radius:20px;overflow:hidden}td,th{text-align:left;padding:12px 16px;border-bottom:1px solid #0b1a3312;vertical-align:top}th{background:var(--midnight);color:#fff;font-size:14px}
.do{color:#1f8a4c;font-weight:700}.dont{color:#c0362c;font-weight:700}
.phone{width:250px;border-radius:34px;background:#fff;border:8px solid var(--midnight);overflow:hidden}.phone .bar{background:var(--midnight);color:#fff;padding:14px;display:flex;gap:10px;align-items:center}.phone .bar svg{width:34px}.phone .bar b{display:block;line-height:1}.phone .bar small{font-size:10px;letter-spacing:.18em;color:#ffffff8c}.phone .body{padding:16px}.phone h4{margin:0 0 10px;font-size:22px;color:var(--midnight)}.fld{background:var(--mist);border-radius:14px;padding:12px;margin-bottom:8px;font-size:14px;color:var(--slate)}.btn{background:var(--lamp);border-radius:14px;padding:13px;text-align:center;font-weight:700;color:var(--midnight)}
.poster{background:var(--midnight);color:#fff;border-radius:24px;padding:28px;min-height:330px;display:flex;flex-direction:column;justify-content:space-between}.poster svg{width:150px}.poster b{font-size:34px;line-height:1.05;letter-spacing:-.02em}.poster b em{font-style:normal;color:var(--lamp)}
.sticker{width:220px;height:220px;border-radius:50%;background:#fff;border:6px solid var(--midnight);display:grid;place-items:center;text-align:center;padding:26px}.sticker svg{width:120px}.sticker span{display:block;margin-top:10px;font-size:12px;font-weight:600;color:var(--midnight);letter-spacing:.06em;text-transform:uppercase}
.icons{display:flex;gap:18px;align-items:flex-end;flex-wrap:wrap}.icons svg{border-radius:22%;box-shadow:0 10px 24px #0b1a3333}
.warn{background:#fff;border-left:5px solid var(--lamp);border-radius:14px;padding:14px 18px;margin-top:16px}
footer{padding:36px 0 60px;color:var(--slate);font-size:14px}
</style></head><body>
<div class="cover"><div class="wrap">${read("logo-white.svg")}<p>Close to home.</p><small>Brand pack · version 1 · by Mensah Labs</small></div></div>
<div class="wrap">

<section><h2><i>1</i>The idea</h2>
<ul><li>Vicino connects people with trusted helpers who live in the same development.</li><li>It starts with licensed private hire drivers. It can grow to other services.</li><li>The promise: someone close, someone you can trust, a fair price.</li></ul></section>

<section><h2><i>2</i>The name</h2>
<ul><li><b>Vicino</b> means "near" and "neighbour" in Italian.</li><li>Say it: <b>vi-CHEE-no</b>.</li><li>In writing, use a capital V: Vicino. In the logo it is lower case.</li><li>Never shorten it, and never add "the" in front of it.</li></ul></section>

<section><h2><i>3</i>The logo</h2><p class="lead">Two parts. The mark is a V that is also a map pin, with a gold dot: someone close by. The word has two gold dots, close together: two neighbours.</p>
<div class="grid"><div><div class="tile">${read("logo.svg")}</div><div class="cap">Main logo. Use this first.</div></div><div><div class="tile dark">${read("logo-white.svg")}</div><div class="cap">On dark backgrounds.</div></div></div>
<div class="grid" style="margin-top:16px"><div><div class="tile sm">${read("mark.svg")}</div><div class="cap">Mark. App icon, small spaces.</div></div><div><div class="tile sm">${read("mark-on-light.svg")}</div><div class="cap">Mark with no tile.</div></div><div><div class="tile">${read("wordmark.svg")}</div><div class="cap">Word only.</div></div><div><div class="tile dark">${read("wordmark-white.svg")}</div><div class="cap">Word only, on dark.</div></div></div>
<h3>Logo rules</h3><ul><li><span class="do">Do</span> leave clear space around it: at least the width of the letter "o".</li><li><span class="do">Do</span> keep the mark at 24 pixels or bigger.</li><li><span class="do">Do</span> keep the dots gold. Always.</li><li><span class="dont">Don't</span> stretch, tilt, outline or add shadows.</li><li><span class="dont">Don't</span> change the colours or put it on a busy photo.</li><li><span class="dont">Don't</span> redraw it or type it in another font.</li></ul></section>

<section><h2><i>4</i>Colour</h2><p class="lead">Dark blue for trust. Gold for the light left on for you. Use lots of white space, some Midnight, and only a little Lamp.</p>
<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
${sw("Midnight", "#0b1a33", "Main colour. Headers, text, buttons.", 1)}${sw("Lamp", "#e0a526", "Accent. The dots and the main button only.")}${sw("Porch", "#f7f3ea", "Warm background for print and posters.")}${sw("Mist", "#f3f5f9", "Cool background inside the app.")}${sw("Ink", "#101828", "Body text.", 1)}${sw("Slate", "#5b667a", "Small, quiet text.", 1)}${sw("Go", "#1f8a4c", "Success. Driver is free.", 1)}${sw("Stop", "#c0362c", "Errors and warnings only.", 1)}
</div><ul><li>Never put Lamp text on white. It is too hard to read.</li><li>Midnight on white, and white on Midnight, are both easy to read.</li></ul></section>

<section><h2><i>5</i>Type</h2><p class="lead">One font: Geist. It is free to use and easy to read.</p>
<div class="type"><div class="big">Close to home.</div><p style="font-weight:600;font-size:20px;margin:16px 0 4px">Headings: Geist Bold, tight spacing.</p><p style="margin:0">Body: Geist Regular, 16 to 18 pixels, with room between lines. Short sentences. No all-capitals for long text.</p></div>
<ul><li>Geist covers Latin letters. For Arabic, Chinese, Hindi and other scripts, pair it with Noto Sans.</li><li>Numbers: use the same font, so prices line up.</li></ul></section>

<section><h2><i>6</i>Voice</h2><p class="lead">Vicino sounds like a good neighbour: plain, warm and short.</p>
<table><tr><th>Say this</th><th>Not this</th></tr>
<tr><td>Your driver lives here.</td><td>Leveraging hyper-local mobility supply.</td></tr>
<tr><td>Kwame is 4 minutes away.</td><td>Your ride request is being processed.</td></tr>
<tr><td>Sorry, we cannot beat that price.</td><td>Unfortunately this offer is unavailable at this time.</td></tr>
<tr><td>Book ahead. A neighbour drives you.</td><td>Schedule premium on-demand transportation.</td></tr></table>
<ul><li>Use first names. Use real numbers.</li><li>Be honest when the answer is no.</li><li>No slang, no jokes about other companies, no exclamation marks.</li><li>Easy to translate: short words, no idioms.</li></ul></section>

<section><h2><i>7</i>How names work</h2><p class="lead">One brand everywhere. The place and the service change. Vicino does not.</p>
<table><tr><th>Type</th><th>Pattern</th><th>Examples</th></tr>
<tr><td>A place</td><td>Vicino · Place</td><td>Vicino · Royal Wharf<br>Vicino · Battersea<br>Vicino · Dubai Marina</td></tr>
<tr><td>A service</td><td>Vicino + plain word</td><td>Vicino Drivers<br>Vicino Cleaners<br>Vicino Sitters</td></tr>
<tr><td>Both</td><td>Vicino Service · Place</td><td>Vicino Drivers · Royal Wharf</td></tr></table>
<ul><li>The service word is translated in each country. "Vicino" never is.</li><li>No new logos for places or services. Same logo, with the place written next to it.</li></ul></section>

<section><h2><i>8</i>Taglines</h2>
<ul><li><b>Main: Close to home.</b></li><li>For drivers: Your driver lives here.</li><li>For trust: Driven by your neighbours.</li><li>For price: Local drivers. Fair prices.</li></ul></section>

<section><h2><i>9</i>In use</h2>
<div class="grid" style="align-items:start">
<div><div class="phone"><div class="bar">${read("mark-on-dark.svg").replace("<svg", '<svg style="background:#fff;border-radius:24%"').replace(/stroke="#ffffff"/, 'stroke="#0b1a33"')}<div><b>Vicino</b><small>ROYAL WHARF</small></div></div><div class="body"><h4>Where to?</h4><div class="fld">Pickup</div><div class="fld">Where are you going?</div><div class="btn">Book ahead</div></div></div><div class="cap">The app.</div></div>
<div><div class="poster">${read("logo-white.svg")}<b>Your driver<br><em>lives here.</em></b><span style="color:#ffffffb3;font-size:15px">Licensed private hire, for Royal Wharf residents. Book ahead in the app.</span></div><div class="cap">Lift or lobby poster.</div></div>
<div><div class="sticker"><div>${read("logo.svg")}<span>Pre-booked only</span></div></div><div class="cap">Car window sticker.</div>
<div class="icons" style="margin-top:22px">${[96, 64, 40].map((n) => read("mark.svg").replace("<svg", `<svg width="${n}" height="${n}"`)).join("")}</div><div class="cap">App icon sizes.</div></div>
</div></section>

<section><h2><i>10</i>Going global</h2><p class="lead">The brand is built to travel. These jobs are still to do.</p>
<ul><li><b>Trademark.</b> Register the name and the mark. Start in the UK, then each new market. Use a trademark lawyer.</li><li><b>Italy.</b> "Vicino" is an everyday word there. It will be harder to protect in Italy.</li><li><b>Domains and handles.</b> Buy one web address and the same handle on every platform. If vicino.com is taken, try a short add-on like "get" or "ride".</li><li><b>One brand, local facts.</b> Each city has its own licence line, currency, language and prices. The logo, colours and voice stay the same.</li><li><b>Local rules first.</b> Private hire law is different in every city. Get the licence before the launch.</li><li><b>Translate the service word.</b> Vicino Drivers in London. Vicino Chauffeurs in Paris. Keep "Vicino".</li></ul>
<div class="warn"><b>Not checked yet:</b> trademarks, company registers and web addresses. Do these before printing anything.</div></section>

<section style="border:0"><h2><i>11</i>The files</h2>
<ul><li><b>logo.svg</b> and <b>logo-white.svg</b>: main logo.</li><li><b>mark.svg</b>, <b>mark-on-light.svg</b>, <b>mark-on-dark.svg</b>: the mark.</li><li><b>wordmark.svg</b> and <b>wordmark-white.svg</b>: the word.</li><li><b>tokens.json</b>: colours and font for developers.</li><li>SVG files stay sharp at any size, for screen and print.</li></ul></section>
</div><footer><div class="wrap">Vicino brand pack, version 1. Made by Mensah Labs.</div></footer></body></html>
`;
fs.writeFileSync("brand/vicino/brand-guide.html", guide);
console.log("brand guide written");
