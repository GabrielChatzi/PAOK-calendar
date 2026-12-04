// «Πού θα τους δεις» (⬜): οδηγός τηλεόρασης για τους αγώνες του Σαββατοκύριακου (1080×1350).
//
//   node social/tvguide.mjs spec.json [out-dir]
//
// spec: {"file","range":"05–06.12","sections":[{"day":"Σάββατο","date":"05.12","matches":[row(), ...]}]}
// (row() του week.mjs: opponent, logo, section, home, venue, tv, time). Βγάζει <file>-post.png.
// Σχέδιο: τίτλος μέσα σε «οθόνη» τηλεόρασης, κάθε μέρα σε μαύρη ταινία, και ανά αγώνα μεγάλη ώρα αριστερά,
// αντίπαλος στη μέση και το κανάλι σε μαύρο κουτί δεξιά, σαν πρόγραμμα τηλεόρασης.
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

function html(spec, logos) {
  let k = 0;
  const days = spec.sections.map((s) => `<div class="day"><span>${UP(s.day)}</span><i></i><em>${s.date}</em></div>` +
    s.matches.map((m) => {
      const src = logos[k++];
      const ini = UP(m.opponent).split(/\s+/).map((w) => w[0]).join("").slice(0, 3);
      return `<div class="m"><div class="t">${esc(m.time || "—")}</div>
        <div class="lg">${src ? `<img src="${src}">` : `<span class="ini">${esc(ini)}</span>`}</div>
        <div class="tx"><div class="opp">${esc(UP(m.opponent))}</div>
        <div class="info">${esc(UP(m.section))} · ${m.home ? "ΕΝΤΟΣ" : "ΕΚΤΟΣ"}</div></div>
        <div class="ch${m.tv ? "" : " no"}">${esc(UP(m.tv || "Θα ανακοινωθεί"))}</div></div>`;
    }).join("")).join("");
  return `<!doctype html><html><head><meta charset=utf-8><style>${FONTS}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1350px;color:#0b0b0b;font-family:F;overflow:hidden;position:relative;background:#f3f2ee}
.st{position:absolute;inset:0;background:repeating-linear-gradient(0deg,#000 0 1px,transparent 1px 7px);opacity:.035}
.grain{position:absolute;inset:0;opacity:.22;mix-blend-mode:multiply;background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/></filter><rect width='300' height='300' filter='url(%23n)'/></svg>")}
.tv{position:absolute;z-index:2;left:50%;top:70px;transform:translateX(-50%);width:640px;height:300px}
.tv .ant{position:absolute;left:50%;top:-46px;width:150px;height:56px;transform:translateX(-50%)}
.tv .ant:before,.tv .ant:after{content:'';position:absolute;bottom:0;width:4px;height:62px;background:#0b0b0b;border-radius:2px}
.tv .ant:before{left:44px;transform:rotate(-32deg);transform-origin:bottom}.tv .ant:after{right:44px;transform:rotate(32deg);transform-origin:bottom}
.tv .scr{position:absolute;inset:0;border:7px solid #0b0b0b;border-radius:46px;background:radial-gradient(ellipse at 50% 40%,#fff,#e9e7e1 75%);
  display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:inset 0 0 0 10px #f3f2ee,inset 0 0 0 12px rgba(0,0,0,.25)}
.tv .scr:after{content:'';position:absolute;inset:22px;border-radius:30px;background:repeating-linear-gradient(0deg,rgba(0,0,0,.05) 0 2px,transparent 2px 5px);pointer-events:none}
.tv .feet{position:absolute;bottom:-22px;left:0;right:0;display:flex;justify-content:space-between;padding:0 120px}
.tv .feet i{width:70px;height:16px;background:#0b0b0b;border-radius:0 0 8px 8px}
.kick{font-weight:800;font-size:22px;letter-spacing:9px;color:#555}
.ttl{font-family:S;font-weight:900;font-size:128px;line-height:.82;letter-spacing:-2px;transform:scaleX(.8);margin-top:10px;text-align:center}
.rng{position:absolute;z-index:3;left:0;right:0;top:372px;text-align:center;font-family:GV;font-size:92px;line-height:1;text-shadow:0 0 18px #f3f2ee,0 0 8px #f3f2ee}
.body{position:absolute;z-index:2;left:70px;right:70px;top:490px;bottom:130px;display:flex;flex-direction:column;justify-content:center}
.fit{display:flex;flex-direction:column;gap:14px}
.day{display:flex;align-items:center;gap:18px;background:#0b0b0b;color:#f3f2ee;padding:10px 22px 8px;margin-top:14px}
.day:first-child{margin-top:0}
.day span{font-family:S;font-weight:900;font-size:40px;letter-spacing:6px;line-height:1}.day i{flex:1;height:1px;background:rgba(255,255,255,.35)}
.day em{font-style:normal;font-family:GV;font-size:48px;line-height:.8}
.m{display:flex;align-items:center;gap:22px;padding:4px 6px;border-bottom:1.5px solid rgba(0,0,0,.14)}
.m:last-child{border-bottom:0}
.t{width:120px;font-family:S;font-weight:900;font-size:58px;line-height:1;letter-spacing:-1px}
.lg{width:62px;height:62px;flex:none;display:flex;align-items:center;justify-content:center}.lg img{width:100%;height:100%;object-fit:contain}
.ini{width:56px;height:56px;border:2px solid #0b0b0b;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px}
.tx{flex:1;min-width:0}.opp{font-family:S;font-weight:900;font-size:40px;line-height:1.02;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.info{font-weight:700;font-size:19px;letter-spacing:4px;color:#666;margin-top:4px;white-space:nowrap}
.ch{flex:none;max-width:290px;background:#0b0b0b;color:#f3f2ee;font-family:S;font-weight:900;font-size:30px;letter-spacing:2px;line-height:1;
  padding:12px 16px 10px;border-radius:10px;text-align:center;position:relative}
.ch:before{content:'';position:absolute;left:-9px;top:50%;width:9px;height:2px;background:#0b0b0b}
.ch.no{background:transparent;color:#888;border:2px dashed #aaa;font-size:20px;letter-spacing:3px}
.foot{position:absolute;z-index:2;bottom:48px;left:0;right:0;text-align:center;font-weight:800;font-size:50px;letter-spacing:-1px;line-height:1}
.foot em{font-style:normal;color:#8a8a84}
</style></head><body><div class="st"></div>
<div class="tv"><div class="ant"></div><div class="scr"><div class="kick">ΤΟ ΣΑΒΒΑΤΟΚΥΡΙΑΚΟ ΤΟΥ ΠΑΟΚ</div><div class="ttl">ΠΟΥ ΘΑ<br>ΤΟΥΣ ΔΕΙΣ</div></div>
<div class="feet"><i></i><i></i></div></div>
<div class="rng">${esc(spec.range || "")}</div>
<div class="body"><div class="fit">${days}</div></div>
<div class="foot"><b>PAOK</b><em>alendar</em></div><div class="grain"></div></body></html>`;
}

export async function render(spec, outDir, { browser, base = outDir } = {}) {
  const missing = [], logos = [];
  for (const s of spec.sections) for (const m of s.matches) {
    logos.push(m.logo ? await logo(m.logo, base).catch((e) => { missing.push(m.opponent); console.error(`  ! ${e.message}`); return ""; }) : "");
  }
  fs.mkdirSync(outDir, { recursive: true });
  const own = !browser;
  if (own) browser = await (await chromium()).launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
  await page.setContent(html(spec, logos));
  await page.evaluate(MONO_CRESTS, 11);
  // Όσα δεν χωράνε μικραίνουν όλα μαζί.
  await page.evaluate(() => {
    const b = document.querySelector(".body"), f = document.querySelector(".fit");
    const need = f.getBoundingClientRect().height, avail = b.clientHeight;
    if (need > avail) f.style.zoom = String(avail / need);
  });
  await page.waitForTimeout(300);
  const out = path.join(outDir, `${spec.file || "pou-tha-tous-deis"}-post.png`);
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
