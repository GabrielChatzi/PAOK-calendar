// Εικόνες «Αποτελέσματα» για Instagram / Facebook: το ίδιο σχέδιο με το fixtures.mjs, αντεστραμμένο
// (ανοιχτό φόντο, μαύρα γράμματα). Το σκορ δεξιά, γηπεδούχος πρώτα: ο νικητής μαύρος, ο χαμένος
// αχνός γκρι, και μια γραμμή κάτω από τον αριθμό του ΠΑΟΚ.
//
//   node social/results.mjs social/results/2026-11-01.json [out-dir]
//
// Στο JSON κάθε αγώνας έχει "us" και "them" (τα γκολ / πόντους / σετ του ΠΑΟΚ και του αντιπάλου)
// αντί για "time". Το υπόλοιπο σχόλιο του fixtures.mjs ισχύει.
//
//
// Βγάζει <out>/<όνομα>-post.png (1080×1350) και <out>/<όνομα>-story.png (1080×1920).
// Σκούρο φόντο με λεπτές κάθετες ρίγες, μέρα με χοντρή στενή γραμματοσειρά που σβήνει προς τα κάτω,
// ημερομηνία καλλιγραφική μισή πάνω στη μέρα, αντίπαλος με σήμα, τμήμα (ανδρών / γυναικών) | ώρα | κανάλι,
// εντός (γήπεδο) / εκτός (αεροπλάνο) και κάτω μόνο το λογότυπο. Τα αποτελέσματα θα έχουν άλλο σχέδιο
// (ανοιχτό, λευκό με μαύρο), για να ξεχωρίζουν.
//
// Το JSON: {"day":"Σάββατο","date":"07.11","file":"2026-11-07","matches":[
//   {"time":"11:45","section":"Μπάσκετ Γυναικών","opponent":"Αθηναϊκός","logo":"logos/ath.png",
//    "venue":"PAOK Sports Arena","tv":"ΕΟΚ TV","home":true}, ...]}
// Το "logo" είναι διαδρομή σε σχέση με το JSON ή URL (κατεβαίνει αν υπάρχει δίκτυο).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { MONO_CRESTS } from "./crests.mjs";
import { logo } from "./logo.mjs";

// Το Playwright φορτώνεται μόνο όταν χρειάζεται (τα tests του πλάνου τρέχουν και χωρίς αυτό).
export async function chromium() {
  try { return createRequire(import.meta.url)("playwright").chromium; } catch {
    return (await import("/opt/npm-tools/node_modules/playwright/index.mjs")).chromium;
  }
}

const HERE = path.dirname(fileURLToPath(import.meta.url));

const font = (fam, w, file) =>
  `@font-face{font-family:${fam};font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(HERE, "fonts", file)).toString("base64")})}`;
const FONTS = ["greek", "latin"].flatMap((s) => [
  font("F", 700, `fira-sans-extra-condensed-${s}-700-normal.woff2`),
  font("F", 800, `fira-sans-extra-condensed-${s}-800-normal.woff2`),
  font("S", 900, `sofia-sans-extra-condensed-${s}-900-normal.woff2`),
]).join("") + font("GV", 400, "great-vibes-latin-400-normal.woff2");

const UP = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const HOME = '<svg viewBox="0 0 48 48" width="22" height="22"><path d="M4 22c0-4 9-7 20-7s20 3 20 7v12c0 4-9 7-20 7S4 38 4 34z" fill="none" stroke="currentColor" stroke-width="4"/><ellipse cx="24" cy="23" rx="12" ry="3.5" fill="currentColor"/><path d="M8 6v12M40 6v12" stroke="currentColor" stroke-width="3"/><rect x="5" y="4" width="6" height="4" fill="currentColor"/><rect x="37" y="4" width="6" height="4" fill="currentColor"/></svg>';
const AWAY = '<svg viewBox="0 0 48 48" width="22" height="22"><path d="M44 21c0-2-2-3-4-3H30L19 4h-5l6 14H10l-4-5H2l3 11-3 11h4l4-5h10l-6 14h5l11-14h10c2 0 4-1 4-3z" fill="currentColor"/></svg>';

