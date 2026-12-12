// The Vicino brand strategy page. Plain words, short lines. Built by scripts/make-brand.mjs.
export function strategy({ C, read, fontB64 }) {
  const sw = (n, hex, use, light) => `<div class="sw"><i style="background:${hex};color:${light ? C.noir : C.ivory}">${hex}</i><b>${n}</b><span>${use}</span></div>`;
  const sec = (n, title, body) => `<section><div class="k">${String(n).padStart(2, "0")}</div><h2>${title}</h2>${body}</section>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vicino – brand strategy</title>
<style>
@font-face{font-family:Tenor;src:url(data:font/woff2;base64,${fontB64}) format("woff2")}
*{box-sizing:border-box}body{margin:0;background:${C.paper};color:${C.noir};font-family:Geist,system-ui,-apple-system,"Segoe UI",sans-serif;font-size:17px;line-height:1.6}
.wrap{max-width:960px;margin:auto;padding:0 22px}
.cover{background:${C.noir};color:${C.ivory};padding:90px 0 76px;text-align:center}.cover svg{width:min(300px,70%);height:auto}.cover p{font-family:Tenor;font-size:26px;letter-spacing:.04em;margin:34px 0 6px}.cover small{color:${C.sage};letter-spacing:.24em;font-size:12px;text-transform:uppercase}
section{padding:52px 0;border-bottom:1px solid ${C.line}}.k{color:${C.green};font-size:13px;letter-spacing:.24em}h2{font-family:Tenor;font-weight:400;font-size:34px;letter-spacing:.02em;margin:4px 0 14px;line-height:1.15}h3{font-family:Tenor;font-weight:400;font-size:21px;margin:26px 0 6px}
p{margin:0 0 12px;max-width:62ch}.lead{font-size:19px}ul{margin:8px 0;padding-left:20px}li{margin:6px 0;max-width:62ch}
.big{font-family:Tenor;font-size:clamp(26px,4.6vw,40px);line-height:1.2;max-width:22ch;margin:6px 0 16px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}.three{grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.box{background:${C.white};border:1px solid ${C.line};border-radius:20px;padding:22px}.box h3{margin-top:0}.box.dark{background:${C.noir};color:${C.ivory};border:0}.box.dark h3{color:${C.sage}}
.tile{border-radius:20px;display:grid;place-items:center;padding:34px 22px;min-height:180px;background:${C.ivory};border:1px solid ${C.line}}.tile.d{background:${C.noir};border:0}.tile svg{width:min(260px,100%);height:auto}.tile.s svg{width:92px}.cap{font-size:14px;color:${C.stone};margin-top:8px}
.sw i{display:flex;align-items:flex-end;height:96px;border-radius:16px;padding:10px 12px;font-style:normal;font-size:13px;font-weight:600;border:1px solid ${C.line}}.sw b{display:block;margin-top:8px}.sw span{font-size:14px;color:${C.stone}}
table{width:100%;border-collapse:collapse;background:${C.white};border-radius:16px;overflow:hidden;border:1px solid ${C.line}}th,td{padding:12px 16px;text-align:left;vertical-align:top;border-bottom:1px solid ${C.line}}th{background:${C.noir};color:${C.ivory};font-weight:600;font-size:14px;letter-spacing:.04em}tr:last-child td{border-bottom:0}
.map{position:relative;height:300px;background:${C.white};border:1px solid ${C.line};border-radius:20px;margin-top:10px}.map:before,.map:after{content:"";position:absolute;background:${C.line}}.map:before{left:50%;top:18px;bottom:18px;width:1px}.map:after{top:50%;left:18px;right:18px;height:1px}.map span{position:absolute;font-size:12px;color:${C.stone};letter-spacing:.1em;text-transform:uppercase}.map b{position:absolute;transform:translate(-50%,-50%);padding:6px 12px;border-radius:99px;background:${C.ivory};border:1px solid ${C.line};font-size:14px;font-weight:600;white-space:nowrap}.map b.me{background:${C.noir};color:${C.ivory};border:0;font-family:Tenor;font-weight:400;letter-spacing:.18em}
.poster{background:${C.noir};color:${C.ivory};border-radius:20px;padding:30px;min-height:340px;display:flex;flex-direction:column;justify-content:space-between}.poster svg{width:120px;height:auto}.poster .h{font-family:Tenor;font-size:32px;line-height:1.15}.poster .h em{font-style:normal;color:${C.sage}}.poster small{color:#ffffffa6}
.phone{border:7px solid ${C.noir};border-radius:32px;overflow:hidden;max-width:260px;background:${C.ivory}}.phone .t{background:${C.noir};color:${C.ivory};padding:14px 16px;display:flex;gap:10px;align-items:center}.phone .t svg{width:34px;height:34px}.phone .t b{font-family:Tenor;font-weight:400;letter-spacing:.22em;display:block;line-height:1.1}.phone .t small{color:${C.sage};font-size:9px;letter-spacing:.2em}.phone .b{padding:16px}.phone h4{font-family:Tenor;font-weight:400;font-size:24px;margin:0 0 10px}.f{background:${C.white};border-radius:12px;padding:11px 12px;margin-bottom:8px;font-size:14px;color:${C.stone}}.cta{color:${C.ivory};background:${C.green};border-radius:12px;padding:12px;text-align:center;font-weight:700}
.card2{background:${C.ivory};border:1px solid ${C.line};border-radius:14px;padding:26px;text-align:center;aspect-ratio:1.7}.card2 svg{width:150px;height:auto}.card2 p{margin:14px auto 0;font-size:13px;color:${C.stone};letter-spacing:.12em;text-transform:uppercase}
.note{background:${C.white};border-left:4px solid ${C.green};border-radius:12px;padding:14px 18px;margin-top:18px}
.yes{color:${C.pine};font-weight:700}.no{color:${C.brick};font-weight:700}footer{padding:34px 0 70px;color:${C.stone};font-size:14px}
</style></head><body>
<div class="cover"><div class="wrap">${read("logo-stacked-ivory.svg")}<p>Close to home.</p><small>Brand strategy · version 2</small></div></div>
<div class="wrap">

${sec(1, "Vicino in one line", `<p class="big">The private driver service for the place you live.</p>
<ul><li>Your driver is licensed, and lives in your development.</li><li>You book ahead. You know who is coming. You know the price.</li><li>It starts with drivers. It can grow to other trusted services.</li></ul>`)}

${sec(2, "Who it is for", `<div class="grid three">
<div class="box"><h3>Residents</h3><ul><li>Live in a premium development.</li><li>Take airport runs, work trips, school runs, nights out.</li><li>Want a driver they know, not a stranger.</li></ul></div>
<div class="box"><h3>Drivers</h3><ul><li>Hold a private hire licence. Live in the development.</li><li>Tired of giving a big cut to the big apps.</li><li>Want regular customers near home.</li></ul></div>
<div class="box"><h3>Building teams</h3><ul><li>Concierge and estate managers.</li><li>Want a service they can trust to recommend.</li><li>They are your best sales channel.</li></ul></div></div>`)}

${sec(3, "The problem we fix", `<table><tr><th>With the big apps</th><th>With Vicino</th></tr>
<tr><td>A different stranger every time.</td><td>A named driver who lives nearby.</td></tr>
<tr><td>Prices jump at busy times.</td><td>One fixed price, shown before you book.</td></tr>
<tr><td>Early airport runs get cancelled.</td><td>Booked ahead, with a driver who is already close.</td></tr>
<tr><td>Drivers lose a large share of the fare.</td><td>Drivers keep more, so they stay.</td></tr></table>`)}

${sec(4, "Where Vicino sits", `<p>Smarter than the cheap apps. Fairer than a chauffeur firm.</p>
<div class="map"><span style="left:50%;top:6px;transform:translateX(-50%)">Personal</span><span style="left:50%;bottom:6px;transform:translateX(-50%)">Anonymous</span><span style="left:10px;top:50%;transform:translateY(-140%)">Low price</span><span style="right:10px;top:50%;transform:translateY(-140%)">High price</span>
<b style="left:24%;top:76%">Ride-hail apps</b><b style="left:30%;top:56%">Local minicab office</b><b style="left:82%;top:26%">Chauffeur firms</b><b class="me" style="left:58%;top:22%">VICINO</b></div>
<p class="cap">This map is my view of the market. It is not measured data.</p>`)}

${sec(5, "Three promises", `<div class="grid three">
<div class="box dark"><h3>Close</h3><p>Your driver lives where you live. Short waits. No wasted miles.</p></div>
<div class="box dark"><h3>Known</h3><p>Licensed, named and rated. You see the same faces again.</p></div>
<div class="box dark"><h3>Fair</h3><p>A fixed price before you book. If you have seen lower, show us.</p></div></div>
<h3>The price promise</h3><ul><li>A high-end look and a "cheaper" message can clash. So we do not shout about price.</li><li>We say it quietly: <b>"Seen a lower price? Show us."</b></li><li>Never say "cheap". Never name another company.</li><li>The app already works this way. It is called the price promise, not a discount.</li></ul>`)}

${sec(6, "Personality and voice", `<p class="lead">Vicino speaks like a very good concierge: calm, warm, exact and discreet.</p>
<table><tr><th>Say this</th><th>Not this</th></tr>
<tr><td>Your driver, Kwame, arrives at 6:40.</td><td>A driver has been allocated to your request.</td></tr>
<tr><td>Seen a lower price? Show us.</td><td>Cheapest rides in town!!</td></tr>
<tr><td>We cannot beat that price today. Ours is £42.</td><td>Unfortunately this offer is not available.</td></tr>
<tr><td>Close to home.</td><td>Revolutionising hyper-local mobility.</td></tr></table>
<ul><li>Short sentences. Real names. Real times and prices.</li><li>No slang. No exclamation marks. No jokes about rivals.</li><li>Simple words, so it is easy to translate.</li></ul>`)}

${sec(7, "The logo", `<p>The name is set in Tenor Sans, in capitals, with wide spacing. The mark is a drawn V: one bold stroke and one fine stroke. No ring. No box.</p>
<div class="grid"><div><div class="tile">${read("logo.svg")}</div><div class="cap">Main logo.</div></div><div><div class="tile d">${read("logo-ivory.svg")}</div><div class="cap">On dark.</div></div></div>
<div class="grid" style="margin-top:16px"><div><div class="tile s">${read("mark.svg")}</div><div class="cap">Mark. App icon.</div></div><div><div class="tile d s">${read("mark-on-dark.svg")}</div><div class="cap">Mark, no tile.</div></div><div><div class="tile">${read("logo-stacked.svg")}</div><div class="cap">Stacked. Print and signs.</div></div><div><div class="tile d">${read("wordmark-ivory.svg")}</div><div class="cap">Name only.</div></div></div>
<h3>Rules</h3><ul><li><span class="yes">Do</span> give it space. At least the width of the letter O on every side.</li><li><span class="yes">Do</span> keep the V in black or ivory only.</li><li><span class="yes">Do</span> use the mark alone when it is smaller than 2 cm.</li><li><span class="no">Don't</span> stretch it, tilt it, add shadows or change the spacing.</li><li><span class="no">Don't</span> type the name in another font.</li><li><span class="no">Don't</span> place it on busy photos.</li></ul>`)}

${sec(8, "Colour", `<p>Black, ivory and a little racing green. Lots of empty space. Green is a detail: the main button and small lines.</p>
<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(140px,1fr))">${sw("Noir", C.noir, "Main colour. Text, headers.")}${sw("Ivory", C.ivory, "Main background.", 1)}${sw("Racing green", C.green, "Detail. The main button.")}${sw("Sage", C.sage, "Small details on black.", 1)}${sw("Paper", C.paper, "Light background for long pages.", 1)}${sw("Stone", C.stone, "Small, quiet text.")}${sw("Pine", C.pine, "Success. Driver is free.")}${sw("Brick", C.brick, "Errors only.")}</div>
<ul><li>About 60% ivory, 30% noir, 10% green.</li><li>Never put racing green on black. Use sage there.</li></ul>`)}

${sec(9, "Type", `<div class="box"><p style="font-family:Tenor;font-size:44px;line-height:1.1;margin:0 0 10px">Close to home.</p><p><b>Tenor Sans</b> for the name and for headings. One weight only. Never fake a bold.</p><p style="margin:0"><b>Geist</b> for everything else: body text, buttons, prices. Size 16 to 18.</p></div>
<ul><li>Both fonts are free to use, including for business.</li><li>For Arabic, Chinese, Hindi and other scripts, pair with Noto Sans.</li></ul>`)}

${sec(10, "How names work", `<p>One brand everywhere. Only the place and the service change.</p>
<table><tr><th>Type</th><th>Pattern</th><th>Examples</th></tr>
<tr><td>A place</td><td>Vicino · Place</td><td>Vicino · Royal Wharf<br>Vicino · Battersea<br>Vicino · Dubai Marina</td></tr>
<tr><td>A service</td><td>Vicino + plain word</td><td>Vicino Drivers<br>Vicino Cleaners<br>Vicino Sitters</td></tr></table>
<ul><li>"Vicino" is never translated. The service word is.</li><li>No new logos for places or services.</li><li>Say it: <b>vi-CHEE-no</b>.</li></ul>`)}

${sec(11, "In use", `<div class="grid three" style="align-items:start">
<div><div class="phone"><div class="t">${read("mark-on-dark.svg")}<div><b>VICINO</b><small>ROYAL WHARF</small></div></div><div class="b"><h4>Where to?</h4><div class="f">Pickup</div><div class="f">Where are you going?</div><div class="cta">Book ahead</div></div></div><div class="cap">The app.</div></div>
<div><div class="poster">${read("mark-on-dark.svg")}<div class="h">Your driver<br><em>lives here.</em></div><small>Licensed private hire for Royal Wharf residents. Book ahead in the app.</small></div><div class="cap">Lobby or lift poster.</div></div>
<div><div class="card2">${read("logo-stacked.svg")}<p>Kwame · Your driver</p></div><div class="cap">Driver card, left with the concierge.</div></div></div>`)}

${sec(12, "The plan to grow", `<table><tr><th>Step</th><th>What</th><th>Proof it works</th></tr>
<tr><td><b>1. One building</b></td><td>Royal Wharf. 10 drivers. Book-ahead first.</td><td>People book a second time.</td></tr>
<tr><td><b>2. London</b></td><td>Five more developments. Same playbook.</td><td>Each one fills faster than the last.</td></tr>
<tr><td><b>3. New cities</b></td><td>One city at a time, with the local licence first.</td><td>A local partner runs it with this pack.</td></tr>
<tr><td><b>4. New services</b></td><td>Cleaners, sitters and more, under the same name.</td><td>Residents ask for it.</td></tr></table>
<h3>The money, honestly</h3><ul><li>£10,000 a month needs about 3,300 rides at a £25 fare and a 12% cut.</li><li>With airport runs at about £60, it needs about 1,400 rides.</li><li>One development will not get there. Several will.</li><li>These are my estimates, not forecasts from real sales.</li></ul>
<h3>What to measure</h3><ul><li>How many residents book a second time.</li><li>Rides per driver each week.</li><li>Star ratings and complaints.</li></ul>`)}

${sec(13, "Going global: the checklist", `<ul><li><b>Trademark.</b> Register the name and the mark in the UK first, then each new market. Use a trademark lawyer.</li><li><b>Italy.</b> "Vicino" is an everyday word there, so it is harder to protect.</li><li><b>Web address and handles.</b> One address, the same handle everywhere.</li><li><b>Licence first.</b> Private hire law differs in every city.</li><li><b>Local facts.</b> Currency, language and prices change. The logo, colours and voice do not.</li></ul>
<div class="note"><b>Not checked yet:</b> trademarks, company registers and web addresses. Do these before you print anything.</div>
<div class="note"><b>Honest limit:</b> the app today is built for London rules, pounds and English. The brand is ready to travel before the app is.</div>`)}

<section style="border:0"><div class="k">14</div><h2>The files</h2><ul><li><b>logo.svg</b>, <b>logo-ivory.svg</b>: main logo.</li><li><b>logo-stacked.svg</b>, <b>logo-stacked-ivory.svg</b>: for print and signs.</li><li><b>mark.svg</b>, <b>mark-ivory.svg</b>, <b>mark-on-light.svg</b>, <b>mark-on-dark.svg</b>: the mark.</li><li><b>wordmark.svg</b>, <b>wordmark-ivory.svg</b>: the name alone.</li><li><b>tokens.json</b>: colours and fonts for developers.</li></ul></section>
</div><footer><div class="wrap">Vicino brand strategy, version 2. Made by Mensah Labs.</div></footer></body></html>
`;
}
