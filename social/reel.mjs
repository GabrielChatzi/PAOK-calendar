// Reel (1080×1920, 30 fps, χωρίς ήχο: η μουσική μπαίνει στο Instagram), δύο θέματα:
//   --topic notify (προεπιλογή): «Πώς βάζεις ειδοποίηση για έναν αγώνα»
//   --topic history: «Τρόπαια και ιστορία» (Ιστορία → τρόπαια → αρχείο σεζόν → μια σεζόν, --season 1984-85)
//   --topic tx: «Μεταβιβάσεις διαρκείας» (δίνω θέση → ΑΦΜ → Gov.gr Wallet → μπαίνω σε λίστα). Τα δεδομένα των
//               μεταβιβάσεων είναι στημένα (ψευδώνυμα-παραδείγματα, ο ΑΦΜ δοκιμής 123456783), όχι πραγματικοί χρήστες.
//
//   node social/reel.mjs [--topic notify|history] [--out out/reel] [--nt <αγώνας>] [--docs <φάκελος>]
//
// Χρειάζεται τα δεδομένα στο docs/ (matches.json κ.λπ.) και ffmpeg. Τραβά την ίδια την εφαρμογή σε
// κινητό (Playwright), και στήνει τις σκηνές σε μια σελίδα 1080×1920 που ζωγραφίζεται καρέ καρέ:
//   1. η ειδοποίηση «ΓΚΟΛ ΤΟΥ ΠΑΟΚ!» στην κλειδωμένη οθόνη (το αγκίστρι)
//   2. αρχική → μενού → Ποδόσφαιρο → ο αγώνας
//   3. η σελίδα του αγώνα κυλά ως τις ειδοποιήσεις
//   4. ζουμ στους διακόπτες: «Πριν τον αγώνα» και «Live» ανοίγουν
//   5. κλείσιμο: paokalendar.gr
// Βγάζει reel.mp4 και cover.jpg (εξώφυλλο).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "./fixtures.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const W = 1080, H = 1920, FPS = 30, DSF = 3;
// --όνομα τιμή (η τιμή μπορεί να έχει κενά: --date "Κυρ 8 Νοε").
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--")) args[a.slice(2)] = process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[++i] : true;
}
const DOCS = path.resolve(args.docs || path.join(HERE, "..", "docs"));
const TOPIC = args.topic || "notify";
const SEASON = args.season || "1984-85", SEASON_KEY = args["season-key"] || "football";
const OUT = path.resolve(args.out || "out/reel");
// --light: ανοιχτή εκδοχή (λευκό φόντο, μαύρα γράμματα, εξώφυλλο το κλείσιμο), για όταν στη σκακιέρα του
// Instagram η σειρά είναι ⬜. Το κινητό μένει ίδιο.
const LIGHT = Boolean(args.light);
// Προαιρετικά: στιγμιότυπα της κλειδωμένης και της αρχικής οθόνης ενός iPhone (1320×2868), με το
// εικονίδιο του PAOKalendar. --icon x,y: το κέντρο του εικονιδίου σε px της αρχικής οθόνης.
// Οθόνες του κινητού του διαχειριστή (πραγματικά screenshots iPhone, 1320×2868) στο social/assets/:
// lock.png (κλειδωμένη) και homescreen.png (αρχική, με το εικονίδιο του PAOKalendar στο ICON_AT). Μπαίνουν
// αυτόματα· --lock / --home για άλλες, --no-assets για καθόλου. Η ώρα και η μέρα είναι ήδη στα screenshots,
// οπότε δεν ζωγραφίζουμε δικές μας από πάνω (ASSET_CLOCK).
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), "assets");
const asset = (flag, file) => (args[flag] ? fs.readFileSync(args[flag]) : !args["no-assets"] && fs.existsSync(path.join(ASSETS, file)) ? fs.readFileSync(path.join(ASSETS, file)) : null);
const LOCK = asset("lock", "lock.png"), HOMESCREEN = asset("home", "homescreen.png");
const ASSET_CLOCK = Boolean((LOCK || HOMESCREEN) && !args.lock && !args.home);
const ICON_AT = (args.icon || "1125,1637").split(",").map(Number);
// Η ειδοποίηση και η ώρα στο κινητό (π.χ. από πραγματικό γκολ): --goal "Ολυμπιακός 1–1 ΠΑΟΚ"
// --goal-body "71' Ζίβκοβιτς" --clock 22:31 --date "Κυρ 8 Νοε". Χωρίς αυτά: ένα 1–0 στον αγώνα του Reel.
const GOAL = args.goal, GOAL_BODY = args["goal-body"] || "", CLOCK = args.clock, DATE = args.date;
// Ή πολλές ειδοποιήσεις μαζί (--notifs file.json): [{ at, word, date, clock, ago, title, body }], με τη
// σειρά που πέφτουν. Κάθε «word» μπαίνει στη λεζάντα τη στιγμή της ειδοποίησής του.
const NOTIFS = args.notifs ? JSON.parse(fs.readFileSync(args.notifs, "utf8")) : null;
fs.mkdirSync(OUT, { recursive: true });

const font = (fam, file, w) =>
  `@font-face{font-family:${fam};font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(HERE, "fonts", file)).toString("base64")})}`;
const FONTS = [
  font("S", "sofia-sans-extra-condensed-greek-900-normal.woff2", 900), font("S", "sofia-sans-extra-condensed-latin-900-normal.woff2", 900),
  font("F", "fira-sans-extra-condensed-greek-700-normal.woff2", 700), font("F", "fira-sans-extra-condensed-latin-700-normal.woff2", 700),
  font("F", "fira-sans-extra-condensed-greek-800-normal.woff2", 800), font("F", "fira-sans-extra-condensed-latin-800-normal.woff2", 800),
].join("");
const uri = (buf, type = "image/jpeg") => `data:${type};base64,${buf.toString("base64")}`;
// Προαιρετικά εμοτζί (--emoji <icons.json του @iconify-json/noto>): ως SVG μέσα στο κείμενο, γιατί ο
// headless browser δεν ζωγραφίζει έγχρωμες γραμματοσειρές εμοτζί.
const EMOJI_NAMES = { "⚽": "soccer-ball", "🏀": "basketball", "🏐": "volleyball", "🤾": "person-playing-handball",
  "🤽": "person-playing-water-polo", "🥅": "goal-net" };
function emojiSvgs(file) {
  if (!file) return {};
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  return Object.fromEntries(Object.entries(EMOJI_NAMES).filter(([, n]) => j.icons[n]).map(([c, n]) =>
    [c, `<svg viewBox="0 0 ${j.width} ${j.height}" style="width:1.05em;height:1.05em;vertical-align:-0.17em;margin-right:.2em">${j.icons[n].body}</svg>`]));
}

// ---------------------------------------------------------------- 1. λήψεις από την εφαρμογή

