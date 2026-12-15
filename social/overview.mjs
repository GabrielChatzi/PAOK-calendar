// Πανόραμα: η πρώτη κάρτα του carousel όταν το πρόγραμμα ή τα αποτελέσματα έχουν 3+ κάρτες. Όλες οι μέρες
// του μπλοκ σε μία εικόνα, μία γραμμή η καθεμία (πόσοι αγώνες ή ο απολογισμός, και τα αθλήματα), χωρίς να
// ξεχωρίζει κάποιος αγώνας. Οι αναλυτικές κάρτες ακολουθούν. Σκούρο για το πρόγραμμα, ανοιχτό για τα
// αποτελέσματα, όπως οι υπόλοιπες κάρτες.
//
// spec: { file, dark, kick, title, date, rows: [{ day, date, main, split, extra, sports, dots }], total, swipe }
//   sports: κλειδιά αθλημάτων (εικονίδια, social/icons.mjs) · dots: «WWL» (νίκη/ήττα/ισοπαλία, μόνο στα αποτελέσματα)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "./fixtures.mjs";
import { icon } from "./icons.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const font = (fam, w, file) =>
  `@font-face{font-family:${fam};font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(HERE, "fonts", file)).toString("base64")})}`;
const FONTS = ["greek", "latin"].flatMap((s) => [
  font("F", 700, `fira-sans-extra-condensed-${s}-700-normal.woff2`),
  font("F", 800, `fira-sans-extra-condensed-${s}-800-normal.woff2`),
  font("S", 900, `sofia-sans-extra-condensed-${s}-900-normal.woff2`),
]).join("") + font("GV", 400, "great-vibes-latin-400-normal.woff2");
const UP = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function html(spec, story = false) {
  const dark = spec.dark !== false;
  const fg = dark ? "#fff" : "#0b0b0b", bg = dark ? "#0b0b0b" : "#f3f2ee";
  const soft = dark ? "#bbb" : "#555", line = dark ? "rgba(255,255,255,.22)" : "rgba(0,0,0,.18)";
  const H = story ? 1920 : 1350, top = story ? 250 : 60;
  const n = spec.rows.length;
  // Λιγότερες μέρες → μεγαλύτερες γραμμές.
  const k = Math.min(1.1, Math.max(0.68, (story ? 6 : 4.2) / Math.max(n, 1)));
  const title = UP(spec.title);
  return `<!doctype html><html><head><meta charset=utf-8><style>${FONTS}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:${H}px;color:${fg};font-family:F;overflow:hidden;position:relative;background:${bg}}
.st{position:absolute;inset:0;background:repeating-linear-gradient(90deg,${dark ? "#fff" : "#000"} 0 1.5px,transparent 1.5px 60px);opacity:${dark ? 0.1 : 0.07};-webkit-mask:radial-gradient(ellipse 70% 60% at 50% ${story ? 25 : 20}%,#000,transparent)}
.glow{position:absolute;inset:0;background:radial-gradient(ellipse 60% 35% at 50% ${story ? 18 : 12}%,${dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.9)"},transparent 70%)}
.grain{position:absolute;inset:0;opacity:${dark ? 0.16 : 0.22};mix-blend-mode:${dark ? "overlay" : "multiply"};background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>")}
.head{position:relative;z-index:2;text-align:center;padding-top:${top}px;height:${top + 360}px}
.kick{font-weight:700;font-size:24px;letter-spacing:10px;color:${soft}}
.day{font-family:S;font-weight:900;font-size:${Math.min(330, Math.round(330 * 7.4 / [...title].length))}px;line-height:.78;letter-spacing:-6px;transform:scaleX(.68);margin-top:20px;color:transparent;background:linear-gradient(${fg} 35%,${dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.10)"} 78%);-webkit-background-clip:text;background-clip:text;white-space:nowrap}
.date{position:absolute;left:0;right:0;top:${top + 205}px;font-family:GV;font-size:170px;line-height:1;color:${fg};text-shadow:0 6px 24px ${dark ? "rgba(0,0,0,.9)" : "rgba(243,242,238,.95)"},0 0 40px ${dark ? "rgba(0,0,0,.8)" : "rgba(243,242,238,.95)"}}
.mid{position:absolute;z-index:2;left:0;right:0;top:${top + 400}px;bottom:${(story ? 210 : 44) + 130}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${28 * k}px}
.rows{width:940px;display:flex;flex-direction:column}
.r{display:flex;align-items:center;gap:28px;padding:${18 * k}px 0;border-top:1px solid ${line}}
.r:last-child{border-bottom:1px solid ${line}}
.d{width:${255 * k}px;flex:none}
.d b{display:block;font-family:S;font-weight:900;font-size:${64 * k}px;line-height:.85;white-space:nowrap}
.d span{display:block;font-weight:800;font-size:${26 * k}px;letter-spacing:6px;color:${soft};margin-top:${6 * k}px}
.ic{display:flex;gap:${8 * k}px;flex:none;width:${3 * 44 * k}px;flex-wrap:wrap;align-content:center}
.ic i{display:block;width:${36 * k}px;height:${36 * k}px}.ic svg{width:100%;height:100%;display:block}
.v{flex:1;min-width:0;text-align:right}
.v b{display:block;font-family:S;font-weight:900;font-size:${54 * k}px;line-height:.9;white-space:nowrap}
.v span{display:block;font-weight:700;font-size:${21 * k}px;letter-spacing:3px;color:${soft};margin-top:${7 * k}px;line-height:1.25;white-space:nowrap}
.dots{display:flex;justify-content:flex-end;gap:${7 * k}px;margin-top:${10 * k}px;flex-wrap:wrap}
.dots u{display:block;width:${15 * k}px;height:${15 * k}px;border-radius:50%;border:${2.5 * k}px solid ${fg};text-decoration:none}.dots u.w{background:${fg}}.dots u.d{background:linear-gradient(90deg,${fg} 50%,transparent 50%)}
.sw{position:absolute;z-index:2;left:0;right:0;bottom:${(story ? 210 : 44) + 78}px;font-weight:800;font-size:22px;letter-spacing:7px;color:${fg};text-align:center;display:flex;align-items:center;justify-content:center;gap:14px}
.sw em{font-style:normal;font-family:S;font-size:40px;letter-spacing:0;line-height:.6}
.tot{font-weight:800;font-size:28px;letter-spacing:8px;color:${soft};text-align:center}
.tot b{color:${fg}}
.foot{position:absolute;z-index:2;bottom:${story ? 210 : 44}px;left:0;right:0;text-align:center;font-weight:800;font-size:50px;letter-spacing:-1px;line-height:1}
.foot em{font-style:normal;color:${dark ? "#8a8a84" : "#77756f"}}
</style></head><body><div class="st"></div><div class="glow"></div>
<div class="head"><div class="kick">${esc(UP(spec.kick))}</div><div class="day">${esc(title)}</div><div class="date">${esc(spec.date)}</div></div>
<div class="mid"><div class="rows">${spec.rows.map((r) => `<div class="r"><div class="d"><b>${esc(UP(r.day))}</b><span>${esc(r.date)}</span></div>` +
  `<div class="ic">${(r.sports || []).map((x) => `<i>${icon(x)}</i>`).join("")}</div>` +
  `<div class="v"><b>${esc(UP(r.main))}</b>${r.dots ? `<div class="dots">${[...r.dots].map((c) => `<u class="${c === "W" ? "w" : c === "D" ? "d" : ""}"></u>`).join("")}</div>` : ""}` +
  `${[r.split, r.extra].filter(Boolean).map((t) => `<span>${esc(UP(t))}</span>`).join("")}</div></div>`).join("")}</div>
${spec.total ? `<div class="tot">${esc(UP(spec.total)).replace(/^([^·]+)/, "<b>$1</b>")}</div>` : ""}</div>
${spec.swipe ? `<div class="sw">${esc(UP(spec.swipe))} <em>→</em></div>` : ""}
<div class="foot"><b>PAOK</b><em>alendar</em></div><div class="grain"></div></body></html>`;
}

export async function render(spec, outDir, { browser, kinds = ["post"] } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const own = !browser;
  if (own) browser = await (await chromium()).launch();
  const files = [];
  for (const story of kinds.map((x) => x === "story")) {
    const page = await browser.newPage({ viewport: { width: 1080, height: story ? 1920 : 1350 } });
    await page.setContent(html(spec, story));
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(outDir, `${spec.file}-${story ? "story" : "post"}.png`);
    await page.screenshot({ path: out });
    await page.close();
    files.push(out);
  }
  if (own) await browser.close();
  files.missing = [];
  return files;
}
