// Εικόνες «Βαθμολογίες» για Instagram / Facebook, στο σκούρο σχέδιο του προγράμματος (⬛).
//
//   node social/standings.mjs spec.json [out-dir]
//
// Δύο είδη κάρτας (1080×1350):
// - εξώφυλλο ({"cover":true,"date":"30.11","list":[{"label","league","pos","pts"}]}): η θέση του ΠΑΟΚ σε
//   κάθε τμήμα,
// - βαθμολογία ενός τμήματος ({"label":"Ποδόσφαιρο Ανδρών","league":"Super League","columns":[...],
//   "rows":[{"pos","team","logo","paok","cells"}]}), με τη γραμμή του ΠΑΟΚ σε λευκό.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MONO_CRESTS } from "./crests.mjs";
import { logo } from "./logo.mjs";
import { chromium } from "./fixtures.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const font = (fam, w, file) =>
  `@font-face{font-family:${fam};font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(HERE, "fonts", file)).toString("base64")})}`;
const FONTS = ["greek", "latin"].flatMap((s) => [
  font("F", 700, `fira-sans-extra-condensed-${s}-700-normal.woff2`),
  font("F", 800, `fira-sans-extra-condensed-${s}-800-normal.woff2`),
  font("S", 900, `sofia-sans-extra-condensed-${s}-900-normal.woff2`),
]).join("") + font("GV", 400, "great-vibes-latin-400-normal.woff2");

const UP = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");