const server = http.createServer((req, res) => {
  const f = path.join(DOCS, decodeURIComponent(req.url.split("?")[0]).replace(/\/$/, "/index.html"));
  if (!f.startsWith(DOCS) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const ext = path.extname(f);
  res.writeHead(200, { "Content-Type": { ".html": "text/html", ".json": "application/json", ".png": "image/png", ".js": "text/javascript", ".svg": "image/svg+xml" }[ext] || "application/octet-stream" });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const data = JSON.parse(fs.readFileSync(path.join(DOCS, "matches.json"), "utf8"));
const now = new Date().toISOString();
const pick = () => data.matches.find((m) => m.nt === args.nt) ||
  data.matches.filter((m) => m.start > now && m.live && m.section === "football").sort((a, b) => a.start.localeCompare(b.start))[0] ||
  data.matches.filter((m) => m.start > now && m.live).sort((a, b) => a.start.localeCompare(b.start))[0];

const browser = await (await chromium()).launch();

// Οι λήψεις μπορούν να γίνουν χωριστά (--capture dir, π.χ. στο GitHub, όπου φορτώνουν τα σήματα)
// και το μοντάζ αλλού (--from dir).
const SHOTS = TOPIC === "history" ? ["home", "history", "archive", "season", "nav"]
  : TOPIC === "tx" ? ["txMain", "txMatchTop", "txHome", "txGive", "txAfm", "txAfmShown", "txDone", "txMatch", "txMatchAny", "txJoined"]
  : ["home", "menu", "sectionTop", "matchOff", "matchPre", "matchLive"];
let shots;
if (args.from) {
  shots = JSON.parse(fs.readFileSync(path.join(args.from, "meta.json"), "utf8"));
  for (const k of SHOTS) shots[k] = fs.readFileSync(path.join(args.from, `${k}.jpg`));
} else {
  shots = TOPIC === "history" ? await captureHistory() : TOPIC === "tx" ? await captureTx() : await capture();
  if (args.capture) {
    fs.mkdirSync(args.capture, { recursive: true });
    const meta = { ...shots };
    for (const k of SHOTS) { fs.writeFileSync(path.join(args.capture, `${k}.jpg`), shots[k]); delete meta[k]; }
    fs.writeFileSync(path.join(args.capture, "meta.json"), JSON.stringify(meta, null, 1));
    console.log("Λήψεις →", args.capture);
    await browser.close(); server.close(); process.exit(0);
  }
}
const { home, menu, sectionTop, matchOff, matchPre, matchLive, menuBtn, sectionLink, sectionScroll, matchLink, notifyTop, notifyBtn = null, sw = {} } = shots;
const match = shots.match || { start: new Date().toISOString(), home: "", away: "" };
const opponent = match.paokHome ? match.away : match.home;
if (shots.match) console.log("Αγώνας:", match.home, "–", match.away, match.start);

// Λήψεις για το «Τρόπαια και ιστορία»: η αρχική (με την κάτω μπάρα), η Ιστορία (τρόπαια), το αρχείο
// σεζόν και μια σεζόν. Οι σελίδες που κυλούν τραβιούνται ολόκληρες χωρίς την κάτω μπάρα, που μπαίνει από
// πάνω χωριστά (nav), όπως μένει στη θέση της στο κινητό.
async function captureHistory() {
  const page = await browser.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true,
    timezoneId: "Europe/Athens", locale: "el-GR" });
  await page.addInitScript(() => {
    try { localStorage.setItem("paok-follow", JSON.stringify({ keys: ["football", "basketball", "volley", "handball", "waterpolo"], ev: [] })); } catch (e) {}
  });
  await page.route(/\/api\/|_vercel/, (r) => r.abort());
  const shot = async (opts = {}) => page.screenshot({ type: "jpeg", quality: 92, ...opts });
  const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const settle = () => page.waitForTimeout(1500);
  const noBar = () => page.addStyleTag({ content: "#tabbar{display:none!important}" });
  const at = (sel) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2 }; }, sel);

  await page.goto(base + "#/"); await settle();
  const home = await shot();
  const histTab = await box('#tabbar a[href="#/history"]');
  await page.goto(base + "#/history"); await settle();
  const nav = await page.locator("#tabbar").screenshot({ type: "png" });
  const navH = (await page.locator("#tabbar").boundingBox()).height;
  const titles = await page.evaluate(() => document.body.innerText);
  await noBar();
  const archTab = await at('a[href="#/history/archive"]');
  const history = await shot({ fullPage: true });
  const historyH = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.goto(base + "#/history/archive"); await settle(); await noBar();
  const chip = await at(`a.chip[href="#/${SEASON_KEY}/archive"]`);
  const archive = await shot({ fullPage: true });
  await page.goto(base + `#/${SEASON_KEY}/archive/${SEASON}`); await settle(); await noBar();
  const pick = await at("select[data-arch]");
  const tableY = await page.evaluate(() => {
    const h = [...document.querySelectorAll("h2,h3,h4")].find((e) => /^Βαθμολογία/.test(e.textContent.trim()));
    return h ? h.getBoundingClientRect().top + scrollY : 900;
  });
  const season = await shot({ fullPage: true });
  await page.close();
  return { home, history, archive, season, nav, histTab, archTab, chip, pick, tableY, historyH, navH, titles };
}

