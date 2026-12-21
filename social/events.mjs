// Κάρτες για τα ατομικά αθλήματα (κολύμβηση, στίβος, πάλη…) στα social: στο ίδιο σχέδιο με τις κάρτες των
// αγώνων, σκούρο για το πρόγραμμα και ανοιχτό για τα αποτελέσματα, με την ετικέτα «ΑΤΟΜΙΚΑ» (όπως οι
// «ΥΠΟΔΟΜΕΣ») και λεπτό διπλό πλαίσιο. Στη θέση της μέρας το άθλημα, από κάτω οι ημερομηνίες.
//
//   node social/events.mjs spec.json [out-dir]
//
// Πρόγραμμα: {"file":"…","sport":"Κολύμβηση","date":"18–20.12","events":[
//   {"title":"Πανελλήνιο Χειμερινό Κύπελλο","when":"Παρ 18 – Κυρ 20.12","venue":"Ποσειδώνιο","note":"Open, Κ19/Κ23"}]}
// Αποτελέσματα: {"results":true, "file":"…","sport":"Κολύμβηση","date":"18.12","title":"Πανελλήνιο Χειμερινό Κύπελλο",
//   "rows":[{"place":"🥇","name":"Δημήτρης Μάρκος","what":"1500μ. ελεύθερο","sub":"Β' τελικός"}]}
// Βγάζει <out>/<file>-post.png (1080×1350) ή -story.png (1080×1920).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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
const esc = (t) => String(t || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");

// «🥇» → μετάλλιο, «1η»/«1ος»/«1» → αριθμός θέσης.
const MEDAL = { "🥇": ["1", "g"], "🥈": ["2", "s"], "🥉": ["3", "b"] };
export function placeOf(p) {
  if (MEDAL[p]) return { n: MEDAL[p][0], medal: MEDAL[p][1] };
  const m = /^(\d+)\s*(\D*)/u.exec(String(p || "")) || [];
  return { n: m[1] || "", medal: "", suf: m[2] || "η" };
}

function html(spec, story) {
  const dark = !spec.results;
  const H = story ? 1920 : 1350, top = story ? 250 : 60;
  const fg = dark ? "#fff" : "#0b0b0b", bg = dark ? "#0b0b0b" : "#f3f2ee", mute = dark ? "#999" : "#77756f";
  const line = dark ? "255,255,255" : "0,0,0";
  // Κάρτα με περισσότερες ομάδες (sections: [{head, rows}]): κάθε ομάδα με μικρό τίτλο από πάνω.
  const secs = spec.results ? (spec.sections || [{ head: "", rows: spec.rows }]) : [];
  const n = spec.results ? secs.reduce((a, x) => a + x.rows.length + (x.head ? 0.6 : 0), 0) : spec.events.length * 2.2;
  // Όσο λιγότερες γραμμές, τόσο μεγαλύτερα (περίπου 112px ανά γραμμή στα 780px του post).
  // Πυκνή κάρτα (πάνω από 9 γραμμές): μικρότερος τίτλος αθλήματος, για να μείνει χώρος στις γραμμές.
  const dense = n > 9;
  const room = (story ? 1150 : 760) + (dense ? (story ? 120 : 130) : 0);
  const k = Math.max(0.62, Math.min(story ? 1.3 : 1.15, room / (n * 112)));
  const dayPx = Math.round(Math.min(330, 330 * 7.4 / [...spec.sport].length) * (dense ? 0.62 : 1));
  const rowHtml = (r) => {
    const p = placeOf(r.place);
    return `<div class="r"><div class="pl ${p.medal}"><b>${p.n}</b>${p.medal ? "" : `<sup>${p.suf}</sup>`}</div><div class="tx">
      <div class="nm">${esc(UP(r.name))}</div>
      <div class="info">${[r.what, r.sub].filter(Boolean).map((x) => `<span>${esc(UP(x))}</span>`).join("<s></s>")}</div></div></div>`;
  };
  const rows = spec.results ? secs.flatMap((x) => [x.head ? `<div class="sh"><span>${esc(UP(x.head))}</span></div>` : "", ...x.rows.map(rowHtml)]) : spec.events.map((e) => `<div class="ev"><div class="nm">${esc(UP(e.title))}</div>
      <div class="info">${[e.when && `<b>${esc(UP(e.when))}</b>`, e.venue && esc(UP(e.venue))].filter(Boolean).map((x) => `<span>${x}</span>`).join("<s></s>")}</div>
      ${e.note ? `<div class="nt">${esc(UP(e.note))}</div>` : ""}</div>`);
  return `<!doctype html><html><head><meta charset=utf-8><style>${FONTS}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:${H}px;color:${fg};font-family:F;overflow:hidden;position:relative;background:${bg}}
.st{position:absolute;inset:0;background:repeating-linear-gradient(90deg,${fg} 0 1.5px,transparent 1.5px 60px);opacity:${dark ? .10 : .09};-webkit-mask:radial-gradient(ellipse 70% 60% at 50% ${story ? 25 : 20}%,#000,transparent)}
.glow{position:absolute;inset:0;background:radial-gradient(ellipse 60% 35% at 50% ${story ? 18 : 12}%,${dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.9)"},transparent 70%)}
.frame{position:absolute;z-index:1;inset:24px;border:1.5px solid rgba(${line},.32)}.frame:after{content:'';position:absolute;inset:8px;border:1px solid rgba(${line},.14)}
.head{position:relative;z-index:2;text-align:center;padding-top:${top}px}
.kick{display:flex;align-items:center;justify-content:center;gap:24px;line-height:1;font-weight:700;font-size:24px;letter-spacing:10px;color:${dark ? "#bbb" : "#555"}}
.pill{font-family:S;font-weight:900;font-size:50px;letter-spacing:9px;padding:8px 18px 6px 27px;background:${fg};color:${bg};line-height:1}
.day{font-family:S;font-weight:900;font-size:${dayPx}px;line-height:.78;letter-spacing:-6px;transform:scaleX(.68);margin-top:24px;color:transparent;background:linear-gradient(${fg} 35%,rgba(${line},.12) 78%);-webkit-background-clip:text;background-clip:text;white-space:nowrap}
.date{position:absolute;left:0;right:0;top:${top + 84 + Math.round(dayPx * 0.5)}px;font-family:GV;font-size:${dense ? 110 : 150}px;line-height:1;color:${fg};text-shadow:0 6px 24px ${dark ? "rgba(0,0,0,.9)" : "rgba(243,242,238,.95)"},0 0 40px ${dark ? "rgba(0,0,0,.8)" : "rgba(243,242,238,.95)"}}
.ttl{text-align:center;font-weight:800;font-size:26px;letter-spacing:6px;color:${mute};margin-bottom:${14 * k}px;text-wrap:balance}.ttl b{color:${fg};font-weight:800}
.mid{position:absolute;z-index:2;left:0;right:0;top:${top + 84 + dayPx + 70}px;bottom:${(story ? 210 : 44) + 80}px;display:flex;align-items:center;justify-content:center}
.list{width:880px;display:flex;flex-direction:column;gap:${(story ? 30 : 18) * k}px}
.r{display:flex;align-items:center;gap:${28 * k}px}
.pl{flex:none;width:${92 * k}px;height:${92 * k}px;border-radius:50%;border:${3 * k}px solid ${fg};display:flex;align-items:center;justify-content:center;font-family:S;font-weight:900;font-size:${54 * k}px;line-height:1}
.pl sup{font-family:F;font-weight:800;font-size:${20 * k}px;margin-left:1px;align-self:flex-start;margin-top:${22 * k}px}
.pl.g{background:#c9a227;border-color:#c9a227;color:#0b0b0b}.pl.s{background:#b9bcc0;border-color:#b9bcc0;color:#0b0b0b}.pl.b{background:#b0743f;border-color:#b0743f;color:#0b0b0b}
.tx{flex:1;min-width:0}
.nm{font-family:S;font-weight:900;font-size:${66 * k}px;line-height:.92;text-wrap:balance}
.ev .nm{font-size:${Math.min(96, 84 * k)}px;text-align:center}
.ev{text-align:center}.ev .info{justify-content:center}
.info{font-weight:700;font-size:${Math.max(18, 23 * k)}px;letter-spacing:4px;margin-top:${6 * k}px;display:flex;align-items:center;gap:12px;color:${dark ? "#ddd" : "#333"};flex-wrap:wrap;row-gap:${6 * k}px}
.info>span{white-space:nowrap}.info b{font-weight:800;color:${fg}}
.info s{flex:none;display:inline-block;width:2px;height:${22 * k}px;background:${dark ? "#888" : "#999"};text-decoration:none}
.sh{display:flex;align-items:center;gap:18px;font-family:S;font-weight:900;font-size:${34 * k}px;letter-spacing:6px;margin-top:${8 * k}px}
.sh:first-child{margin-top:0}.sh:before,.sh:after{content:'';flex:1;height:2px;background:rgba(${line},.25)}
.nt{font-weight:700;font-size:${21 * k}px;letter-spacing:4px;color:${mute};margin-top:${10 * k}px}
.foot{position:absolute;z-index:2;bottom:${story ? 210 : 44}px;left:0;right:0;text-align:center;font-weight:800;font-size:50px;letter-spacing:-1px;line-height:1}
.foot em{font-style:normal;color:${dark ? "#8a8a84" : "#77756f"}}
.grain{position:absolute;inset:0;opacity:${dark ? .16 : .22};mix-blend-mode:${dark ? "overlay" : "multiply"};background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>")}
</style></head><body><div class="st"></div><div class="glow"></div><div class="frame"></div>
<div class="head"><div class="kick"><span class="pill">ΑΤΟΜΙΚΑ</span>${spec.results ? "ΑΠΟΤΕΛΕΣΜΑΤΑ" : "ΠΡΟΓΡΑΜΜΑ"}</div>
<div class="day">${UP(spec.sport)}</div><div class="date">${esc(spec.date)}</div></div>
<div class="mid"><div class="list">${spec.results && spec.title ? `<div class="ttl">${esc(UP(spec.title))}${spec.group ? ` · <b>${esc(UP(spec.group))}</b>` : ""}</div>` : ""}${rows.join("")}</div></div>
<div class="foot"><b>PAOK</b><em>alendar</em></div><div class="grain"></div></body></html>`;
}

export async function render(spec, outDir, { browser, kinds = ["post", "story"] } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const own = !browser;
  if (own) browser = await (await chromium()).launch();
  const files = [];
  for (const story of kinds.map((k) => k === "story")) {
    const page = await browser.newPage({ viewport: { width: 1080, height: story ? 1920 : 1350 } });
    await page.setContent(html(spec, story));
    // Αν δεν χωράει (ονόματα σε δύο γραμμές), μικραίνει όλη η λίστα.
    await page.evaluate(() => {
      const m = document.querySelector(".mid"), l = document.querySelector(".list");
      if (l.scrollHeight > m.clientHeight) l.style.zoom = String(m.clientHeight / l.scrollHeight);
    });
    // Κάθετη που έμεινε στην άκρη μιας σειράς (η γραμμή έσπασε): κρυμμένη.
    await page.evaluate(() => document.querySelectorAll(".info s").forEach((s) => {
      const a = s.previousElementSibling, b = s.nextElementSibling;
      if (a && b && b.offsetTop > a.offsetTop + 2) s.style.display = "none";
    }));
    await page.waitForTimeout(200);
    const out = path.join(outDir, `${spec.file}-${story ? "story" : "post"}.png`);
    await page.screenshot({ path: out });
    await page.close();
    files.push(out);
  }
  if (own) await browser.close();
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [specPath, outDir = path.dirname(specPath)] = process.argv.slice(2);
  for (const f of await render(JSON.parse(fs.readFileSync(specPath, "utf8")), outDir)) console.log(f);
}