function html(spec, rows) {
  const big = spec.cover ? "ΒΑΘΜΟΛΟΓΙΕΣ" : UP(spec.label.split(" ").slice(0, -1).join(" ") || spec.label);
  const sub = spec.cover ? "" : `${UP(spec.label.split(" ").at(-1))} · ${UP(String(spec.league).replace(/\s*Γυναικών$/u, ""))}`;
  const n = spec.cover ? spec.list.length : spec.rows.length;
  const rh = Math.min(spec.cover ? 74 : 62, Math.floor((spec.cover ? 800 : 860) / (n + (spec.cover ? 0 : 1))));
  const fs1 = Math.min(300, Math.round(300 * 8 / [...big].length));
  return `<!doctype html><html><head><meta charset=utf-8><style>${FONTS}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1350px;color:#fff;font-family:F;overflow:hidden;position:relative;background:#0b0b0b}
.st{position:absolute;inset:0;background:repeating-linear-gradient(90deg,#fff 0 1.5px,transparent 1.5px 60px);opacity:.10;-webkit-mask:radial-gradient(ellipse 70% 60% at 50% 15%,#000,transparent)}
.glow{position:absolute;inset:0;background:radial-gradient(ellipse 60% 30% at 50% 8%,rgba(255,255,255,.16),transparent 70%)}
.grain{position:absolute;inset:0;opacity:.16;mix-blend-mode:overlay;background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>")}
.head{position:relative;z-index:2;text-align:center;padding-top:56px}
.kick{font-weight:700;font-size:24px;letter-spacing:10px;color:#bbb}
.big{font-family:S;font-weight:900;font-size:${spec.cover ? Math.min(fs1, 220) : Math.min(fs1, 200)}px;line-height:.8;letter-spacing:-4px;transform:scaleX(.68);margin-top:16px;color:transparent;background:linear-gradient(#fff 35%,rgba(255,255,255,.14) 85%);-webkit-background-clip:text;background-clip:text;white-space:nowrap}
.date{position:absolute;left:0;right:0;top:150px;font-family:GV;font-size:130px;line-height:1;text-shadow:0 6px 24px rgba(0,0,0,.9),0 0 40px rgba(0,0,0,.8)}
.sub{font-weight:800;font-size:28px;letter-spacing:7px;color:#ddd;margin-top:14px}
.tb{position:absolute;z-index:2;left:70px;right:70px;top:${spec.cover ? 330 : 300}px;bottom:130px;display:flex;flex-direction:column;justify-content:center}
.r{display:flex;align-items:center;gap:18px;height:${rh}px;padding:0 16px;border-bottom:1px solid rgba(255,255,255,.13)}
.r.h{height:${Math.round(rh * .7)}px;border:0;font-weight:700;font-size:20px;letter-spacing:4px;color:#888}
.r.p{background:#fff;color:#0b0b0b;border:0}.r.p .lg img{filter:invert(1)}.r.p .c{color:#0b0b0b}
.pos{width:46px;text-align:right;font-weight:800;font-size:${Math.round(rh * .5)}px}
.lg{width:${Math.round(rh * .7)}px;height:${Math.round(rh * .7)}px;flex:none;display:flex;align-items:center;justify-content:center}
.lg img{width:100%;height:100%;object-fit:contain}
.tm{flex:1;min-width:0;font-family:S;font-weight:900;font-size:${Math.round(rh * .62)}px;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.c{width:${spec.columns && spec.columns.length > 5 ? 70 : 86}px;text-align:center;font-weight:700;font-size:${Math.round(rh * .46)}px;color:#ddd;flex:none}
.c.w{width:110px}.c.b{font-weight:800;color:inherit;font-size:${Math.round(rh * .54)}px}
.r.h .c{font-size:20px;color:#888}
.cv{display:flex;align-items:center;gap:22px;height:${rh}px;border-bottom:1px solid rgba(255,255,255,.13);padding:0 10px}
.cv .l{flex:1;min-width:0}.cv .s{font-family:S;font-weight:900;font-size:${Math.round(rh * .56)}px;line-height:1}
.cv .g{font-weight:700;font-size:18px;letter-spacing:3px;color:#999;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cv .n{font-family:S;font-weight:900;font-size:${Math.round(rh * .8)}px;line-height:1}.cv .n small{font-size:.42em;margin-left:2px;vertical-align:.9em}
.cv .pt{width:120px;text-align:right;font-weight:700;font-size:22px;letter-spacing:3px;color:#aaa}
.cv.top .n{background:#fff;color:#0b0b0b;padding:2px 14px 0}
.foot{position:absolute;z-index:2;bottom:44px;left:0;right:0;text-align:center;font-weight:800;font-size:50px;letter-spacing:-1px;line-height:1}
.foot em{font-style:normal;color:#8a8a84}
</style></head><body><div class="st"></div><div class="glow"></div>
<div class="head"><div class="kick">${spec.cover ? "ΠΟΥ ΒΡΙΣΚΕΤΑΙ Ο ΠΑΟΚ" : "ΒΑΘΜΟΛΟΓΙΑ"}</div><div class="big">${big}</div>
${spec.cover ? `<div class="date">${esc(spec.date)}</div>` : `<div class="sub">${esc(sub)}</div>`}</div>
<div class="tb">${spec.cover
    ? spec.list.map((x) => `<div class="cv${x.pos === 1 ? " top" : ""}"><div class="l"><div class="s">${esc(UP(x.label))}</div><div class="g">${esc(UP(x.league))}</div></div>` +
      `<div class="n">${x.pos}<small>η</small></div><div class="pt">${esc(x.pts)} ΒΑΘ.</div></div>`).join("")
    : `<div class="r h"><div class="pos"></div><div class="lg"></div><div class="tm"></div>${spec.columns.map((c, i) => `<div class="c${/Γκολ|Σετ/.test(c) ? " w" : ""}${i === spec.columns.length - 1 ? " b" : ""}">${esc(UP(c))}</div>`).join("")}</div>` +
      spec.rows.map((r, k) => `<div class="r${r.paok ? " p" : ""}"><div class="pos">${r.pos}</div><div class="lg">${rows[k] ? `<img src="${rows[k]}">` : ""}</div>` +
        `<div class="tm">${esc(UP(r.team))}</div>${r.cells.map((c, i) => `<div class="c${/Γκολ|Σετ/.test(spec.columns[i]) ? " w" : ""}${i === r.cells.length - 1 ? " b" : ""}">${esc(c)}</div>`).join("")}</div>`).join("")}</div>
<div class="foot"><b>PAOK</b><em>alendar</em></div><div class="grain"></div></body></html>`;
}

// Βγάζει <out>/<spec.file>-post.png. Επιστρέφει τα αρχεία, με .missing τις ομάδες χωρίς σήμα.
export async function render(spec, outDir, { browser, base = outDir } = {}) {
  const missing = [];
  const logos = [];
  for (const r of spec.rows || []) {
    logos.push(r.logo ? await logo(r.logo, base).catch((e) => { missing.push(r.team); console.error(`  ! ${e.message}`); return ""; }) : "");
  }
  fs.mkdirSync(outDir, { recursive: true });
  const own = !browser;
  if (own) browser = await (await chromium()).launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  await page.setContent(html(spec, logos));
  await page.evaluate(MONO_CRESTS, 255);
  await page.waitForTimeout(400);
  const out = path.join(outDir, `${spec.file || "vathmologia"}-post.png`);
  await page.screenshot({ path: out });
  await page.close();
  if (own) await browser.close();
  const files = [out];
  files.missing = missing;
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [specPath, outDir = path.dirname(specPath)] = process.argv.slice(2);
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  for (const f of await render(spec, outDir, { base: path.dirname(specPath) })) console.log(f);
}