// Λήψεις για τις «Μεταβιβάσεις»: η σελίδα /metavivaseis/ με στημένες απαντήσεις του /api/tx, ώστε να
// φαίνεται όλη η διαδρομή χωρίς πραγματικούς χρήστες.
async function captureTx() {
  const now = Date.now();
  const m = data.matches.find((x) => x.nt === args.nt) || data.matches.filter((x) => x.paokHome && x.section === "football" &&
    new Date(x.start).getTime() - now > 7 * 3600e3).sort((a, b) => a.start.localeCompare(b.start))[0];
  const deadline = new Date(new Date(m.start).getTime() - 6 * 3600e3).toISOString();
  const user = { nick: "nikos_4", prefs: {}, devices: 2, hasPin: true };
  const seat = { gate: "4", block: "", row: "12", seat: "8", note: "" };
  const offer = (o) => ({ id: "o1", matchId: m.nt, ...seat, deadline, recipient: "toumba79", transferable: true, canNotAccepted: false, late: false, rescued: false, ...o });
  const st = { mine: { user, offers: [], claims: [] }, match: null };
  const page = await browser.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true,
    timezoneId: "Europe/Athens", locale: "el-GR" });
  await page.addInitScript(() => { try { localStorage.setItem("paok-tx-token", "T".repeat(32)); localStorage.setItem("paok-tx-nick", "nikos_4"); } catch (e) {} });
  await page.route(/\/api\//, (r) => {
    const u = new URL(r.request().url()), a = u.searchParams.get("a");
    if (u.pathname !== "/api/tx") return r.abort();
    if (a === "summary") return r.fulfill({ json: { matches: { [m.nt]: { offers: 7, seekers: 23 } }, cutoffHours: 6 } });
    if (a === "mine") return r.fulfill({ json: st.mine });
    if (a === "match") return r.fulfill({ json: st.match });
    return r.fulfill({ json: {} });
  });
  await page.route(/_vercel/, (r) => r.abort());
  const shot = async (opts = {}) => page.screenshot({ type: "jpeg", quality: 92, ...opts });
  const settle = () => page.waitForTimeout(1300);
  // Το κάτω μέρος της οθόνης κρύβεται από το κάδρο του Reel: το «Δεν πάω — δίνω τη θέση μου» ανεβαίνει λίγο.
  const quiet = () => page.addStyleTag({ content: ".nudge{display:none!important}.cta{bottom:84px!important}" });
  const at = (loc) => loc.first().evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2 }; });
  const go = async (hash) => { await page.goto(base + "metavivaseis/#/"); await page.goto(base + "metavivaseis/" + hash); await settle(); await quiet(); };

  // Η αρχική του PAOKalendar (ακολουθεί ποδόσφαιρο): «Επόμενος αγώνας» με το κουμπί των μεταβιβάσεων.
  await page.addInitScript(() => { try { localStorage.setItem("paok-follow", JSON.stringify({ keys: ["football"], ev: [] })); } catch (e) {} });
  await page.goto(base + "#/"); await page.waitForTimeout(1800);
  const txBtn = await at(page.locator('a[href^="/metavivaseis/#/m/"]'));
  const txMain = await shot();
  st.match = { deadline, transferable: true, seekers: 23, giving: false, prefGate: null, claim: null,
    offers: [{ id: "x1", gate: "1", block: "", row: "", seat: "", note: "", created: new Date().toISOString(), owner: "aris_paok", given: 3, isMine: false }] };
  await go("#/m/" + m.nt);
  const txMatchTop = await shot();
  const matchCta = await at(page.locator("#cta-link"));
  await go("#/football");
  const txHome = await shot();
  const cta = await at(page.locator("#cta-link"));
  await go("#/give/" + m.nt);
  await page.fill("#g-gate", "4"); await page.fill("#g-row", "12"); await page.fill("#g-seat", "8"); await page.check("#g-free");
  await page.waitForTimeout(200);
  const submit = await at(page.locator("#g-submit"));
  const txGive = await shot({ fullPage: true });

  st.mine = { user, claims: [], offers: [offer({ status: "assigned", step: "transfer", due: new Date(now + 2 * 3600e3).toISOString(), afm: "123456783" })] };
  await go("#/mine");
  const reveal = await at(page.locator('[data-act="reveal"]'));
  const transferBtn = await at(page.getByRole("button", { name: "Έκανα τη μεταβίβαση" }));
  const txAfm = await shot({ fullPage: true });
  await page.click('[data-act="reveal"]'); await page.waitForTimeout(200);
  const txAfmShown = await shot({ fullPage: true });
  st.mine = { user, claims: [], offers: [offer({ status: "received", step: null, due: null })] };
  await go("#/mine");
  const doneTop = await at(page.locator("text=Παραδόθηκε"));
  const txDone = await shot({ fullPage: true });

  st.mine = { user, offers: [], claims: [] };
  st.match = { deadline, transferable: true, seekers: 23, giving: false, prefGate: null, claim: null,
    offers: [{ id: "x1", gate: "1", block: "", row: "", seat: "", note: "", created: new Date().toISOString(), owner: "aris_paok", given: 3, isMine: false }] };
  await go("#/m/" + m.nt);
  const anyRadio = await at(page.locator('form[data-join] input[value="any"]'));
  const join = await at(page.locator("form[data-join] button[type=submit]"));
  const txMatch = await shot({ fullPage: true });
  await page.check('form[data-join] input[value="any"]'); await page.waitForTimeout(150);
  const txMatchAny = await shot({ fullPage: true });
  st.match = { ...st.match, claim: { status: "waiting", gate: "", rescued: false } };
  st.mine = { user, offers: [], claims: [{ id: "c1", matchId: m.nt, status: "waiting", gate: "", rescued: false, offer: null, lateOffer: null, alts: [] }] };
  await go("#/m/" + m.nt);
  const txJoined = await shot({ fullPage: true });
  await page.close();
  return { txMain, txMatchTop, txBtn, matchCta, txHome, txGive, txAfm, txAfmShown, txDone, txMatch, txMatchAny, txJoined, cta, submit, reveal, transferBtn, doneTop, anyRadio, join, match: m };
}

async function capture() {
  const match = pick();
  const page = await browser.newPage({ viewport: { width: 440, height: 956 }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true,
  timezoneId: "Europe/Athens", locale: "el-GR" });
  await page.route(/\/api\/|_vercel/, (r) => r.abort());
  const shot = async (opts = {}) => page.screenshot({ type: "jpeg", quality: 92, ...opts });
  const box = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const settle = () => page.waitForTimeout(900);

  await page.goto(base + "#/"); await settle();
  const home = await shot();
  const menuBtn = await box("#menu-btn");
  await page.click("#menu-btn"); await page.waitForTimeout(500);
  const menu = await shot();
  const sectionHref = `#/${match.section}`;
  const sectionLink = await box(`#menu-panel a[href="${sectionHref}"]`);
  await page.keyboard.press("Escape");
  await page.goto(base + sectionHref); await settle();
  await page.locator(`a[href="#/m/${match.nt}"]`).first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 120));
  await page.waitForTimeout(300);
  const sectionScroll = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
  const sectionTop = await shot({ fullPage: true });
  const matchLink = await page.evaluate((nt) => {
    const r = document.querySelector(`a[href="#/m/${nt}"]`).getBoundingClientRect();
    const name = document.querySelector(`a[href="#/m/${nt}"] .teams, a[href="#/m/${nt}"] strong`)?.getBoundingClientRect() || r;
  return { x: name.left + Math.min(name.width, 160) / 2 + 10, y: r.top + window.scrollY + r.height / 2 };
  }, match.nt);

  await page.goto(base + "#/m/" + match.nt); await settle();
  // Οι ειδοποιήσεις όπως σε iPhone με την εφαρμογή στην αρχική οθόνη (εδώ ο browser δεν έχει push).
  await page.evaluate(() => {
    const s = document.querySelector("#match-notify");
    s.querySelectorAll(".explain, .push-note, .push-on").forEach((e) => e.remove());
    s.querySelectorAll(".switch").forEach((b) => { b.disabled = false; b.style.transition = "none"; });
  });
  const notifyTop = await page.evaluate(() => document.querySelector("#match-notify").getBoundingClientRect().top + scrollY);
  const notifyBtn = await page.evaluate(() => {
    const r = document.querySelector('a.btn[href$="/notify"]').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2 };
  });
  const sw = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#match-notify .switch")].map((b) => {
    const r = b.getBoundingClientRect(); return [b.getAttribute("aria-label"), { x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2 }];
  })));
  const setOn = (labels) => page.evaluate((labels) => document.querySelectorAll("#match-notify .switch")
    .forEach((b) => b.setAttribute("aria-checked", String(labels.includes(b.getAttribute("aria-label"))))), labels);
  const matchOff = await shot({ fullPage: true });
  await setOn(["Πριν τον αγώνα"]);
  const matchPre = await shot({ fullPage: true });
  await setOn(["Πριν τον αγώνα", "Live"]);
  const matchLive = await shot({ fullPage: true });
  return { home, menu, sectionTop, matchOff, matchPre, matchLive, menuBtn, sectionLink, sectionScroll, matchLink, notifyTop, notifyBtn, sw, match };
}
const icon = fs.readFileSync(path.join(DOCS, "icons", "icon-192.png"));
// Για τη μορφή των λήψεων που φυλάγονται (--capture): η κάτω μπάρα είναι PNG.
const NAV_PNG = shots.nav;