function html(spec, rows, story) {
  // Πολλές μέρες σε μία εικόνα (spec.sections): η καθεμία με τον δικό της τίτλο, η μία κάτω από την άλλη.
  const acad = !!spec.academy;
  const secs = !acad && spec.sections || null;
  const n = acad ? rows.flat().length + spec.sections.length * 0.45 : secs ? rows.flat().length + secs.length * 0.9 : rows.length;
  const sz = secs ? Math.round((story ? 330 : 260) * Math.min(1, 2 / secs.length)) : 0;
  // Λιγότεροι αγώνες → μεγαλύτερα στοιχεία.
  // Ακαδημίες: όσο μεγάλα χωράνε (περίπου 160px ανά αγώνα και 50px ανά μέρα, σε ~780px).
  const k = acad && !story ? Math.min(1.15, 780 / (rows.flat().length * 160 + spec.sections.length * 50)) : story ? Math.min(1.25, 1 + (6 - n) * 0.06) : n > 5 ? (secs ? Math.max(0.7, 1 - (n - 5) * 0.08) : 1 - (n - 5) * 0.2) : Math.min(1.15, 1 + (5 - n) * 0.05);
  const H = story ? 1920 : 1350;
  const top = story ? 250 : 60;
  return `<!doctype html><html><head><meta charset=utf-8><style>${FONTS}
*{margin:0;box-sizing:border-box}
body{display:flow-root;width:1080px;height:${H}px;color:#0b0b0b;font-family:F;overflow:hidden;position:relative;background:#f3f2ee}
.st{position:absolute;inset:0;background:repeating-linear-gradient(90deg,#000 0 1.5px,transparent 1.5px 60px);opacity:.09;-webkit-mask:radial-gradient(ellipse 70% 60% at 50% ${story ? 25 : 20}%,#000,transparent)}
.glow{position:absolute;inset:0;background:radial-gradient(ellipse 60% 35% at 50% ${story ? 18 : 12}%,rgba(255,255,255,.9),transparent 70%)}
.grain{position:absolute;inset:0;opacity:.22;mix-blend-mode:multiply;background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>")}
.head,.orn,.list,.foot{position:relative;z-index:2}
.head{text-align:center;padding-top:${top}px;height:${top + 360}px}
.kick{font-weight:700;font-size:24px;letter-spacing:10px;color:#555}
.day{font-family:S;font-weight:900;font-size:${Math.min(330, Math.round(330 * 7.4 / [...spec.day].length))}px;line-height:.78;letter-spacing:-6px;transform:scaleX(.68);margin-top:20px;color:transparent;background:linear-gradient(#0b0b0b 35%,rgba(0,0,0,.10) 78%);-webkit-background-clip:text;background-clip:text;white-space:nowrap}
.date{position:absolute;left:0;right:0;top:${top + 205}px;font-family:GV;font-size:170px;line-height:1;color:#0b0b0b;text-shadow:0 6px 24px rgba(243,242,238,.95),0 0 40px rgba(243,242,238,.95)}
.orn{display:flex;align-items:center;justify-content:center;gap:16px;margin:0 auto;width:640px;color:#777}
.orn i{flex:1;height:1px;background:linear-gradient(90deg,transparent,#777)}.orn i:last-child{background:linear-gradient(270deg,transparent,#777)}
.mid{position:absolute;z-index:2;left:0;right:0;top:${top + 395}px;bottom:${(story ? 210 : 44) + 70}px;display:flex;align-items:center;justify-content:center}
.list{width:880px;display:flex;flex-direction:column;gap:${(story ? 44 : 20) * k}px}
.m{display:flex;align-items:center;gap:30px}
.lg{width:${96 * k}px;height:${96 * k}px;flex:none;display:flex;align-items:center;justify-content:center}.lg:has(.ini){border-radius:50%;border:3px solid #0b0b0b}
.ini{font-family:S;font-weight:900;font-size:${34 * k}px}
.lg img{width:100%;height:100%;object-fit:contain}
.tx{flex:1;min-width:0}
.opp{text-wrap:balance;font-family:S;font-weight:900;font-size:${76 * k}px;line-height:.9}
.info{font-weight:700;font-size:${23 * k}px;letter-spacing:4px;margin-top:6px;display:flex;align-items:center;gap:12px;color:#333;flex-wrap:wrap;row-gap:${6 * k}px}
.info>span{white-space:nowrap}
.info b{color:#000;font-weight:800}.info s{flex:none;display:inline-block;width:2px;height:${22 * k}px;background:#999;text-decoration:none}
.ha{font-weight:700;font-size:${20 * k}px;letter-spacing:4px;color:#777;margin-top:4px;display:flex;align-items:center;gap:8px}
.sc{margin-left:auto;text-align:center;flex:none}
.tvc{text-align:right;line-height:1}.tvc b{display:block;font-family:S;font-weight:900;font-size:${46 * k}px;letter-spacing:1px;color:#0b0b0b;white-space:nowrap}
.tvc span{display:block;font-weight:800;font-size:${26 * k}px;letter-spacing:4px;color:#777;margin-top:${8 * k}px}
.box{font-family:S;font-weight:900;font-size:${84 * k}px;line-height:1;letter-spacing:1px;white-space:nowrap;color:#0b0b0b;text-align:right}
.box i{font-style:normal;color:#b5b3ad}.box b{font-weight:900;color:#0b0b0b}.box em{font-style:normal;position:relative}.box em:after{content:'';position:absolute;left:8%;right:8%;bottom:${2 * k}px;height:${5 * k}px;background:currentColor}.box u{text-decoration:none;color:#b5b3ad;margin:0 ${6 * k}px}
.res{font-weight:800;font-size:${18 * k}px;letter-spacing:5px;margin-top:6px}
.ktop{position:absolute;z-index:2;left:0;right:0;top:${top}px;text-align:center}
.secs{position:absolute;z-index:2;left:0;right:0;top:${top + 60}px;bottom:${(story ? 210 : 44) + 70}px;display:flex;flex-direction:column;justify-content:space-evenly;align-items:center}
.sec{display:flex;flex-direction:column;align-items:center}
.sec .head{position:relative;padding:0;height:auto;width:1080px}
.sec .day{font-size:${secs ? Math.min(sz, Math.round(sz * 7.4 / Math.max(...secs.map((x) => [...x.day].length)))) : 0}px;margin-top:0}
.sec .date{top:${Math.round(sz * 0.42)}px;font-size:${Math.round(sz * 0.5)}px}
.sec .list{margin-top:${Math.round(sz * 0.42)}px}
${acad ? `.date{top:${top + 84 + Math.round(Math.min(330, 330 * 7.4 / [...spec.day].length) * 0.5)}px}` : ""}
.ak{display:flex;align-items:center;justify-content:center;gap:24px;line-height:1}.pill{font-family:S;font-weight:900;font-size:50px;letter-spacing:9px;padding:8px 18px 6px 27px;background:#0b0b0b;color:#f3f2ee;line-height:1}
.frame{position:absolute;z-index:1;inset:24px;border:1.5px solid rgba(0,0,0,.32);pointer-events:none}.frame:after{content:'';position:absolute;inset:8px;border:1px solid rgba(0,0,0,.14)}.dh{display:flex;align-items:center;gap:18px;font-weight:800;font-size:${26 * k}px;letter-spacing:8px;color:rgba(0,0,0,.62);margin-top:${6 * k}px}.dh:first-child{margin-top:0}.dh i{flex:1;height:1px;background:rgba(0,0,0,.28)}.dh b{font-weight:800;color:rgba(0,0,0,.95)}
.foot{position:absolute;bottom:${story ? 210 : 44}px;left:0;right:0;text-align:center;font-weight:800;font-size:50px;letter-spacing:-1px;line-height:1}
.foot em{font-style:normal;color:#77756f}
</style></head><body><div class="st"></div><div class="glow"></div>
${acad ? `<div class="frame"></div><div class="head"><div class="kick ak"><span class="pill">ΥΠΟΔΟΜΕΣ</span>${String(spec.kick || "").replace(/^(ΑΚΑΔΗΜΙΕΣ|ΥΠΟΔΟΜΕΣ)\s*·\s*/, "")}</div><div class="day">${UP(spec.day)}</div><div class="date">${spec.date}</div></div>
<div class="mid"><div class="list">${spec.sections.map((x, i) => `<div class="dh"><i></i><span><b>${UP(x.day)}</b> ${x.date}</span><i></i></div>` + rows[i].join("")).join("")}</div></div>` :
secs ? `<div class="ktop kick">${spec.kick || "ΑΠΟΤΕΛΕΣΜΑΤΑ"}</div><div class="secs">${secs.map((x, i) => `<div class="sec"><div class="head"><div class="day">${UP(x.day)}</div><div class="date">${x.date}</div></div>` +
  `<div class="list">${rows[i].join("")}</div></div>`).join("")}</div>` :
`<div class="head"><div class="kick">${spec.kick || "ΑΠΟΤΕΛΕΣΜΑΤΑ"}</div><div class="day">${UP(spec.day)}</div><div class="date">${spec.date}</div></div>
<div class="orn"><i></i><span>✦</span><i></i></div>
<div class="mid"><div class="list">${rows.join("")}</div></div>`}
<div class="foot"><b>PAOK</b><em>alendar</em></div><div class="grain"></div></body></html>`;
}