// ---------------------------------------------------------------- 2. οι σκηνές

const scrollTo = Math.max(0, (notifyTop || 0) - 150);
const T = (t) => t;  // δευτερόλεπτα μέσα στη σκηνή
// Πιο αργός ρυθμός: κάθε οθόνη μένει ~1″ πριν το πάτημα, ώστε να φαίνεται τι γίνεται (~21″ συνολικά).
const H0 = HOMESCREEN ? 1.4 : 0;   // πόσο κρατά η αρχική οθόνη του κινητού
// «217 τίτλοι σε 33 τμήματα, ...» → ["217 τρόπαια", "σε 33 τμήματα"]
const tt = (shots.titles || "").match(/(\d+)\s+τίτλ\S*\s+σε\s+(\d+)\s+τμήματα/);
const historyScenes = TOPIC !== "history" ? [] : [
  { name: "1-hook", dur: 3.6, caption: tt ? [`${tt[1]} τρόπαια`, `σε ${tt[2]} τμήματα`] : ["Όλα τα τρόπαια", "του ΠΑΟΚ"],
    screens: [{ t: 0, src: "history", nav: true, y0: 0, y1: Math.max(0, Math.min(1700, shots.historyH - 956)), ys: 0.6, ye: 3.4 }],
    zoom: [[0, 1], [3.6, 1.05]] },
  { name: "2-tab", dur: 4.5, caption: ["1", "Πάτα «Ιστορία»"],
    screens: [{ t: 0, src: "home" }, { t: 1.75, src: "history", nav: true, y0: 0, y1: 520, ys: 2.8, ye: 4.3 }],
    taps: shots.histTab ? [{ t: 1.35, ...shots.histTab }] : [],
    lift: [[0, 0], [0.3, 0], [1.0, -470], [1.9, -470], [2.6, 0]] },
  { name: "3-archive", dur: 4.4, caption: ["2", "Αρχείο σεζόν"],
    screens: [{ t: 0, src: "history", nav: true, y0: 0 }, { t: 1.3, src: "archive", nav: true, y0: 0 }],
    taps: [{ t: 1.0, ...shots.archTab }, { t: 3.9, ...shots.chip }] },
  { name: "4-season", dur: 5.4, caption: ["4", "Διάλεξε σεζόν"],
    screens: [{ t: 0, src: "season", nav: true, y0: 0, y1: Math.max(0, shots.tableY - 140), ys: 2.0, ye: 4.2 }],
    taps: [{ t: 1.1, ...shots.pick }] },
  { name: "5-end", dur: 3.5, end: true },
];
// «Μεταβιβάσεις»: τα βήματα μετρούν 1, 2, 4 (όπως μετράμε οι ΠΑΟΚτσήδες).
const txScenes = TOPIC !== "tx" ? [] : (() => {
  const VIEW = 956;
  const sGive = Math.max(0, shots.submit.y - 760);
  const sAfm = Math.max(0, shots.reveal.y - 470);
  const sTransfer = Math.max(sAfm, shots.transferBtn.y - 700);
  const sDone = Math.max(0, shots.doneTop.y - 260);
  const sMatch = Math.max(0, shots.join.y - 700);
  return [
    { name: "1-hook", dur: 3.6, lock: true, caption: ["Δεν πας στο ματς;", "Δώσε τη θέση σου"], zoom: [[0, 1], [3.6, 1.06]] },
    // Από την αρχική του κινητού → PAOKalendar → «Επόμενος αγώνας» → μεταβιβάσεις του αγώνα → «Δεν πάω».
    { name: "2-give", dur: H0 + 7.6, caption: ["1", "Δήλωσε τη θέση σου"],
      screens: [...(HOMESCREEN ? [{ t: 0, src: "homescreen" }] : []), { t: H0, src: "txMain" }, { t: H0 + 1.35, src: "txMatchTop" },
        { t: H0 + 2.7, src: "txGive", y0: 0, y1: sGive, ys: H0 + 3.3, ye: H0 + 5.0 }],
      taps: [...(HOMESCREEN ? [{ t: 1.1, x: ICON_AT[0] / DSF, y: ICON_AT[1] / DSF }] : []), { t: H0 + 1.05, ...shots.txBtn },
        { t: H0 + 2.4, ...shots.matchCta }, { t: H0 + 6.6, x: shots.submit.x, y: shots.submit.y - sGive }] },
    { name: "3-afm", dur: 5.0, caption: ["2", "Παίρνεις τον ΑΦΜ του"],
      screens: [{ t: 0, src: "txAfm", y0: sAfm }, { t: 1.75, src: "txAfmShown", y0: sAfm, fade: 0 }],
      taps: [{ t: 1.5, x: shots.reveal.x, y: shots.reveal.y - sAfm }],
      zoomOn: { x: 220, y: shots.reveal.y - sAfm - 50 }, zoom: [[0, 1], [0.8, 1.3], [5.0, 1.36]] },
    { name: "4-wallet", dur: 5.6, caption: ["4", "Μεταβίβαση στο Gov.gr Wallet"],
      screens: [{ t: 0, src: "txAfmShown", y0: sAfm, y1: sTransfer, ys: 0.5, ye: 1.7 }, { t: 3.0, src: "txDone", y0: sDone }],
      taps: [{ t: 2.7, x: shots.transferBtn.x, y: shots.transferBtn.y - sTransfer }] },
    { name: "5-want", dur: 6.0, caption: ["Θες να πας;", "Μπες στη λίστα"],
      screens: [{ t: 0, src: "txMatch", y0: 0, y1: sMatch, ys: 0.9, ye: 2.2 }, { t: 3.05, src: "txMatchAny", y0: sMatch, fade: 0 },
        { t: 4.35, src: "txJoined", y0: sMatch }],
      taps: [{ t: 2.8, x: shots.anyRadio.x, y: shots.anyRadio.y - sMatch }, { t: 4.05, x: shots.join.x, y: shots.join.y - sMatch }] },
    { name: "6-end", dur: 3.8, end: true },
  ];
})();
const scenes = TOPIC === "history" ? historyScenes : TOPIC === "tx" ? txScenes : [
  NOTIFS ? { name: "1-hook", dur: NOTIFS.at(-1).at + 2.2, lock: true, hook: { notifs: NOTIFS, line2: "Τη στιγμή που συμβαίνει.", line2At: NOTIFS.at(-1).at + 0.7 },
    zoom: [[0, 1], [NOTIFS.at(-1).at + 2.2, 1.05]] }
  : { name: "1-hook", dur: 3.2, lock: true, caption: ["Μάθε για το γκολ", "πριν το δεις στην TV"],
    zoom: [[0, 1], [3.2, 1.06]] },
  { name: "2-choose", dur: H0 + 5.2, caption: ["1", "Διάλεξε αγώνα"],
    screens: [...(HOMESCREEN ? [{ t: 0, src: "homescreen" }] : []), { t: H0, src: "home" }, { t: H0 + 1.25, src: "menu" },
      { t: H0 + 2.5, src: "section", y0: 0, y1: sectionScroll, ys: H0 + 2.9, ye: H0 + 4.2 }],
    taps: [...(HOMESCREEN ? [{ t: 1.1, x: ICON_AT[0] / DSF, y: ICON_AT[1] / DSF }] : []), { t: H0 + 0.95, ...menuBtn },
      { t: H0 + 2.2, ...sectionLink }, { t: H0 + 4.85, x: matchLink.x, y: matchLink.y - sectionScroll }] },
  { name: "3-notify", dur: 3.4, caption: ["2", "Πάτα «Ειδοποιήσεις»"],
    screens: [{ t: 0, src: "matchOff", y0: 0, y1: scrollTo, ys: 1.35, ye: 2.5 }],
    taps: notifyBtn ? [{ t: 1.0, ...notifyBtn }] : [] },
  // Οι διακόπτες γλιστρούν πάνω στην εικόνα (Live και Τελικό: ό,τι φέρνει γκολ, σετ και τελικά).
  { name: "4-live", dur: 4.6, caption: ["3", "Άνοιξε Live και Τελικό"],
    screens: [{ t: 0, src: "matchOff", y0: scrollTo, y1: scrollTo }],
    toggles: [{ t: 1.55, x: sw["Live"].x, y: sw["Live"].y - scrollTo }, { t: 3.05, x: sw["Τελικό αποτέλεσμα"].x, y: sw["Τελικό αποτέλεσμα"].y - scrollTo }],
    taps: [{ t: 1.5, x: sw["Live"].x, y: sw["Live"].y - scrollTo }, { t: 3.0, x: sw["Τελικό αποτέλεσμα"].x, y: sw["Τελικό αποτέλεσμα"].y - scrollTo }],
    zoomOn: { x: 220, y: (sw["Live"].y + sw["Τελικό αποτέλεσμα"].y) / 2 - scrollTo },
    zoom: [[0, 1], [0.8, 1.42], [4.6, 1.5]] },
  { name: "5-end", dur: 3.5, end: true },
];

const css = `${FONTS}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#0a0a0a}
#bg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 30%,#2a2a2a 0%,#0b0b0b 62%,#050505 100%)}
#stripes{position:absolute;inset:0;background:repeating-linear-gradient(90deg,rgba(255,255,255,.035) 0 46px,transparent 46px 92px)}
#cap{position:absolute;left:0;right:0;top:0;padding:120px 0 90px;text-align:center;color:#fff;z-index:10;
  background:linear-gradient(180deg,rgba(8,8,8,.96) 0%,rgba(8,8,8,.9) 70%,rgba(8,8,8,0) 100%)}
#cap .n{font:900 120px/0.8 S;letter-spacing:-2px;color:#fff;opacity:.9}
#cap .l{font:900 104px/0.92 S;text-transform:uppercase;letter-spacing:-1px}
#cap .l2{font:900 104px/0.92 S;text-transform:uppercase;letter-spacing:-1px;color:#bdbdbd}
#stage{position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;z-index:1}
#phone{position:absolute;left:${(W - 700) / 2 - 18}px;top:520px;width:736px;height:1557px;border-radius:96px;background:#111;
  box-shadow:0 0 0 3px #3a3a3a,0 40px 120px rgba(0,0,0,.8)}
#screen{position:absolute;left:18px;top:18px;width:700px;height:1521px;border-radius:80px;overflow:hidden;background:#fff}
#screen > img{position:absolute;left:0;top:0;width:700px}
#screen > img#nav{top:auto;bottom:0;z-index:2;display:none}
#island{position:absolute;left:50%;top:30px;width:200px;height:56px;margin-left:-100px;border-radius:30px;background:#000;z-index:3}
.ov{position:absolute;box-sizing:border-box;border:${1.5 * 700 / 440}px solid #111;z-index:3;display:none}
.ov i{position:absolute;top:${3 * 700 / 440}px;left:${3 * 700 / 440}px;width:${21 * 700 / 440}px;height:${21 * 700 / 440}px}
.tap{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;border:8px solid rgba(255,255,255,.95);
  background:rgba(0,0,0,.28);box-shadow:0 0 0 4px rgba(0,0,0,.35);z-index:4}
#lock{position:absolute;inset:0;background:linear-gradient(180deg,#1b1b1b,#050505) center/cover;display:none}
#lock.own .st{display:none}
#lock.own .date{top:134px;font:600 33px Inter,F;color:rgba(255,255,255,.92)}
#lock.own .clock{top:168px;font:700 200px/1 "Inter Display",Inter,F;letter-spacing:-6px;color:rgba(214,220,226,.74);
  text-shadow:0 2px 18px rgba(0,0,0,.25)}
#sbtime{position:absolute;left:56px;top:28px;width:100px;text-align:center;font:600 27px Inter,F;color:#fff;display:none;z-index:2}
#lock .st{position:absolute;inset:0;background:repeating-linear-gradient(90deg,rgba(255,255,255,.06) 0 38px,transparent 38px 76px)}
#lock .date{position:absolute;top:170px;width:100%;text-align:center;color:#ddd;font:700 40px F}
#lock .clock{position:absolute;top:210px;width:100%;text-align:center;color:#fff;font:800 230px/1 F;letter-spacing:-4px}
#stack{position:absolute;left:0;right:0;top:var(--ny,560px)}
.nf{position:absolute;left:24px;right:24px;top:0;padding:26px 30px;border-radius:44px;background:rgba(245,245,245,.93);
  display:flex;gap:24px;align-items:flex-start;color:#111}
.nf img{width:84px;height:84px;border-radius:20px;flex:none}
.nf .h{display:flex;justify-content:space-between;font:700 28px F;color:#555}
.nf .t{font:800 38px/1.12 F;margin-top:4px;color:#000}
.nf .b{font:700 31px/1.15 F;color:#333;margin-top:2px}
#cap .l .w{display:inline-block}
#notif{position:absolute;left:24px;right:24px;top:var(--ny,560px);padding:30px 32px;border-radius:44px;background:rgba(245,245,245,.92);
  display:flex;gap:26px;align-items:flex-start;color:#111}
#notif img{width:92px;height:92px;border-radius:22px;flex:none}
#notif .h{display:flex;justify-content:space-between;font:700 30px F;color:#555}
#notif .t{font:800 42px/1.1 F;margin-top:6px;color:#000}
#notif .b{font:700 34px/1.15 F;color:#333;margin-top:2px}
#example{position:absolute;left:0;right:0;top:calc(var(--ny,560px) + 186px);text-align:center;font:700 26px F;color:rgba(255,255,255,.85);
  text-shadow:0 1px 6px rgba(0,0,0,.9)}
#end{position:absolute;inset:0;display:none;text-align:center;color:#fff}
#end img{width:300px;height:300px;border-radius:66px;margin-top:470px;box-shadow:0 0 0 4px #fff}
#end .name{font:900 170px/1 S;margin-top:70px;letter-spacing:-2px}
#end .name span{color:#8f8f8f}
#end .sub{font:900 70px/1 S;color:#cfcfcf;margin-top:34px}
#end .url{display:inline-block;font:800 72px/1 F;margin-top:90px;padding:30px 54px;border:5px solid #fff}
#end .free{font:700 44px F;color:#9a9a9a;margin-top:44px}
${LIGHT ? `html,body{background:#f4f4f2}
#bg{background:radial-gradient(ellipse at 50% 30%,#ffffff 0%,#f1f1ef 62%,#e6e6e3 100%)}
#stripes{background:repeating-linear-gradient(90deg,rgba(0,0,0,.045) 0 46px,transparent 46px 92px)}
#cap{color:#0a0a0a;background:linear-gradient(180deg,rgba(246,246,244,.97) 0%,rgba(246,246,244,.92) 70%,rgba(246,246,244,0) 100%)}
#cap .n{color:#0a0a0a}
#cap .l2{color:#6b6b6b}
#phone{box-shadow:0 0 0 3px #2a2a2a,0 40px 110px rgba(0,0,0,.28)}
#end{color:#0a0a0a}
#end img{box-shadow:0 0 0 4px #0a0a0a}
#end .name span{color:#7a7a7a}
#end .sub{color:#3a3a3a}
#end .url{border-color:#0a0a0a}
#end .free{color:#6b6b6b}` : ""}
`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
<div id="bg"></div><div id="stripes"></div>
<div id="cap"></div>
<div id="stage"><div id="phone"><div id="screen">
  <img id="a"><img id="b">${NAV_PNG ? `<img id="nav" src="${uri(NAV_PNG, "image/png")}">` : ""}
  <div id="lock"><div class="st"></div><div class="date"></div><div class="clock"></div>
    <div id="notif"><img src="${uri(icon, "image/png")}"><div style="flex:1"><div class="h"><span>PAOKalendar</span><span>τώρα</span></div>
    <div class="t">ΓΚΟΛ ΤΟΥ ΠΑΟΚ!</div><div class="b"></div></div></div><div id="stack"></div></div>
  <div class="ov" id="ov0"><i></i></div><div class="ov" id="ov1"><i></i></div><div id="sbtime"></div><div id="island"></div><div class="tap" id="tap"></div>
</div></div></div>
<div id="end"><img src="${uri(icon, "image/png")}"><div class="name">PAOK<span>alendar</span></div>
  <div class="sub">${TOPIC === "history" ? "ΟΛΗ Η ΙΣΤΟΡΙΑ ΤΟΥ ΠΑΟΚ" : TOPIC === "tx" ? "ΜΕΤΑΒΙΒΑΣΕΙΣ ΔΙΑΡΚΕΙΑΣ" : NOTIFS ? "Ο ΠΑΟΚ, ΤΗ ΣΤΙΓΜΗ ΠΟΥ ΣΥΜΒΑΙΝΕΙ" : "ΟΛΑ ΤΑ ΤΜΗΜΑΤΑ, ΑΝΔΡΩΝ ΚΑΙ ΓΥΝΑΙΚΩΝ"}</div>
  <div class="url"${TOPIC === "tx" ? ' style="font-size:58px;padding:28px 40px"' : ""}>${TOPIC === "tx" ? "paokalendar.gr/metavivaseis" : "paokalendar.gr"}</div>
  <div class="free">${TOPIC === "history" ? "Τρόπαια και σεζόν από το 1953 · Δωρεάν" : TOPIC === "tx" ? "Ποδόσφαιρο και μπάσκετ · Μόνο δωρεάν" : NOTIFS ? "Όλα τα τμήματα · Δωρεάν · Χωρίς λογαριασμό" : "Δωρεάν · Χωρίς λογαριασμό"}</div></div>
</body></html>`;

const IMGS = TOPIC === "tx" ? { ...Object.fromEntries(SHOTS.map((k) => [k, uri(shots[k])])), homescreen: HOMESCREEN ? uri(HOMESCREEN, "image/png") : "" } : TOPIC === "history"
  ? { home: uri(home), history: uri(shots.history), archive: uri(shots.archive), season: uri(shots.season) }
  : { homescreen: HOMESCREEN ? uri(HOMESCREEN, "image/png") : "", home: uri(home), menu: uri(menu), section: uri(sectionTop), matchOff: uri(matchOff), matchPre: uri(matchPre), matchLive: uri(matchLive) };
// Στο «Μεταβιβάσεις» η ειδοποίηση έρχεται δύο μέρες πριν τον αγώνα, βράδυ.
const lockAt = TOPIC === "tx" ? new Date(new Date(match.start).getTime() - 2 * 864e5) : new Date(new Date(match.start).getTime() + 23 * 60000);
const clockTime = TOPIC === "tx" ? "21:14" : new Intl.DateTimeFormat("el-GR", { timeZone: "Europe/Athens", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(lockAt);
const dateText = new Intl.DateTimeFormat("el-GR", { timeZone: "Europe/Athens", weekday: "long", day: "numeric", month: "long" }).format(TOPIC === "tx" ? lockAt : new Date(match.start));
const scoreLine = TOPIC === "tx" ? "Ο @nikos_4 δίνει τη θέση του (Θύρα 4, σειρά 12) στο ΠΑΟΚ – " + opponent + ". Στείλε τον ΑΦΜ σου."
  : GOAL ? GOAL_BODY : match.paokHome ? `ΠΑΟΚ 1–0 ${opponent}` : `${opponent} 0–1 ΠΑΟΚ`;
const goalTitle = TOPIC === "tx" ? "Σου βρέθηκε θέση!" : GOAL ? `ΓΚΟΛ ΤΟΥ ΠΑΟΚ! ${GOAL}` : "ΓΚΟΛ ΤΟΥ ΠΑΟΚ!";

const stage = await browser.newPage({ viewport: { width: W, height: H } });
await stage.setContent(html);
await stage.evaluate(({ assetClock, emoji, notifs, IMGS, clockTime, dateText, scoreLine, goalTitle, DSF, lock }) => {
  document.querySelector("#notif .t").textContent = goalTitle;
  window.NOTIFS = notifs;
  if (notifs) {
    document.getElementById("notif").style.display = "none";
    const st = document.getElementById("stack");
    for (const n of notifs) {
      const d = document.createElement("div");
      d.className = "nf";
      d.innerHTML = `<img src="${document.querySelector("#notif img").src}"><div style="flex:1"><div class="h"><span>PAOKalendar</span><span class="ago"></span></div>` +
        `<div class="t"></div><div class="b"></div></div>`;
      const html = (x) => [...x].map((c) => emoji[c] || c.replace(/[&<>]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[m])).join("");
      d.querySelector(".t").innerHTML = html(n.title); d.querySelector(".b").innerHTML = html(n.body);
      st.appendChild(d);
    }
  }
  document.getElementById("sbtime").textContent = clockTime;
  window.IMGS = IMGS; window.DSF = DSF;
  if (lock) {
    const l = document.getElementById("lock");
    l.classList.add("own"); l.style.backgroundImage = `url(${lock})`;
    l.style.setProperty("--ny", "392px");
    // Ώρα και μέρα από το ίδιο το screenshot.
    if (assetClock) { l.querySelector(".clock").style.visibility = "hidden"; l.querySelector(".date").style.visibility = "hidden"; window.ASSET_CLOCK = true; }
  }
  document.querySelector("#lock .clock").textContent = clockTime;
  document.querySelector("#lock .date").textContent = dateText.replace(/^./, (c) => c.toUpperCase());
  document.querySelector("#notif .b").textContent = scoreLine;
  const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const K = 700 / 440;              // css px εφαρμογής → px οθόνης στο κινητό
  const SX = (1080 - 700) / 2, SY = 520 + 18;  // πού είναι η οθόνη στη σκηνή
  let lastCap = "";
  window.frame = (sc, t) => {
    // Λεζάντα: ανεβαίνει και εμφανίζεται στην αρχή της σκηνής.
    const cap = document.getElementById("cap");
    if (sc.hook) {
      const up = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      const words = sc.hook.notifs.filter((n) => t >= n.at).map((n) => {
        const k = ease((t - n.at) / 0.3);
        return `<span class="w" style="opacity:${k};transform:translateY(${(1 - k) * 30}px)">${up(n.word)}</span>`;
      }).join(" ");
      const k2 = ease((t - sc.hook.line2At) / 0.35);
      cap.innerHTML = `<div class="l">${words}</div><div class="l2" style="opacity:${k2};transform:translateY(${(1 - k2) * 30}px)">${up(sc.hook.line2)}</div>`;
      cap.style.opacity = 1; cap.style.transform = "none";
      lastCap = "hook";
    }
    const key = sc.hook ? "hook" : (sc.caption || []).join("|");
    if (key !== lastCap) {
      lastCap = key;
      const [a, b] = sc.caption || [];
      // Κεφαλαία χωρίς τόνους (όπως στις εικόνες των social).
      const up = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
      cap.innerHTML = !a ? "" : /^\d$/.test(a) ? `<div class="n">${a}</div><div class="l">${up(b)}</div>` : `<div class="l">${up(a)}</div><div class="l2">${up(b)}</div>`;
    }
    const ci = sc.hook ? 1 : ease(t / 0.35);
    cap.style.opacity = ci; cap.style.transform = `translateY(${(1 - ci) * 40}px)`;
    document.getElementById("end").style.display = sc.end ? "block" : "none";
    document.getElementById("phone").style.display = sc.end ? "none" : "block";
    if (sc.end) {
      const e = document.getElementById("end"), k = ease(t / 0.5);
      e.style.opacity = k; e.style.transform = `scale(${0.94 + 0.06 * k})`;
      return;
    }
    document.getElementById("lock").style.display = sc.lock ? "block" : "none";
    if (sc.lock && sc.hook) {
      const ns = sc.hook.notifs, cards = [...document.querySelectorAll("#stack .nf")];
      let latest = -1; ns.forEach((n, i) => { if (t >= n.at) latest = i; });
      const show = latest >= 0 ? ns[latest] : ns[0];
      document.querySelector("#lock .clock").textContent = show.clock;
      document.querySelector("#lock .date").textContent = show.date;
      cards.forEach((c, i) => {
        const k = ease((t - ns[i].at) / 0.45);
        // Οι νεότερες μπαίνουν από πάνω και σπρώχνουν τις παλιότερες προς τα κάτω.
        let y = 0;
        for (let j = i + 1; j < ns.length; j++) y += (cards[j].offsetHeight + 16) * ease((t - ns[j].at) / 0.45);
        c.style.opacity = k;
        c.style.transform = `translateY(${y + (1 - k) * -220}px) scale(${0.92 + 0.08 * k})`;
        c.querySelector(".ago").textContent = i === latest ? "τώρα" : ns[i].ago;
      });
    } else if (sc.lock) {
      const n = ease((t - 0.35) / 0.45);
      const notif = document.getElementById("notif");
      notif.style.transform = `translateY(${(1 - n) * -260}px) scale(${0.9 + 0.1 * n})`; notif.style.opacity = n;

    }
    // Οθόνες της εφαρμογής, με κύλιση.
    const a = document.getElementById("a"), b = document.getElementById("b");
    const list = sc.screens || [];
    let i = -1; list.forEach((s, j) => { if (s.t <= t) i = j; });
    const place = (img, s) => {
      if (!s) { img.style.display = "none"; return; }
      img.style.display = "block";
      if (img.dataset.src !== s.src) { img.src = IMGS[s.src]; img.dataset.src = s.src; }
      const p = s.ys === undefined ? 1 : ease((t - s.ys) / (s.ye - s.ys));
      const y = (s.y0 || 0) + ((s.y1 ?? s.y0 ?? 0) - (s.y0 || 0)) * p;
      img.style.transform = `translateY(${-y * K}px)`;
      return y;
    };
    const cur = list[i], prev = list[i - 1];
    document.getElementById("sbtime").style.display = cur && cur.src === "homescreen" && !window.ASSET_CLOCK ? "block" : "none";
    const fade = cur && prev && cur.fade !== 0 ? Math.min(1, (t - cur.t) / 0.15) : 1;
    place(b, fade < 1 ? prev : null);
    const y = place(a, cur);
    a.style.opacity = fade;
    const nv = document.getElementById("nav");
    if (nv) nv.style.display = cur && cur.nav ? "block" : "none";
    // Διακόπτες που ανοίγουν (ζωγραφισμένοι πάνω στην εικόνα, με το ίδιο σχήμα με της εφαρμογής).
    [0, 1].forEach((i) => {
      const o = document.getElementById("ov" + i), tg = (sc.toggles || [])[i];
      if (!tg) { o.style.display = "none"; return; }
      const k = ease((t - tg.t) / 0.22);
      o.style.display = "block";
      o.style.left = (tg.x - 27) * K + "px"; o.style.top = (tg.y - 16) * K + "px";
      o.style.width = 54 * K + "px"; o.style.height = 32 * K + "px";
      o.style.background = k > 0.5 ? "#111" : "#fff";
      const knob = o.querySelector("i");
      knob.style.background = k > 0.5 ? "#fff" : "#111";
      knob.style.transform = `translateX(${22 * K * k}px)`;
    });
    // Πάτημα: κύκλος που μικραίνει πάνω στο σημείο και μετά σβήνει.
    const tap = document.getElementById("tap");
    const tp = (sc.taps || []).filter((p) => t >= p.t - 0.25 && t <= p.t + 0.35).pop();
    if (tp) {
      const u = (t - (tp.t - 0.25)) / 0.6;
      tap.style.display = "block";
      tap.style.left = tp.x * K + "px"; tap.style.top = tp.y * K + "px";
      tap.style.opacity = u < 0.15 ? u / 0.15 : u > 0.7 ? (1 - u) / 0.3 : 1;
      tap.style.transform = `scale(${u < 0.42 ? 1.25 - 0.6 * (u / 0.42) : 0.65 + 0.5 * ((u - 0.42) / 0.58)})`;
    } else tap.style.display = "none";
    // Ζουμ της σκηνής: [χρόνος, κλίμακα] με κέντρο ένα σημείο της οθόνης ή της σκηνής.
    const z = sc.zoom || [[0, 1]];
    let s = z[0][1];
    for (let j = 1; j < z.length; j++) if (t >= z[j - 1][0]) s = z[j - 1][1] + (z[j][1] - z[j - 1][1]) * ease((t - z[j - 1][0]) / (z[j][0] - z[j - 1][0]));
    if (z.length === 1) s = z[0][1];
    const cx = sc.zoomOn ? SX + sc.zoomOn.x * K : 540, cy = sc.zoomOn ? SY + sc.zoomOn.y * K : 1180;
    const tx = 540 - cx * s, ty = (sc.zoomOn ? 1250 : 1180) - cy * s;
    const k = sc.zoomOn ? ease(t / 0.8) : 0;
    const st = document.getElementById("stage");
    if (sc.zoomOn) st.style.transform = `translate(${tx * k}px,${ty * k + (1 - k) * 0}px) scale(${1 + (s - 1) * k})`;
    else st.style.transform = `translate(${540 - 540 * s}px,${1060 - 1060 * s}px) scale(${s})`;
    // Ανέβασμα του κινητού (lift: [χρόνος, px]), για να φαίνεται πάτημα στο κάτω μέρος της οθόνης (κάτω μπάρα).
    const L = sc.lift || [[0, 0]];
    let ly = L[0][1];
    for (let j = 1; j < L.length; j++) if (t >= L[j - 1][0]) ly = L[j - 1][1] + (L[j][1] - L[j - 1][1]) * ease(Math.min(1, (t - L[j - 1][0]) / (L[j][0] - L[j - 1][0])));
    document.getElementById("phone").style.transform = ly ? `translateY(${ly}px)` : "";
  };
}, { assetClock: ASSET_CLOCK, emoji: emojiSvgs(args.emoji), notifs: NOTIFS, IMGS, clockTime: CLOCK || clockTime, dateText: DATE || dateText, scoreLine, goalTitle, DSF, lock: LOCK ? uri(LOCK, "image/png") : "" });
await stage.evaluate(() => document.fonts.ready);

// ---------------------------------------------------------------- 3. καρέ → βίντεο

const only = args.frames;  // --frames 1-hook:1.2,4-live:2.5 : μόνο αυτά τα καρέ ως JPEG, για έλεγχο
if (only) {
  for (const spec of only.split(",")) {
    const [name, t] = spec.split(":");
    await stage.evaluate(([sc, t]) => frame(sc, t), [scenes.find((s) => s.name === name), +t]);
    fs.writeFileSync(path.join(OUT, `frame-${name}-${t}.jpg`), await stage.screenshot({ type: "jpeg", quality: 92 }));
  }
} else {
  const files = [];
  for (const sc of scenes) {
    const tmp = path.join(OUT, `${sc.name}.part.mp4`), done = path.join(OUT, `${sc.name}.mp4`);
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
      "-c:v", "libx264", "-crf", "18", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-r", String(FPS), tmp], { stdio: ["pipe", "inherit", "inherit"] });
    const n = Math.round(sc.dur * FPS);
    for (let f = 0; f < n; f++) {
      await stage.evaluate(([sc, t]) => frame(sc, t), [sc, f / FPS]);
      const jpg = await stage.screenshot({ type: "jpeg", quality: 92 });
      if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
          }
    ff.stdin.end();
    const code = await new Promise((r) => ff.on("close", r));
    if (code !== 0) throw new Error(`ffmpeg ${sc.name}: ${code}`);
    fs.renameSync(tmp, done);
    files.push(done);
    console.log(sc.name, n, "καρέ");
  }
  // Εξώφυλλο: η ειδοποίηση στην κλειδωμένη οθόνη (στην ανοιχτή εκδοχή: το κλείσιμο, που είναι λευκό).
  if (LIGHT) await stage.evaluate(([sc, t]) => frame(sc, t), [scenes.at(-1), scenes.at(-1).dur - 0.1]);
  else await stage.evaluate(([sc, t]) => frame(sc, t), [scenes[0], TOPIC === "history" ? 0.5 : scenes[0].dur - 0.3]);
  // Στο grid του Instagram το εξώφυλλο κόβεται στο κέντρο σε 3:4 (1080×1440, χάνονται 240px πάνω και κάτω):
  // η λεζάντα κατεβαίνει μέσα σε αυτό το κομμάτι, και το κινητό λίγο πιο κάτω.
  if (!LIGHT && (TOPIC === "history" || TOPIC === "tx")) await stage.evaluate(() => {
    document.getElementById("cap").style.paddingTop = "370px";
    document.getElementById("phone").style.transform = "translateY(170px)";
  });
  fs.writeFileSync(path.join(OUT, "cover.jpg"), await stage.screenshot({ type: "jpeg", quality: 92 }));
  // Πώς φαίνεται στο grid (3:4 από το κέντρο), για έλεγχο.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(OUT, "cover.jpg"), "-vf", "crop=1080:1440:0:240", path.join(OUT, "cover-grid.jpg")]);
  fs.writeFileSync(path.join(OUT, "list.txt"), files.map((f) => `file '${f}'`).join("\n"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(OUT, "list.txt"), "-c", "copy",
    "-movflags", "+faststart", path.join(OUT, "reel.part.mp4")]);
  fs.renameSync(path.join(OUT, "reel.part.mp4"), path.join(OUT, "reel.mp4"));
  for (const f of files) fs.rmSync(f);
  fs.rmSync(path.join(OUT, "list.txt"));
  console.log("→", path.join(OUT, "reel.mp4"));
}
await browser.close();
server.close();