// Αν η γραμμή «άθλημα | διοργάνωση» δεν χωράει δίπλα στο σκορ, σπάει σε δύο σειρές·
// η κάθετη που μένει στην άκρη μιας σειράς κρύβεται.
const LONE_SEPS = () => document.querySelectorAll(".info s").forEach((s) => {
  const a = s.previousElementSibling, b = s.nextElementSibling;
  if (a && b && b.offsetTop > a.offsetTop + 2) s.style.visibility = "hidden";
});

// Βγάζει τις εικόνες ενός JSON (βλ. πάνω). base: ο φάκελος για τα σχετικά "logo".
export async function render(spec, outDir, { browser, base = outDir, kinds = ["post", "story"] } = {}) {
  const missing = [];
  const rowsOf = async (matches) => { const rows = []; for (const m of matches) {
    const src = await logo(m.logo, base).catch((e) => { missing.push(m.opponent); console.error(`  ! ${e.message}`); return ""; });
    const ini = UP(m.opponent).split(/\s+/).map((w) => w[0]).join("").slice(0, 3);
    const r = m.us > m.them ? ["W", "ΝΙΚΗ"] : m.us < m.them ? ["L", "ΗΤΤΑ"] : ["D", "ΙΣΟΠΑΛΙΑ"];
    rows.push(`<div class="m ${r[0]}"><div class="lg">${src ? `<img src="${src}">` : `<span class="ini">${ini}</span>`}</div><div class="tx">
  <div class="opp">${UP(m.opponent)}</div>
  <div class="info">${[m.when && `<b>${UP(m.when)}</b>`, UP(m.section), UP(m.competition)].filter(Boolean).map((x) => `<span>${x}</span>`).join("<s></s>")}</div>
  <div class="ha">${m.home ? HOME : AWAY} ${m.home ? "ΕΝΤΟΣ" : "ΕΚΤΟΣ"}${m.venue ? ` · ${UP(m.venue)}` : ""}</div></div>
  <div class="sc">${spec.tv ? `<div class="tvc"><b>${UP(m.tv || "—")}</b><span>${m.time || ""}</span></div>` : `<div class="box">${(() => { const win = m.us > m.them, lose = m.us < m.them; const us0 = win ? `<b>${m.us}</b>` : `<i>${m.us}</i>`, us = win || lose ? `<em>${us0}</em>` : us0, them = lose ? `<b>${m.them}</b>` : `<i>${m.them}</i>`; return m.home ? `${us}<u>–</u>${them}` : `${them}<u>–</u>${us}`; })()}</div>`}</div></div>`);
  } return rows; };
  const rows = spec.sections ? await Promise.all(spec.sections.map((x) => rowsOf(x.matches))) : await rowsOf(spec.matches);
  fs.mkdirSync(outDir, { recursive: true });
  const own = !browser;
  if (own) browser = await (await chromium()).launch();
  const files = [];
  for (const story of kinds.map((k) => k === "story")) {
    const page = await browser.newPage({ viewport: { width: 1080, height: story ? 1920 : 1350 } });
    await page.setContent(html(spec, rows, story));
    // Πολλές μέρες: αν δεν χωράνε στο ύψος (π.χ. ονόματα σε δύο γραμμές), μικραίνουν όλες μαζί ώστε να μένει
    // κενό ανάμεσα στις μέρες και πάνω από το logo.
    await page.evaluate(() => {
      const s = document.querySelector(".secs");
      if (!s) return;
      const kids = [...s.children];
      const need = kids.reduce((a, e) => a + e.getBoundingClientRect().height, 0);
      const avail = s.clientHeight - 70 * (kids.length + 1);
      if (need > avail) kids.forEach((e) => { e.style.zoom = String(avail / need); });
    });
    await page.evaluate(LONE_SEPS);
    await page.evaluate(MONO_CRESTS, 11);
    await page.waitForTimeout(400);
    const out = path.join(outDir, `${spec.file || "apotelesmata"}-apotelesmata-${story ? "story" : "post"}.png`);
    await page.screenshot({ path: out });
    await page.close();
    files.push(out);
  }
  if (own) await browser.close();
  files.missing = missing;  // αντίπαλοι χωρίς σήμα (η πηγή δεν έδωσε εικόνα)
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [specPath, outDir = path.dirname(specPath)] = process.argv.slice(2);
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  for (const f of await render(spec, outDir, { base: path.dirname(specPath) })) console.log(f);
}
