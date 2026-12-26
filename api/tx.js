// Μεταβιβάσεις εισιτηρίων διαρκείας (δοκιμαστική έκδοση): κάτοχοι που δεν πάνε σε έναν εντός έδρας
// αγώνα δίνουν δωρεάν τη θέση τους και άλλοι φίλαθλοι την παίρνουν. Η ίδια η μεταβίβαση γίνεται
// στο Gov.gr Wallet· εδώ γίνεται μόνο η συνεννόηση.
//
// Ένα endpoint, ενέργεια με ?a=<ενέργεια>. Ταυτότητα: ψευδώνυμο και κλειδί συσκευής
// (Authorization: Bearer <token>)· στη βάση κρατιέται μόνο το hash του κλειδιού.
//
// ΚΑΝΟΝΕΣ
// - Λίστα ανά αγώνα: δηλώνεις ΜΙΑ θύρα ή «οποιαδήποτε». Μια θέση δίνεται αυτόματα σε όποιον
//   δήλωσε ΠΡΩΤΟΣ από όσους τους ταιριάζει η θύρα της (ίδια θύρα ή «οποιαδήποτε»). Η σειρά δεν
//   φαίνεται. Μία θέση ανά άτομο ανά αγώνα. Χωρίς ποινές.
// - Βήματα με χρονόμετρο 3 «ενεργών» ωρών (παγώνει 00:00–08:00 ώρα Ελλάδας):
//     παραλήπτης στέλνει ΑΦΜ → κάτοχος κάνει τη μεταβίβαση → παραλήπτης πατά «Το πήρα».
//   Αν ο παραλήπτης δεν στείλει ΑΦΜ, η θέση πάει στον επόμενο. Αν ο κάτοχος αργήσει: ειδοποίηση
//   και άλλη 1 ώρα· μετά ο παραλήπτης μπαίνει ΠΡΩΤΟΣ για νέα θέση (η θέση του κατόχου μένει
//   διαθέσιμη ώσπου να βρεθεί άλλη· τότε πάει στον επόμενο). Ίδια «διάσωση» όταν ο κάτοχος
//   πατήσει «Τελικά θα πάω».
// - Στο Gov.gr Wallet η μεταβίβαση ισχύει για τον ΕΠΟΜΕΝΟ αγώνα του διαρκείας: για μεταγενέστερο
//   αγώνα η θέση κανονίζεται από πριν και ο ΑΦΜ ζητείται όταν τελειώσει ο προηγούμενος.
// - Η μεταβίβαση γίνεται έως 6 ώρες πριν τη σέντρα («κλείσιμο»): ο ΑΦΜ ως 1 ώρα πριν το κλείσιμο,
//   η μεταβίβαση ως το κλείσιμο, και καμία νέα παράδοση όταν μένουν < 45′.
// - Τελευταίες 24 ώρες: θέση που δεν πήρε κανείς προτείνεται σε όσους περιμένουν σε άλλη θύρα·
//   την παίρνει όποιος προλάβει.
// - Ο ΑΦΜ τον βλέπει μόνο ο κάτοχος, και σβήνεται στο «Το πήρα», σε κάθε ακύρωση και στο κλείσιμο.
//
// Συλλογές MongoDB (ίδια βάση με τις ειδοποιήσεις):
//   tx_users   {_id, nick, nickLower, tokenHash, tokens: [hash] (κλειδιά άλλων συσκευών), created,
//               prefs.<football|basketball>.gate ("" = οποιαδήποτε),
//               loginHash, loginUntil, loginTries (κωδικός σύνδεσης σε άλλη συσκευή: από τις Ρυθμίσεις ή τον διαχειριστή),
//               pinHash (scrypt), pinTries, pinLockUntil (PIN 6 ψηφίων για είσοδο από οποιαδήποτε συσκευή),
//               handoffs: [{h, until}] (κλειδιά μίας χρήσης στη διεύθυνση έναρξης της εφαρμογής στο iPhone)}
//   tx_offers  {_id, matchId, section, matchStart, ownerId, gate, gateKey, block, row, seat, note, status,
//               recipientId, claimId, step, due, late, rescued, afm, altNotified[], sent{}, created, updated}
//              status: open → assigned → transferred → received → closed
//                      (ή withdrawn / reclaimed / expired); step: wait | afm | transfer | accept
//   tx_claims  {_id: "<user>:<match>", userId, matchId, section, matchStart, gate, gateKey, priority,
//               status, offerId, lateOfferId, rescued, created, updated}
//              status: waiting → assigned → done (ή cancelled / timedout / expired)
//   tx_push    {_id, userId, endpoint, keys, updated}: συσκευές με ειδοποιήσεις web push
//
// Οι χρονικές λειτουργίες (λήξεις, υπενθυμίσεις, τελευταίο 24ωρο, κλείσιμο) τρέχουν στο ?a=tick
// (κάθε 15' από το reminders.yml), μετά από κάθε ενέργεια και, στο παρασκήνιο, σε προβολές όταν
// έχει περάσει πάνω από ένα λεπτό.
//
// Δοκιμαστική λειτουργία (μόνο με TX_DEMO=1): χρήστες demo_* που απαντούν αυτόματα και ?a=seed για
// δοκιμαστικές θέσεις. Χωρίς αυτήν, τα δεδομένα των demo χρηστών σβήνονται στην πρώτη συντήρηση.
import crypto from "node:crypto";
import fs from "node:fs";
import { waitUntil } from "@vercel/functions";
import { SITE, configured, getDb, pushTo, readBody, send, subId, validSubscription, vapidKeys } from "./_lib.js";

const SECTIONS = new Set(["football", "basketball"]);
const MAX_OPEN_OFFERS_PER_MATCH = 4;
const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const MATCH_LENGTH = 3 * HOUR;      // μετά από τόσο ο αγώνας θεωρείται τελειωμένος
const CUTOFF = 6 * HOUR;            // η μεταβίβαση γίνεται έως τόσο πριν τη σέντρα
const STEP = 3 * HOUR;              // ενεργός χρόνος ανά βήμα
const GRACE = HOUR;                 // επιπλέον χρόνος για τον κάτοχο
const AFM_BEFORE_CUTOFF = HOUR;     // ο ΑΦΜ ως τόσο πριν το κλείσιμο
const MIN_HANDOVER = 45 * MIN;      // καμία νέα παράδοση όταν μένει λιγότερο ως το κλείσιμο
const ALT_WINDOW = 24 * HOUR;       // «υπάρχει θέση σε άλλη θύρα» τόσο πριν τη σέντρα
const REMIND_BEFORE = HOUR;         // υπενθύμιση πριν λήξει ένα βήμα
const QUIET_FROM = 0;               // νύχτα: το χρονόμετρο παγώνει 00:00–08:00
const QUIET_TO = 8;
const TZ = "Europe/Athens";
const PAGE = "/metavivaseis/";
const DEMO = process.env.TX_DEMO === "1";
const TEST_AFM = "123456783";
const DEMO_USERS = [
  { _id: "demo-1", nick: "demo_toumba" },
  { _id: "demo-2", nick: "demo_maria" },
  { _id: "demo-3", nick: "demo_vasilis" },
];
const DEMO_IDS = DEMO_USERS.map((u) => u._id);

// ---------- Ώρα Ελλάδας και ενεργός χρόνος ----------
const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
function localParts(t) {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(t)).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
  return p;
}
const tzOffset = (t) => { const p = localParts(t); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
// Ώρα Ελλάδας (y, μήνας 1–12, μέρα, ώρα) → ms
function athensTime(y, mo, d, h) {
  const guess = Date.UTC(y, mo - 1, d, h);
  let t = guess - tzOffset(guess);
  t = guess - tzOffset(t);
  return t;
}
export const isQuiet = (t) => { const h = localParts(t).hour; return h >= QUIET_FROM && h < QUIET_TO; };
function quietEnd(t) { const p = localParts(t); return athensTime(p.year, p.month, p.day, QUIET_TO); }
function nextMidnight(t) { const p = localParts(t); return athensTime(p.year, p.month, p.day + 1, 0); }
// t + ms, χωρίς να μετρά ο χρόνος 00:00–08:00.
export function addActive(t, ms) {
  let left = ms;
  for (let i = 0; i < 30 && left > 0; i++) {
    if (isQuiet(t)) { t = quietEnd(t); continue; }
    const span = Math.min(left, nextMidnight(t) - t);
    t += span; left -= span;
  }
  return t;
}
const cutoffOf = (start) => new Date(start).getTime() - CUTOFF;
// Χωρίς ειδοποιήσεις ο παραλήπτης δεν μαθαίνει ότι βρέθηκε θέση· για να μη μένει «κλεισμένη» ώρες,
// έχει 1 ενεργή ώρα (AFM_QUICK) αντί για STEP, και μετά πάει στον επόμενο.
const AFM_QUICK = HOUR;
export function afmDue(now, start, quick = false) {
  const cut = cutoffOf(start);
  let due = Math.min(addActive(now, quick ? AFM_QUICK : STEP), cut - AFM_BEFORE_CUTOFF);
  if (due < now + 20 * MIN) due = Math.min(now + 20 * MIN, cut - 15 * MIN); // παράδοση της τελευταίας στιγμής
  return new Date(due);
}
// ΑΦΜ από την αρχή (όταν κάποιος μπαίνει στη λίστα): μόλις βρεθεί θέση, ο κάτοχος τον βλέπει αμέσως και
// κάνει τη μεταβίβαση, χωρίς να περιμένει τον παραλήπτη. Σβήνεται στο κλείσιμο (βλ. closeMatches).
function cleanAfm(v, { required = true } = {}) {
  const afm = String(v ?? "").replace(/\s/g, "");
  if (!afm && !required) return "";
  if (!validAfm(afm) || (!DEMO && afm === TEST_AFM)) fail(400, "Ο ΑΦΜ δεν είναι έγκυρος (9 ψηφία).");
  return afm;
}
const hasPush = async (c, userId) => (await c.push.countDocuments({ userId }, { limit: 1 })) > 0
  || (mailConfigured() && (await c.users.countDocuments({ _id: userId, $or: [{ email: { $exists: true } }, { emailPending: { $exists: true }, emailCodeUntil: { $gt: new Date() } }], emailOff: { $ne: true } }, { limit: 1 })) > 0);
// Κάτοχος χωρίς ειδοποιήσεις: δεν μαθαίνει ότι ήρθε ο ΑΦΜ. Η προθεσμία του είναι 1 ενεργή ώρα, ώστε ο
// παραλήπτης να μπαίνει νωρίς πρώτος στη λίστα (μπορεί να πάρει άλλη θέση)· ο κάτοχος μπορεί ακόμα να κάνει
// τη μεταβίβαση ως το κλείσιμο και τότε ο παραλήπτης την κρατά (late / releaseLate).
const transferDue = (now, start, quick = false) => new Date(Math.min(addActive(now, quick ? AFM_QUICK : STEP), cutoffOf(start)));
const acceptDue = (now, start) => new Date(Math.min(addActive(now, STEP), new Date(start).getTime() - HOUR));

// ---------- Αγώνες ----------
// Από τον κλάδο «data» του GitHub (εκεί τα γράφει το update.yml)· αλλιώς από τη δημόσια σελίδα.
// Στις δοκιμές από αρχείο (TX_MATCHES_FILE). Κρατιούνται 10 λεπτά.
let matchCache = null;
async function readMatches() {
  if (process.env.TX_MATCHES_FILE) return JSON.parse(fs.readFileSync(process.env.TX_MATCHES_FILE, "utf8"));
  const urls = [
    `https://raw.githubusercontent.com/GabrielChatzi/PAOK-calendar/data/matches.json?t=${Math.floor(Date.now() / 60000)}`,
    `${SITE}/matches.json`,
  ];
  let last;
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { "Cache-Control": "no-cache" } });
      if (res.ok) return await res.json();
      last = new Error(`matches.json: HTTP ${res.status}`);
    } catch (e) { last = e; }
  }
  throw last;
}
async function matches() {
  if (matchCache && Date.now() - matchCache.at < 10 * MIN) return matchCache.byId;
  const data = await readMatches();
  const byId = new Map();
  for (const m of data.matches || []) {
    if (m.nt && m.paokHome && SECTIONS.has(m.section)) byId.set(m.nt, m);
  }
  matchCache = { at: Date.now(), byId };
  return byId;
}
const startOf = (m) => new Date(m.start).getTime();
const deadlineOf = (start) => new Date(cutoffOf(start));

// Ο επόμενος εντός έδρας αγώνας ενός τμήματος: ο πρώτος που δεν έχει τελειώσει.
async function nextFor(section) {
  const now = Date.now();
  let best = null;
  for (const m of (await matches()).values()) {
    if (m.section !== section) continue;
    const t = startOf(m);
    if (t + MATCH_LENGTH > now && (!best || t < startOf(best))) best = m;
  }
  return best;
}
// Μπορεί να γίνει τώρα η μεταβίβαση στο Wallet για αυτόν τον αγώνα; (επόμενος και πριν το κλείσιμο)
async function transferable(matchId, section) {
  const n = await nextFor(section);
  return Boolean(n && n.nt === matchId && Date.now() < cutoffOf(n.start));
}
// Αγώνας που δέχεται ακόμα θέσεις και δηλώσεις (πριν το κλείσιμο).
async function openMatch(id) {
  const m = (await matches()).get(String(id || ""));
  return m && Date.now() < cutoffOf(m.start) ? m : null;
}

// ---------- Βοηθητικά ----------
const newId = () => crypto.randomBytes(9).toString("base64url");
const hash = (t) => crypto.createHash("sha256").update(t).digest("hex");

// Κωδικός σύνδεσης: 8 χαρακτήρες χωρίς όσους μπερδεύονται (0/O, 1/I/L), π.χ. «K7MP-4QXR».
const LOGIN_ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const LOGIN_FOR = 15 * 60 * 1000;
export const LOGIN_FOR_ADMIN = 48 * 3600 * 1000;
const LOGIN_TRIES = 5;
export function loginCode(v) {
  const t = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return t.length === 8 ? t : "";
}
// PIN: 6 ψηφία, όχι ίδια ή διαδοχικά (111111, 123456, 987654). Στη βάση scrypt με δικό του salt.
const PIN_TRIES = 5;
const PIN_LOCK = HOUR;
export function pinError(v) {
  const p = String(v ?? "");
  if (!/^\d{6}$/.test(p)) return "Το PIN θέλει ακριβώς 6 ψηφία.";
  const d = [...p].map(Number);
  const step = d[1] - d[0];
  if (Math.abs(step) <= 1 && d.every((x, i) => i === 0 || x - d[i - 1] === step)) return "Διάλεξε πιο δύσκολο PIN (όχι ίδια ή διαδοχικά ψηφία).";
  return "";
}
export function pinHash(pin) {
  const salt = crypto.randomBytes(12).toString("hex");
  return `s1:${salt}:${crypto.scryptSync(pin, salt, 32).toString("hex")}`;
}
export function pinOk(pin, stored) {
  const [v, salt, h] = String(stored || "").split(":");
  if (v !== "s1" || !salt || !h || !/^\d{6}$/.test(String(pin))) return false;
  const a = crypto.scryptSync(String(pin), salt, 32), b = Buffer.from(h, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Κλειδί μίας χρήσης για την εφαρμογή της αρχικής οθόνης (iPhone): μπαίνει στη διεύθυνση έναρξης.
const HANDOFF_FOR = 30 * 24 * HOUR;
const handoffCode = (v) => { const t = String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); return t.length === 16 ? t : ""; };
async function newToken(c, userId) {
  const token = crypto.randomBytes(24).toString("base64url");
  await c.users.updateOne({ _id: userId }, { $push: { tokens: { $each: [hash(token)], $slice: -10 } } });
  return token;
}

export async function newLoginCode(c, userId, ms) {
  const bytes = crypto.randomBytes(8);
  const code = Array.from(bytes, (b) => LOGIN_ABC[b % LOGIN_ABC.length]).join("");
  await c.users.updateOne({ _id: userId }, { $set: { loginHash: hash(code), loginUntil: new Date(Date.now() + ms), loginTries: 0 } });
  return code.slice(0, 4) + "-" + code.slice(4);
}

class Fail extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new Fail(status, message); };

function str(v, max, { required = false, label = "Πεδίο" } = {}) {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (required && !s) fail(400, `${label}: υποχρεωτικό.`);
  if (s.length > max) fail(400, `${label}: έως ${max} χαρακτήρες.`);
  return s;
}

// Θύρα για σύγκριση: «Θύρα 4», «θ4», « 4 » → «4»· χωρίς τόνους, κεφαλαία.
export function gateKey(g) {
  return String(g || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase()
    .replace(/^Θ(ΥΡΑ)?\.?\s*/, "").replace(/\s+/g, "");
}
// Θύρα από το σώμα αιτήματος: {any: true} ή {gate}.
function gateFrom(body) {
  if (body.any === true) return { gate: "", gateKey: "" };
  const gate = str(body.gate, 10, { required: true, label: "Θύρα" });
  const key = gateKey(gate);
  if (!key) fail(400, "Θύρα: υποχρεωτικό.");
  return { gate, gateKey: key };
}

// Έλεγχος ΑΦΜ με το ψηφίο ελέγχου.
export function validAfm(afm) {
  if (!/^\d{9}$/.test(afm) || afm === "000000000") return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(afm[i]) * 2 ** (8 - i);
  return (sum % 11) % 10 === Number(afm[8]);
}

const fmtWhen = (d) => new Intl.DateTimeFormat("el-GR", {
  timeZone: TZ, weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}).format(new Date(d));
const fmtTime = (d) => new Intl.DateTimeFormat("el-GR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
// «ως τις 14:30» σήμερα, αλλιώς «ως Κυρ 2/11, 14:30»
function fmtDue(d) {
  const a = localParts(Date.now()); const b = localParts(new Date(d).getTime());
  return a.year === b.year && a.month === b.month && a.day === b.day ? `ως τις ${fmtTime(d)}` : `ως ${fmtWhen(d)}`;
}
const titleOf = (m) => (m ? `${m.home} – ${m.away}` : "Αγώνας");
const gateLabel = (g) => (g ? `Θύρα ${g}` : "οποιαδήποτε θύρα");
function seatLine(o) {
  return [`Θύρα ${o.gate}`, o.block && `Τμήμα ${o.block}`, o.row && `Σειρά ${o.row}`, o.seat && `Θέση ${o.seat}`].filter(Boolean).join(" · ");
}

let indexesReady = null;
async function cols() {
  const db = await getDb();
  const c = {
    users: db.collection("tx_users"),
    offers: db.collection("tx_offers"),
    claims: db.collection("tx_claims"),
    push: db.collection("tx_push"),
    flags: db.collection("tx_flags"), // {_id: matchId, pushFirst} ρυθμίσεις του διαχειριστή ανά αγώνα
  };
  indexesReady ??= Promise.all([
    c.users.createIndex({ nickLower: 1 }, { unique: true }),
    c.users.createIndex({ tokenHash: 1 }, { unique: true }),
    c.users.createIndex({ tokens: 1 }, { unique: true, sparse: true }),
    c.users.createIndex({ "handoffs.h": 1 }, { sparse: true }),
    c.offers.createIndex({ matchId: 1, status: 1 }),
    c.offers.createIndex({ ownerId: 1 }),
    c.offers.createIndex({ recipientId: 1 }),
    c.offers.createIndex({ status: 1, due: 1 }),
    c.claims.createIndex({ matchId: 1, status: 1, priority: 1 }),
    c.claims.createIndex({ userId: 1 }),
    c.push.createIndex({ userId: 1 }),
  ]).catch((e) => { indexesReady = null; throw e; });
  await indexesReady;
  return c;
}

async function currentUser(req, c, { required = true } = {}) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.authorization || "");
  const h = m ? hash(m[1]) : null;
  const user = h ? await c.users.findOne({ $or: [{ tokenHash: h }, { tokens: h }] }) : null;
  if (!user && required) fail(401, "Χρειάζεται ψευδώνυμο για αυτή την ενέργεια.");
  if (user?.blocked && required) fail(403, "Ο λογαριασμός σου έχει αποκλειστεί από τις μεταβιβάσεις. Γράψε μας στο info@paokalendar.gr.");
  return user;
}
// Προεπιλεγμένη θύρα ανά τμήμα ("" = οποιαδήποτε, null = δεν έχει οριστεί).
function prefGate(user, section) {
  const p = user?.prefs?.[section];
  if (!p) return null;
  if (typeof p.gate === "string") return p.gate;
  if (Array.isArray(p.gates)) return p.gates[0] || null; // παλιά μορφή
  return null;
}
async function nickOf(c, id) {
  return (await c.users.findOne({ _id: id }, { projection: { nick: 1 } }))?.nick || "—";
}

// ---------- Ειδοποιήσεις web push ----------
let keysPromise = null;
// ---------- Email (Resend) ----------
// Προαιρετικό, επιβεβαιωμένο με 6ψήφιο κωδικό. Χρησιμοποιείται για όσους ΔΕΝ έχουν ειδοποιήσεις σε καμία
// συσκευή (ίδιο κείμενο με την ειδοποίηση) και για «Ξέχασα το PIN». Κάθε email έχει σύνδεσμο διαγραφής.
const MAIL_FROM = process.env.MAIL_FROM || "PAOKalendar <noreply@paokalendar.gr>";
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY);
export async function sendMail(to, subject, text, { link, unsub, linkLabel = "Άνοιγμα μεταβιβάσεων" } = {}) {
  if (!mailConfigured()) return false;
  const abs = (u) => (u && u.startsWith("/") ? SITE + u : u);
  link = abs(link); unsub = abs(unsub);
  const e = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;color:#0b0b0b">
    <p style="font-size:22px;font-weight:800;margin:0 0 16px"><b>PAOK</b><span style="color:#888">alendar</span></p>
    <p style="font-size:17px;font-weight:700;margin:0 0 8px">${e(subject)}</p>
    <p style="font-size:16px;line-height:1.45;margin:0 0 18px">${e(text).replace(/\n/g, "<br>")}</p>
    ${link ? `<p><a href="${e(link)}" style="display:inline-block;background:#0b0b0b;color:#fff;padding:12px 18px;text-decoration:none;font-weight:700">${e(linkLabel)}</a></p>` : ""}
    <p style="font-size:12px;color:#888;margin-top:28px">Ανεπίσημη σελίδα φιλάθλων, δωρεάν. Δεν σχετίζεται με ΠΑΕ ΠΑΟΚ, ΚΑΕ ΠΑΟΚ, ΑΣ ΠΑΟΚ ή Gov.gr.${unsub ? ` <a href="${e(unsub)}" style="color:#888">Να μη μου ξαναστείλετε email</a>.` : ""}</p></div>`;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, text: text + (link ? `\n\n${link}` : "") + (unsub ? `\n\nΔιαγραφή email: ${unsub}` : ""), html,
        headers: unsub ? { "List-Unsubscribe": `<${unsub}>` } : undefined }),
    });
    if (!r.ok) console.error("resend", r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (err) {
    console.error("resend", err.message);
    return false;
  }
}
const cleanEmail = (v) => { const e = String(v || "").trim().toLowerCase(); return EMAIL_RE.test(e) ? e : ""; };
// Ως 5 email επιβεβαίωσης τη μέρα ανά χρήστη. Ο κωδικός ισχύει 7 μέρες· ως τότε οι ειδοποιήσεις πάνε στο
// email που έγραψε ο ίδιος (emailPending)· για το «Ξέχασα το PIN» χρειάζεται επιβεβαίωση.
async function startEmail(c, me, email) {
  const day = new Date().toISOString().slice(0, 10);
  if ((me.emailSent || 0) >= 5 && me.emailSentDay === day) fail(429, "Πολλά email σήμερα. Δοκίμασε αύριο.");
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, "0");
  const unsubToken = me.unsubToken || crypto.randomBytes(12).toString("base64url");
  await c.users.updateOne({ _id: me._id }, { $set: { emailPending: email, emailCodeHash: hash(code), emailCodeUntil: new Date(Date.now() + 7 * 24 * HOUR),
    emailTries: 0, unsubToken, emailSentDay: day, emailSent: me.emailSentDay === day ? (me.emailSent || 0) + 1 : 1 }, $unset: { emailOff: "" } });
  return sendMail(email, "Επιβεβαίωσε το email σου",
    `Πάτα το κουμπί για να επιβεβαιώσεις το email σου στις μεταβιβάσεις διαρκείας (ή γράψε τον κωδικό ${code} στις Ρυθμίσεις).\nΘα σου στέλνουμε email μόνο όταν δεν έχεις ειδοποιήσεις στο κινητό.\nΑν δεν το ζήτησες εσύ, αγνόησέ το.`,
    { link: `${PAGE}#/everify/${me._id}/${code}`, linkLabel: "Επιβεβαίωση email", unsub: unsubLink({ _id: me._id, unsubToken }) });
}
async function verifyEmail(c, me, codeIn) {
  const code = String(codeIn || "").replace(/\D/g, "");
  if (me.email && !me.emailPending) return { ok: true, email: maskEmail(me.email) };
  if (!me.emailPending || !(me.emailCodeUntil > new Date()) || (me.emailTries || 0) >= 5) fail(400, "Ο κωδικός έληξε. Ζήτα νέο από τις Ρυθμίσεις.");
  if (hash(code) !== me.emailCodeHash) {
    await c.users.updateOne({ _id: me._id }, { $inc: { emailTries: 1 } });
    fail(400, "Λάθος κωδικός.");
  }
  await c.users.updateOne({ _id: me._id }, {
    $set: { email: me.emailPending, emailAt: new Date(), unsubToken: me.unsubToken || crypto.randomBytes(12).toString("base64url") },
    $unset: { emailPending: "", emailCodeHash: "", emailCodeUntil: "", emailTries: "", emailOff: "" },
  });
  return { ok: true, email: maskEmail(me.emailPending) };
}
// Email από τη φόρμα «Δίνω θέση» / «Μπαίνω στη λίστα»: μόνο αν δεν έχει ήδη. Επιστρέφει αν στάλθηκε.
async function formEmail(c, me, email) {
  if (!email || !mailConfigured() || me.email === email || me.emailPending === email) return false;
  if (me.email) return false;
  try { return await startEmail(c, me, email); } catch { return false; }
}
const unsubLink = (u) => `${PAGE}#/unsub/${u._id}/${u.unsubToken}`;
const maskEmail = (m) => String(m || "").replace(/^(.)(.*)(@.*)$/, (_, a, b, d) => a + "•".repeat(Math.min(6, b.length)) + d);

async function notify(c, userIds, { title, body, tag, url }) {
  const ids = [...new Set(userIds.filter((id) => id && !DEMO_IDS.includes(id)))];
  if (!ids.length) return 0;
  const devices = await c.push.find({ userId: { $in: ids } }).toArray();
  // Όσοι δεν έχουν καμία συσκευή με ειδοποιήσεις: email, αν έχουν επιβεβαιωμένο.
  const withDevice = new Set(devices.map((d) => d.userId));
  const mailTo = ids.filter((id) => !withDevice.has(id));
  let mailed = 0;
  if (mailTo.length && mailConfigured()) {
    // Επιβεβαιωμένο email, αλλιώς αυτό που έγραψε ο ίδιος σε φόρμα και δεν έχει πατήσει ακόμα τον σύνδεσμο.
    const users = await c.users.find({ _id: { $in: mailTo }, $or: [{ email: { $exists: true } }, { emailPending: { $exists: true }, emailCodeUntil: { $gt: new Date() } }], emailOff: { $ne: true } },
      { projection: { email: 1, emailPending: 1, unsubToken: 1 } }).toArray();
    for (const u of users) if (u.unsubToken && await sendMail(u.email || u.emailPending, title, String(body || ""), { link: url || `${PAGE}#/mine`, unsub: unsubLink(u) })) mailed++;
  }
  if (!devices.length) return mailed;
  keysPromise ??= vapidKeys().catch((e) => { keysPromise = null; throw e; });
  const keys = await keysPromise;
  const payload = { title: title.slice(0, 120), body: String(body || "").slice(0, 300), url: url || `${PAGE}#/mine`, tag };
  const results = await Promise.all(devices.map((d) => pushTo(d, payload, keys, 6 * 3600)));
  const gone = devices.filter((_, i) => results[i] === "gone").map((d) => d._id);
  if (gone.length) await c.push.deleteMany({ _id: { $in: gone } });
  return results.filter((r) => r === "ok").length + mailed;
}

// ---------- Ανάθεση: πρώτος στη λίστα, πρώτος παίρνει ----------
const OFFER_RESET = { recipientId: "", claimId: "", step: "", due: "", late: "", rescued: "", afm: "" };

// Δίνει τις ελεύθερες θέσεις ενός αγώνα σε όσους περιμένουν, με τη σειρά δήλωσης.
// «Πρώτοι όσοι έχουν ειδοποιήσεις» (ρύθμιση του διαχειριστή ανά αγώνα, tx_flags.pushFirst): οι θέσεις
// κατόχων με ειδοποιήσεις μοιράζονται πρώτες, και σε κάθε θέση προηγούνται όσοι περιμένουν με ειδοποιήσεις
// (με τη σειρά τους)· μετά οι υπόλοιποι, επίσης με τη σειρά τους.
async function pushUsers(c, ids) {
  return new Set(await c.push.distinct("userId", { userId: { $in: [...new Set(ids)] } }));
}
// Σειρά: πρώτα όσοι έχουν ΑΦΜ στη λίστα (η μεταβίβαση γίνεται χωρίς να περιμένουμε απάντηση), μετά οι υπόλοιποι.
// Με τον διακόπτη «πρώτοι με ειδοποιήσεις»: ΑΦΜ + ειδοποιήσεις, ΑΦΜ, ειδοποιήσεις, υπόλοιποι.
export function pickClaim(list, on = null) {
  const rank = (x) => (x.afm ? 0 : 2) + (on && !on.has(x.userId) ? 1 : 0);
  let best = null;
  for (const x of list) if (!best || rank(x) < rank(best)) best = x; // η λίστα είναι ήδη με σειρά προτεραιότητας
  return best;
}
async function nextClaim(c, matchId, o, pushFirst) {
  const q = { matchId, status: "waiting", userId: { $ne: o.ownerId }, gateKey: { $in: [o.gateKey, ""] } };
  const withAfm = await c.claims.find({ ...q, afm: { $exists: true } }).sort({ priority: 1 }).limit(pushFirst ? 300 : 1).toArray();
  if (!pushFirst && withAfm.length) return withAfm[0];
  const list = await c.claims.find(q).sort({ priority: 1 }).limit(300).toArray();
  return pickClaim(list, pushFirst ? await pushUsers(c, list.map((x) => x.userId)) : null);
}
async function allocate(c, matchId) {
  const m = (await matches()).get(matchId);
  if (!m || Date.now() >= cutoffOf(m.start) - MIN_HANDOVER) return 0;
  let given = 0;
  const pushFirst = Boolean((await c.flags.findOne({ _id: matchId }))?.pushFirst);
  let offers = await c.offers.find({ matchId, status: "open" }).sort({ created: 1 }).toArray();
  if (pushFirst && offers.length) {
    const on = await pushUsers(c, offers.map((o) => o.ownerId));
    offers = [...offers.filter((o) => on.has(o.ownerId)), ...offers.filter((o) => !on.has(o.ownerId))];
  }
  for (const o of offers) {
    for (let tries = 0; tries < 5; tries++) {
      const cl = await nextClaim(c, matchId, o, pushFirst);
      if (!cl) break;
      const r = await assign(c, o, cl, m);
      if (r) { given++; break; }
      if (r === null) break; // η θέση δεν είναι πια ελεύθερη
    }
  }
  return given;
}

// Μία θέση σε έναν: true αν έγινε, false αν η δήλωση άλλαξε στο μεταξύ, null αν η θέση πιάστηκε.
async function assign(c, o, cl, m) {
  const now = new Date();
  const claim = await c.claims.findOneAndUpdate({ _id: cl._id, status: "waiting" }, { $set: { status: "assigned", offerId: o._id, updated: now } });
  if (!claim) return false;
  const canNow = await transferable(o.matchId, o.section);
  const direct = canNow && Boolean(claim.afm);
  const step = !canNow ? "wait" : direct ? "transfer" : "afm";
  const due = !canNow ? null : direct ? transferDue(now.getTime(), o.matchStart, !(await hasPush(c, o.ownerId)))
    : afmDue(now.getTime(), o.matchStart, !(await hasPush(c, claim.userId)));
  const res = await c.offers.findOneAndUpdate({ _id: o._id, status: "open" }, {
    $set: { status: "assigned", recipientId: claim.userId, claimId: claim._id, step, due, late: false, rescued: false, sent: {}, updated: now,
      ...(direct ? { afm: claim.afm } : {}) },
    ...(direct ? {} : { $unset: { afm: "" } }),
  });
  if (!res) {
    await c.claims.updateOne({ _id: claim._id, offerId: o._id }, { $set: { status: "waiting" }, $unset: { offerId: "" } });
    return null;
  }
  // Ο παραλήπτης περίμενε θέση από κάτοχο που άργησε: εκείνη η θέση πάει πια στον επόμενο.
  if (claim.lateOfferId) {
    await c.claims.updateOne({ _id: claim._id }, { $unset: { lateOfferId: "" }, $set: { rescued: false } });
    await releaseLate(c, claim.lateOfferId, claim._id);
  }
  const owner = await nickOf(c, o.ownerId);
  const recipient = await nickOf(c, claim.userId);
  const n = canNow ? null : await nextFor(o.section);
  await notify(c, [claim.userId], {
    title: "Σου βρέθηκε θέση!",
    body: `${titleOf(m)} · ${seatLine(o)} από @${owner}. ` + (direct
      ? "Ο κάτοχος θα κάνει τη μεταβίβαση στον ΑΦΜ σου· θα σου έρθει αίτημα στο Gov.gr Wallet (Εισιτήρια → Αιτήματα → Αποδοχή)."
      : canNow ? `Στείλε τον ΑΦΜ σου ${fmtDue(due)}.`
      : `Η μεταβίβαση ανοίγει μετά το ${titleOf(n)}.`),
    tag: `seat-${o._id}`,
  });
  await notify(c, [o.ownerId], {
    title: `Βρέθηκε παραλήπτης: @${recipient}`,
    body: `${titleOf(m)} · ${seatLine(o)}. ` + (direct ? `Κάνε τη μεταβίβαση στον ΑΦΜ του στο Gov.gr Wallet ${fmtDue(due)} και πάτα «Έκανα τη μεταβίβαση».`
      : canNow ? `Θα σου στείλει τον ΑΦΜ του ${fmtDue(due)}.` : "Θα σε ειδοποιήσουμε όταν ανοίξει η μεταβίβαση."),
    tag: `seat-${o._id}`,
  });
  return true;
}

// Θέση κατόχου που είχε αργήσει: ο παραλήπτης βρήκε άλλη, οπότε αυτή ξαναγίνεται ελεύθερη.
async function releaseLate(c, offerId, claimId) {
  const o = await c.offers.findOneAndUpdate(
    { _id: offerId, claimId, status: "assigned", rescued: true },
    { $set: { status: "open", sent: {}, updated: new Date() }, $unset: OFFER_RESET },
  );
  if (!o) return;
  const m = (await matches()).get(o.matchId);
  await notify(c, [o.ownerId], {
    title: "Η θέση σου πάει σε άλλον",
    body: `Ο παραλήπτης βρήκε άλλη θέση. Η δική σου (${seatLine(o)}, ${titleOf(m)}) πάει στον επόμενο της λίστας.`,
    tag: `seat-${o._id}`,
  });
  await allocate(c, o.matchId);
}

// Ο παραλήπτης έμεινε χωρίς εισιτήριο (ο κάτοχος άργησε ή θα πάει τελικά): μπαίνει πρώτος.
async function rescue(c, claimId, { lateOfferId = null } = {}) {
  const now = new Date();
  const $set = { status: "waiting", rescued: true, priority: new Date(now.getTime() - 50 * 365 * 24 * HOUR), updated: now };
  if (lateOfferId) $set.lateOfferId = lateOfferId;
  const cl = await c.claims.findOneAndUpdate({ _id: claimId }, { $set, $unset: { offerId: "" } });
  return cl;
}

// Η θέση ξαναγίνεται ελεύθερη (ο παραλήπτης δεν απάντησε/αποχώρησε) και πάει στον επόμενο.
async function reopen(c, o) {
  await c.offers.updateOne({ _id: o._id }, { $set: { status: "open", sent: {}, updated: new Date() }, $unset: OFFER_RESET });
  await allocate(c, o.matchId);
}

// ---------- Ενέργειες διαχειριστή (από το api/admin.js, με τον κωδικό διαχειριστή) ----------
const ADMIN_NOTE = "από τον διαχειριστή";
async function adminFind(c, nick) {
  const u = await c.users.findOne({ nickLower: String(nick || "").trim().replace(/^@/, "").toLocaleLowerCase("el"), demo: { $ne: true } });
  if (!u) fail(404, `Δεν υπάρχει χρήστης @${nick}.`);
  return u;
}
// Ο παραλήπτης μιας θέσης (πριν τη μεταβίβαση) βγαίνει και η θέση πάει στον επόμενο.
async function adminNext(c, o, why) {
  const r = await c.offers.updateOne({ _id: o._id, status: "assigned" }, { $set: { status: "open", sent: {}, updated: new Date() }, $unset: OFFER_RESET });
  if (!r.modifiedCount) fail(409, "Η θέση άλλαξε στο μεταξύ.");
  const cl = await c.claims.findOneAndUpdate({ _id: o.claimId }, { $set: { status: "timedout", updated: new Date() }, $unset: { offerId: "" } });
  if (cl?.lateOfferId) await releaseLate(c, cl.lateOfferId, cl._id);
  const m = (await matches()).get(o.matchId);
  if (why !== "block") {
    await notify(c, [o.recipientId], { title: "Η θέση πήγε στον επόμενο", body: `Η θέση για ${titleOf(m)} δόθηκε στον επόμενο της λίστας (${ADMIN_NOTE}). Αν θες ακόμα θέση, ξαναμπές στη λίστα.`, tag: `seat-${o._id}`, url: `${PAGE}#/m/${o.matchId}` });
  }
  await notify(c, [o.ownerId], { title: "Ψάχνουμε άλλον παραλήπτη", body: `Η θέση σου (${seatLine(o)}) πάει στον επόμενο της λίστας για ${titleOf(m)}.`, tag: `seat-${o._id}` });
  await allocate(c, o.matchId);
}
// Ο παραλήπτης έχει το εισιτήριο στο Wallet, αλλά η εφαρμογή δεν το ξέρει (π.χ. ο κάτοχος πάτησε «Δεν το
// αποδέχτηκε»): η θέση κλείνει ως παραδομένη σε αυτόν και δεν ξαναδίνεται. Αν είχε ήδη πάει σε άλλον, εκείνος
// μπαίνει πρώτος στη λίστα.
const RECEIVABLE = ["open", "assigned", "transferred", "withdrawn"];
export async function adminReceived(c, o, u) {
  if (!o || !RECEIVABLE.includes(o.status)) fail(409, "Η θέση δεν μπορεί να κλείσει ως παραδομένη.");
  if (o.ownerId === u._id) fail(400, "Ο κάτοχος δεν μπορεί να είναι και παραλήπτης.");
  const cl = await c.claims.findOne({ _id: `${u._id}:${o.matchId}` });
  if (!cl) fail(404, `Ο @${u.nick} δεν έχει μπει στη λίστα για αυτόν τον αγώνα.`);
  if (["assigned", "done"].includes(cl.status) && cl.offerId !== o._id) fail(409, `Ο @${u.nick} έχει ήδη άλλη θέση για αυτόν τον αγώνα.`);
  const now = new Date();
  // Το φίλτρο κρατά και τον τωρινό παραλήπτη: αν η θέση άλλαξε χέρια στο μεταξύ, δεν γίνεται τίποτα.
  const r = await c.offers.updateOne({ _id: o._id, status: o.status, claimId: o.claimId ?? null },
    { $set: { status: "received", recipientId: u._id, claimId: cl._id, updated: now }, $unset: { afm: "", step: "", due: "", late: "", rescued: "" } });
  if (!r.modifiedCount) fail(409, "Η θέση άλλαξε στο μεταξύ. Δοκίμασε ξανά.");
  await c.claims.updateOne({ _id: cl._id }, { $set: { status: "done", offerId: o._id, rescued: false, updated: now }, $unset: { lateOfferId: "" } });
  if (cl.lateOfferId && cl.lateOfferId !== o._id) await releaseLate(c, cl.lateOfferId, cl._id);
  const title = titleOf((await matches()).get(o.matchId));
  await notify(c, [u._id], { title: "Όλα εντάξει με τη θέση σου", body: `Το εισιτήριο για ${title} γράφτηκε ως παραδομένο σε εσένα. Δεν χρειάζεται να κάνεις κάτι.`, tag: `seat-${o._id}` });
  await notify(c, [o.ownerId], { title: `Ο @${u.nick} έχει το εισιτήριο`, body: `Η θέση σου (${seatLine(o)}) για ${title} ολοκληρώθηκε. Μην κάνεις άλλη μεταβίβαση.`, tag: `seat-${o._id}` });
  // Όποιος είχε πάρει τη θέση στο μεταξύ, αν δεν έχει βρει άλλη.
  let displaced = "";
  if (o.claimId && o.claimId !== cl._id) {
    const other = await c.claims.findOne({ _id: o.claimId });
    if (other && (other.offerId === o._id || other.lateOfferId === o._id)) {
      await rescue(c, other._id);
      await c.claims.updateOne({ _id: other._id }, { $unset: { lateOfferId: "" } });
      displaced = await nickOf(c, other.userId);
      await notify(c, [other.userId], { title: "Σου ψάχνουμε άλλη θέση", body: `Η θέση που σου είχε βρεθεί για ${title} είχε ήδη δοθεί. Είσαι πρώτος στη λίστα για την επόμενη.`, tag: `seat-${o._id}` });
      await allocate(c, o.matchId);
    }
  }
  return `Η θέση έκλεισε ως παραδομένη στον @${u.nick}.${displaced ? ` Ο @${displaced} μπήκε πρώτος στη λίστα.` : ""}`;
}
export async function adminOp(op, a = {}) {
  const c = await cols();
  const now = new Date();
  if (op === "unlock-pin") {
    const u = await adminFind(c, a.nick);
    await c.users.updateOne({ _id: u._id }, { $unset: { pinTries: "", pinLockUntil: "" } });
    return { ok: true, text: `Ξεκλείδωσε το PIN του @${u.nick}.` };
  }
  if (op === "block") {
    const u = await adminFind(c, a.nick);
    if (!a.on) {
      await c.users.updateOne({ _id: u._id }, { $unset: { blocked: "" } });
      return { ok: true, text: `Ο @${u.nick} μπορεί ξανά να χρησιμοποιεί τις μεταβιβάσεις.` };
    }
    await c.users.updateOne({ _id: u._id }, { $set: { blocked: true, blockedAt: now } });
    // Βγαίνει από τις λίστες, οι ελεύθερες θέσεις του αποσύρονται, όσες είχε πάρει (πριν τη μεταβίβαση)
    // πάνε στον επόμενο, και όσοι περίμεναν θέση από αυτόν μπαίνουν πρώτοι στη λίστα.
    const waiting = await c.claims.find({ userId: u._id, status: "waiting" }).toArray();
    for (const cl of waiting) {
      await c.claims.updateOne({ _id: cl._id }, { $set: { status: "cancelled", updated: now } });
      if (cl.lateOfferId) await releaseLate(c, cl.lateOfferId, cl._id);
    }
    const open = await c.offers.updateMany({ ownerId: u._id, status: "open" }, { $set: { status: "withdrawn", updated: now } });
    const taken = await c.offers.find({ recipientId: u._id, status: "assigned" }).toArray();
    for (const o of taken) await adminNext(c, o, "block");
    const owned = await c.offers.find({ ownerId: u._id, status: { $in: ["assigned", "transferred"] } }).toArray();
    for (const o of owned) {
      await c.offers.updateOne({ _id: o._id }, { $set: { status: "reclaimed", updated: now }, $unset: { afm: "", step: "", due: "" } });
      const cl = await c.claims.findOne({ _id: o.claimId });
      if (cl && (cl.offerId === o._id || cl.lateOfferId === o._id)) {
        await rescue(c, cl._id);
        await c.claims.updateOne({ _id: cl._id }, { $unset: { lateOfferId: "" } });
        await notify(c, [o.recipientId], { title: "Σου ψάχνουμε άλλη θέση", body: `Η θέση που σου είχε βρεθεί για ${titleOf((await matches()).get(o.matchId))} ακυρώθηκε. Είσαι πρώτος στη λίστα.`, tag: `seat-${o._id}` });
        await allocate(c, o.matchId);
      }
    }
    return { ok: true, text: `Ο @${u.nick} αποκλείστηκε: ${waiting.length} λίστες, ${open.modifiedCount} ελεύθερες θέσεις, ${taken.length + owned.length} θέσεις σε εξέλιξη.` };
  }
  if (op === "claim-cancel") {
    const cl = await c.claims.findOneAndUpdate({ _id: String(a.claimId || ""), status: "waiting" }, { $set: { status: "cancelled", updated: now } });
    if (!cl) fail(409, "Δεν είναι πια στη λίστα.");
    if (cl.lateOfferId) await releaseLate(c, cl.lateOfferId, cl._id);
    const m = (await matches()).get(cl.matchId);
    await notify(c, [cl.userId], { title: "Βγήκες από τη λίστα", body: `Για ${titleOf(m)} (${ADMIN_NOTE}). Αν είναι λάθος, γράψε μας στο info@paokalendar.gr.`, tag: `claim-${cl._id}`, url: `${PAGE}#/m/${cl.matchId}` });
    return { ok: true, text: "Βγήκε από τη λίστα." };
  }
  if (op === "offer-withdraw") {
    const o = await c.offers.findOneAndUpdate({ _id: String(a.offerId || ""), status: "open" }, { $set: { status: "withdrawn", updated: now } });
    if (!o) fail(409, "Η θέση δεν είναι πια ελεύθερη.");
    const m = (await matches()).get(o.matchId);
    await notify(c, [o.ownerId], { title: "Η θέση σου αποσύρθηκε", body: `${seatLine(o)}, ${titleOf(m)} (${ADMIN_NOTE}). Αν είναι λάθος, γράψε μας στο info@paokalendar.gr.`, tag: `seat-${o._id}` });
    return { ok: true, text: "Η θέση αποσύρθηκε." };
  }
  // Υπενθύμιση σε όποιον χρωστάει το επόμενο βήμα (κάτοχος: μεταβίβαση· παραλήπτης: ΑΦΜ ή «Το πήρα»).
  if (op === "remind") {
    const o = await c.offers.findOne({ _id: String(a.offerId || ""), status: { $in: ["assigned", "transferred"] } });
    if (!o || !["afm", "transfer", "accept"].includes(o.step)) fail(409, "Δεν περιμένει κάποιο βήμα.");
    const m = (await matches()).get(o.matchId);
    const close = fmtTime(cutoffOf(o.matchStart));
    const n = o.step === "transfer"
      ? { to: o.ownerId, title: "Κάνε τη μεταβίβαση", body: `Ο @${await nickOf(c, o.recipientId)} περιμένει το εισιτήριο για ${titleOf(m)}. Κάν' τη στο Gov.gr Wallet και πάτα «Έκανα τη μεταβίβαση» ως τις ${close}.` }
      : o.step === "afm"
        ? { to: o.recipientId, title: "Στείλε τον ΑΦΜ σου", body: `Για τη θέση σου στο ${titleOf(m)}. Οι μεταβιβάσεις κλείνουν στις ${close}.` }
        : { to: o.recipientId, title: "Πήρες το εισιτήριο;", body: "Άνοιξε το Gov.gr Wallet → Εισιτήρια → Αιτήματα και πάτα «Αποδοχή»." };
    const sent = await notify(c, [n.to], { title: n.title, body: n.body, tag: `seat-${o._id}` });
    return { ok: true, text: sent ? `Στάλθηκε υπενθύμιση στον @${await nickOf(c, n.to)}.` : `Ο @${await nickOf(c, n.to)} δεν έχει ενεργές ειδοποιήσεις· δεν στάλθηκε τίποτα.` };
  }
  // Μετρά (dry) ή ανοίγει / κλείνει το «πρώτοι όσοι έχουν ειδοποιήσεις» για έναν αγώνα.
  if (op === "push-first") {
    const nt = String(a.nt || "");
    const m = (await matches()).get(nt);
    if (!m) fail(404, "Δεν βρέθηκε ο αγώνας.");
    const [claims, offers] = await Promise.all([
      c.claims.find({ matchId: nt, status: "waiting" }, { projection: { userId: 1 } }).toArray(),
      c.offers.find({ matchId: nt, status: { $in: ["open", "assigned", "transferred"] } }, { projection: { ownerId: 1, recipientId: 1, status: 1 } }).toArray(),
    ]);
    const on = await pushUsers(c, [...claims.map((x) => x.userId), ...offers.map((o) => o.ownerId)]);
    const counts = {
      waiting: claims.length, waitingPush: claims.filter((x) => on.has(x.userId)).length,
      open: offers.filter((o) => o.status === "open").length, openPush: offers.filter((o) => o.status === "open" && on.has(o.ownerId)).length,
      moving: offers.filter((o) => o.status !== "open").length, movingPush: offers.filter((o) => o.status !== "open" && on.has(o.ownerId)).length,
      title: titleOf(m),
    };
    if (a.dry) return { ok: true, ...counts, on: Boolean((await c.flags.findOne({ _id: nt }))?.pushFirst) };
    await c.flags.updateOne({ _id: nt }, { $set: { pushFirst: Boolean(a.on), updated: now } }, { upsert: true });
    const given = a.on ? await allocate(c, nt) : 0;
    return { ok: true, ...counts, text: a.on
      ? `${counts.title}: πρώτοι όσοι έχουν ειδοποιήσεις (${counts.waitingPush} από ${counts.waiting} στη λίστα).${given ? ` Δόθηκαν τώρα ${given} θέσεις.` : ""}`
      : `${counts.title}: κανονική σειρά λίστας.` };
  }
  if (op === "offer-received") {
    const u = await adminFind(c, a.nick);
    return { ok: true, text: await adminReceived(c, await c.offers.findOne({ _id: String(a.offerId || "") }), u) };
  }
  if (op === "offer-next") {
    const o = await c.offers.findOne({ _id: String(a.offerId || ""), status: "assigned" });
    if (!o) fail(409, "Γίνεται μόνο πριν τη μεταβίβαση.");
    await adminNext(c, o);
    return { ok: true, text: "Η θέση πάει στον επόμενο της λίστας." };
  }
  fail(400, "Άγνωστη ενέργεια.");
}

// ---------- Βήματα (κοινά για χρήστες και demo) ----------
async function doAfm(c, o, afm) {
  const now = Date.now();
  const due = transferDue(now, o.matchStart, !(await hasPush(c, o.ownerId)));
  const r = await c.offers.updateOne({ _id: o._id, status: "assigned", step: "afm" },
    { $set: { afm, step: "transfer", due, late: false, sent: {}, updated: new Date(now) } });
  if (!r.modifiedCount) return false;
  await notify(c, [o.ownerId], {
    title: `Ο @${await nickOf(c, o.recipientId)} έστειλε τον ΑΦΜ του`,
    body: `Κάνε τη μεταβίβαση στο Gov.gr Wallet ${fmtDue(due)} και πάτα «Έκανα τη μεταβίβαση».`,
    tag: `seat-${o._id}`,
  });
  return true;
}
async function doTransfer(c, o) {
  const now = Date.now();
  // Αν ο παραλήπτης είχε μπει στη λίστα για άλλη θέση (ο κάτοχος άργησε), επιστρέφει σε αυτή.
  if (o.rescued) {
    const back = await c.claims.updateOne({ _id: o.claimId, status: "waiting", lateOfferId: o._id },
      { $set: { status: "assigned", offerId: o._id, rescued: false, updated: new Date(now) }, $unset: { lateOfferId: "" } });
    if (!back.modifiedCount) return false;
  }
  const due = acceptDue(now, o.matchStart);
  const r = await c.offers.updateOne({ _id: o._id, status: "assigned", step: "transfer", afm: { $exists: true } },
    { $set: { status: "transferred", step: "accept", due, late: false, rescued: false, sent: {}, updated: new Date(now) } });
  if (!r.modifiedCount) return false;
  // Χωρίς «Το πήρα»: η αποδοχή γίνεται στο Wallet. Αν δεν γίνει, ο κάτοχος πατά «Δεν το αποδέχτηκε».
  await c.claims.updateOne({ _id: o.claimId }, { $set: { status: "done", updated: new Date(now) } });
  await notify(c, [o.recipientId], {
    title: "Έγινε η μεταβίβαση!",
    body: "Άνοιξε το Gov.gr Wallet → Εισιτήρια → Αιτήματα και πάτα «Αποδοχή».",
    tag: `seat-${o._id}`,
  });
  return true;
}
async function doReceive(c, o) {
  const r = await c.offers.updateOne({ _id: o._id, status: "transferred" },
    { $set: { status: "received", updated: new Date() }, $unset: { afm: "", step: "", due: "" } });
  if (!r.modifiedCount) return false;
  await c.claims.updateOne({ _id: o.claimId }, { $set: { status: "done", updated: new Date() } });
  await notify(c, [o.ownerId], { title: `Ο @${await nickOf(c, o.recipientId)} πήρε το εισιτήριο`, body: "Ευχαριστούμε που έδωσες τη θέση σου!", tag: `seat-${o._id}` });
  return true;
}

// ---------- Χρονικά γεγονότα ----------
async function once(c, offerId, key) {
  const r = await c.offers.updateOne({ _id: offerId, [`sent.${key}`]: { $ne: true } }, { $set: { [`sent.${key}`]: true } });
  return r.modifiedCount === 1;
}

async function runTimers(c) {
  const now = Date.now();
  const nowD = new Date(now);
  const touched = new Set();

  // 1. Άνοιξε η μεταβίβαση για αγώνα που περίμενε: ο παραλήπτης στέλνει ΑΦΜ.
  for (const o of await c.offers.find({ status: "assigned", step: "wait" }).limit(200).toArray()) {
    if (!(await transferable(o.matchId, o.section))) continue;
    const cl = await c.claims.findOne({ _id: o.claimId }, { projection: { afm: 1 } });
    const m = (await matches()).get(o.matchId);
    if (cl?.afm) {
      // Ο ΑΦΜ υπάρχει από τη λίστα: κατευθείαν στη μεταβίβαση.
      const due = transferDue(now, o.matchStart, !(await hasPush(c, o.ownerId)));
      const r = await c.offers.updateOne({ _id: o._id, step: "wait" }, { $set: { step: "transfer", afm: cl.afm, due, sent: {}, updated: nowD } });
      if (r.modifiedCount) await notify(c, [o.ownerId], { title: "Άνοιξε η μεταβίβαση", body: `Κάνε τη μεταβίβαση για ${titleOf(m)} στον ΑΦΜ του @${await nickOf(c, o.recipientId)} ${fmtDue(due)} και πάτα «Έκανα τη μεταβίβαση».`, tag: `seat-${o._id}` });
      continue;
    }
    const due = afmDue(now, o.matchStart, !(await hasPush(c, o.recipientId)));
    const r = await c.offers.updateOne({ _id: o._id, step: "wait" }, { $set: { step: "afm", due, sent: {}, updated: nowD } });
    if (r.modifiedCount) {
      await notify(c, [o.recipientId], { title: "Στείλε τον ΑΦΜ σου", body: `Άνοιξε η μεταβίβαση για ${titleOf(m)}. Στείλε τον ΑΦΜ σου ${fmtDue(due)}.`, tag: `seat-${o._id}` });
    }
  }

  // 2. Υπενθυμίσεις μία ώρα πριν λήξει ένα βήμα (όχι τη νύχτα).
  if (!isQuiet(now)) {
    const soon = await c.offers.find({ status: { $in: ["assigned", "transferred"] }, step: { $in: ["afm", "transfer", "accept"] }, due: { $gt: nowD, $lte: new Date(now + REMIND_BEFORE) }, late: { $ne: true } }).limit(200).toArray();
    for (const o of soon) {
      if (!(await once(c, o._id, `remind_${o.step}`))) continue;
      if (o.step === "afm") await notify(c, [o.recipientId], { title: "Μην ξεχάσεις τον ΑΦΜ", body: `Στείλε τον ΑΦΜ σου ${fmtDue(o.due)}, αλλιώς η θέση πάει στον επόμενο.`, tag: `seat-${o._id}` });
      if (o.step === "transfer") await notify(c, [o.ownerId], { title: "Μην ξεχάσεις τη μεταβίβαση", body: `Κάνε τη μεταβίβαση στο Gov.gr Wallet ${fmtDue(o.due)} και πάτα «Έκανα τη μεταβίβαση».`, tag: `seat-${o._id}` });
      if (o.step === "accept") await notify(c, [o.recipientId], { title: "Αποδέξου το εισιτήριο", body: "Άνοιξε το Gov.gr Wallet → Εισιτήρια → Αιτήματα και πάτα «Αποδοχή».", tag: `seat-${o._id}` });
    }
  }

  // 3. Λήξεις.
  const expired = await c.offers.find({ status: { $in: ["assigned", "transferred"] }, step: { $in: ["afm", "transfer", "accept"] }, due: { $lte: nowD } }).limit(200).toArray();
  for (const o of expired) {
    const m = (await matches()).get(o.matchId);
    if (now >= cutoffOf(o.matchStart) && o.step !== "accept") continue; // το κλείσιμο τα χειρίζεται παρακάτω

    if (o.step === "afm") {
      // Ο παραλήπτης δεν έστειλε ΑΦΜ: η θέση πάει στον επόμενο.
      const r = await c.offers.updateOne({ _id: o._id, step: "afm", due: o.due }, { $set: { status: "open", sent: {}, updated: nowD }, $unset: OFFER_RESET });
      if (!r.modifiedCount) continue;
      await c.claims.updateOne({ _id: o.claimId }, { $set: { status: "timedout", updated: nowD }, $unset: { offerId: "" } });
      await notify(c, [o.recipientId], { title: "Η θέση πήγε στον επόμενο", body: `Δεν στάλθηκε ο ΑΦΜ εγκαίρως για ${titleOf(m)}. Αν θες ακόμα θέση, ξαναμπές στη λίστα.`, tag: `seat-${o._id}`, url: `${PAGE}#/m/${o.matchId}` });
      await notify(c, [o.ownerId], { title: "Ψάχνουμε άλλον παραλήπτη", body: `Ο @${await nickOf(c, o.recipientId)} δεν απάντησε εγκαίρως. Η θέση σου πάει στον επόμενο της λίστας.`, tag: `seat-${o._id}` });
      touched.add(o.matchId);
    } else if (o.step === "transfer" && !o.late) {
      // Ο κάτοχος άργησε: ειδοποίηση και άλλη 1 ώρα (ως το κλείσιμο).
      const grace = new Date(Math.min(now + GRACE, cutoffOf(o.matchStart)));
      const r = await c.offers.updateOne({ _id: o._id, step: "transfer", late: { $ne: true } }, { $set: { late: true, due: grace, updated: nowD } });
      if (!r.modifiedCount) continue;
      await notify(c, [o.ownerId], { title: "Έληξε ο χρόνος για τη μεταβίβαση", body: `Έχεις άλλη 1 ώρα, ως τις ${fmtTime(grace)}, να κάνεις τη μεταβίβαση για ${titleOf(m)}. Μετά θα ψάξουμε άλλη θέση για τον @${await nickOf(c, o.recipientId)}.`, tag: `seat-${o._id}` });
      await notify(c, [o.recipientId], { title: "Ο κάτοχος αργεί λίγο", body: `Έχει ως τις ${fmtTime(grace)} να κάνει τη μεταβίβαση. Αλλιώς θα σου βρούμε άλλη θέση.`, tag: `seat-${o._id}` });
    } else if (o.step === "transfer" && o.late && !o.rescued) {
      // Ούτε στην επιπλέον ώρα: ο παραλήπτης μπαίνει πρώτος για νέα θέση· η θέση του κατόχου
      // μένει διαθέσιμη μέχρι να βρεθεί άλλη.
      const r = await c.offers.updateOne({ _id: o._id, step: "transfer", late: true, rescued: { $ne: true } }, { $set: { rescued: true, updated: nowD } });
      if (!r.modifiedCount) continue;
      await rescue(c, o.claimId, { lateOfferId: o._id });
      await notify(c, [o.recipientId], { title: "Σου ψάχνουμε άλλη θέση", body: `Ο κάτοχος δεν έκανε ακόμα τη μεταβίβαση για ${titleOf(m)}. Είσαι πρώτος για την επόμενη θέση που θα βγει.`, tag: `seat-${o._id}` });
      await notify(c, [o.ownerId], { title: "Ψάχνουμε άλλη θέση για τον παραλήπτη", body: "Αν προλαβαίνεις, κάνε τη μεταβίβαση τώρα. Αλλιώς η θέση σου θα δοθεί στον επόμενο μόλις του βρεθεί άλλη.", tag: `seat-${o._id}` });
      touched.add(o.matchId);
    } else if (o.step === "accept" && !o.sent?.acceptDue) {
      // Ο παραλήπτης δεν πάτησε «Το πήρα»: υπενθύμιση· ο κάτοχος μπορεί να δηλώσει ότι δεν το αποδέχτηκε.
      if (!(await once(c, o._id, "acceptDue"))) continue;
      await notify(c, [o.ownerId], { title: "Το αποδέχτηκε;", body: `Δες στο Gov.gr Wallet αν ο @${await nickOf(c, o.recipientId)} αποδέχτηκε το εισιτήριο. Αν όχι, κάνε ανάκληση και πάτα «Δεν το αποδέχτηκε» για να πάει στον επόμενο.`, tag: `seat-${o._id}` });
    }
  }

  // 4. Τελευταίες 24 ώρες: θέση που δεν πήρε κανείς → σε όσους περιμένουν σε άλλη θύρα (όχι τη νύχτα).
  if (!isQuiet(now)) {
    const lastDay = await c.offers.find({ status: "open", matchStart: { $lte: new Date(now + ALT_WINDOW), $gt: new Date(now + CUTOFF + MIN_HANDOVER) } }).limit(100).toArray();
    for (const o of lastDay) {
      const waiting = await c.claims.find({ matchId: o.matchId, status: "waiting", gateKey: { $nin: ["", o.gateKey] }, userId: { $ne: o.ownerId } }).toArray();
      const fresh = waiting.filter((w) => !(o.altNotified || []).includes(w.userId));
      if (!fresh.length) continue;
      await c.offers.updateOne({ _id: o._id }, { $addToSet: { altNotified: { $each: fresh.map((w) => w.userId) } } });
      const m = (await matches()).get(o.matchId);
      for (const w of fresh) {
        await notify(c, [w.userId], {
          title: `Υπάρχει θέση στη Θύρα ${o.gate}`,
          body: `Δεν βρέθηκε ακόμα στη ${gateLabel(w.gate)} για ${titleOf(m)}. Υπάρχει ελεύθερη στη Θύρα ${o.gate}, αν τη θες. Την παίρνει όποιος προλάβει.`,
          tag: `alt-${o._id}`, url: `${PAGE}#/m/${o.matchId}`,
        });
      }
    }
  }

  for (const id of touched) await allocate(c, id);
}

// Το κλείσιμο (6 ώρες πριν) και όσα τελείωσαν.
async function closeOut(c) {
  const now = new Date();
  const closed = new Date(now.getTime() + CUTOFF); // αγώνες που αρχίζουν πριν από αυτό έχουν κλείσει
  const ended = new Date(now.getTime() - MATCH_LENGTH);

  // Δηλώσεις που δεν βρήκαν θέση.
  const lost = await c.claims.find({ status: "waiting", matchStart: { $lt: closed } }).limit(500).toArray();
  if (lost.length) {
    await c.claims.updateMany({ _id: { $in: lost.map((x) => x._id) }, status: "waiting" }, { $set: { status: "expired", updated: now } });
    const all = await matches();
    for (const cl of lost) {
      await notify(c, [cl.userId], { title: "Δεν βρέθηκε θέση", body: `Δυστυχώς δεν βρέθηκε θέση για ${titleOf(all.get(cl.matchId))}. Έκλεισαν οι μεταβιβάσεις.`, tag: `claim-${cl._id}` });
    }
  }
  // Θέσεις που δεν πρόλαβαν να μεταβιβαστούν.
  const missed = await c.offers.find({ status: "assigned", matchStart: { $lt: closed } }).limit(500).toArray();
  for (const o of missed) {
    const r = await c.offers.updateOne({ _id: o._id, status: "assigned" }, { $set: { status: "expired", updated: now }, $unset: { afm: "", step: "", due: "" } });
    if (!r.modifiedCount) continue;
    await c.claims.updateOne({ _id: o.claimId, status: { $in: ["assigned", "waiting"] } }, { $set: { status: "expired", updated: now } });
    if (!o.rescued) {
      await notify(c, [o.recipientId, o.ownerId], { title: "Έκλεισαν οι μεταβιβάσεις", body: `Η μεταβίβαση για ${seatLine(o)} δεν ολοκληρώθηκε πριν το κλείσιμο.`, tag: `seat-${o._id}` });
    }
  }
  await Promise.all([
    c.offers.updateMany({ status: "open", matchStart: { $lt: closed } }, { $set: { status: "expired", updated: now } }),
    c.offers.updateMany({ status: { $in: ["transferred", "received"] }, matchStart: { $lt: ended } }, { $set: { status: "closed", updated: now }, $unset: { step: "", due: "" } }),
  ]);
  await c.offers.updateMany({ afm: { $exists: true }, $or: [{ matchStart: { $lt: closed } }, { status: { $nin: ["assigned", "transferred"] } }] }, { $unset: { afm: "" } });
  await c.claims.updateMany({ afm: { $exists: true }, $or: [{ matchStart: { $lt: closed } }, { status: { $nin: ["waiting", "assigned"] } }] }, { $unset: { afm: "" } });
}

// Συντήρηση: κλείσιμο, χρονόμετρα, demo χρήστες.
const MAINTENANCE_EVERY = MIN;
let lastMaintenance = 0;
let maintaining = null;
// fresh: περιμένει όποια συντήρηση τρέχει ήδη και κάνει ΝΕΟ πέρασμα (το tick δεν πρέπει να
// «πατάει» πάνω σε πέρασμα που ξεκίνησε πριν από αλλαγές).
async function housekeeping(c, { fresh = false } = {}) {
  if (fresh && maintaining) await maintaining.catch(() => {});
  maintaining ??= (async () => {
    lastMaintenance = Date.now();
    await migrate(c);
    await closeOut(c);
    await runTimers(c);
    if (DEMO) await demoBots(c);
    else await purgeDemo(c);
  })().finally(() => { maintaining = null; });
  return maintaining;
}

// Παλιά δεδομένα από την προηγούμενη έκδοση (αιτήματα αντί για λίστα): ανοίγουν ξανά.
let migrated = false;
async function migrate(c) {
  if (migrated) return;
  await c.offers.updateMany({ status: "assigned", claimId: { $exists: false } }, { $set: { status: "open", sent: {} }, $unset: OFFER_RESET });
  migrated = true;
}

// ---------- Δοκιμαστικοί χρήστες ----------
// Εκτός δοκιμαστικής λειτουργίας: σβήνει ό,τι άφησαν οι demo χρήστες. Οι αληθινοί χρήστες που είχαν
// πάρει θέση demo κατόχου ξαναμπαίνουν πρώτοι στη λίστα· θέσεις αληθινών κατόχων που είχαν δοθεί σε
// demo χρήστη ξανανοίγουν.
let purged = false;
async function purgeDemo(c) {
  if (purged) return;
  const now = new Date();
  const touched = new Set();
  const demoOffers = await c.offers.find({ ownerId: { $in: DEMO_IDS } }).toArray();
  for (const o of demoOffers) {
    if (["assigned", "transferred"].includes(o.status) && o.claimId && !DEMO_IDS.includes(o.recipientId)) {
      await rescue(c, o.claimId);
      await c.claims.updateOne({ _id: o.claimId }, { $unset: { lateOfferId: "" } });
      touched.add(o.matchId);
    }
  }
  if (demoOffers.length) await c.offers.deleteMany({ _id: { $in: demoOffers.map((o) => o._id) } });
  const toDemo = await c.offers.find({ status: { $in: ["assigned", "transferred"] }, recipientId: { $in: DEMO_IDS } }).toArray();
  for (const o of toDemo) {
    await c.offers.updateOne({ _id: o._id }, { $set: { status: "open", sent: {}, updated: now }, $unset: OFFER_RESET });
    touched.add(o.matchId);
  }
  await c.claims.deleteMany({ userId: { $in: DEMO_IDS } });
  await c.users.deleteMany({ _id: { $in: DEMO_IDS } });
  await c.push.deleteMany({ userId: { $in: DEMO_IDS } }).catch(() => {});
  for (const id of touched) await allocate(c, id);
  purged = true;
}
async function ensureDemoUsers(c) {
  for (const u of DEMO_USERS) {
    await c.users.updateOne({ _id: u._id }, {
      $setOnInsert: { nick: u.nick, nickLower: u.nick, demo: true, tokenHash: hash(crypto.randomBytes(24).toString("hex")), created: new Date() },
    }, { upsert: true });
  }
}
async function demoBots(c) {
  const now = new Date();
  // Μπαίνουν στη λίστα για θέσεις αληθινών χρηστών που δεν πήρε κανείς.
  const open = await c.offers.find({ status: "open", ownerId: { $nin: DEMO_IDS } }).limit(50).toArray();
  const touched = new Set();
  for (const o of open) {
    if (!(await openMatch(o.matchId))) continue;
    const busy = await c.claims.find({ matchId: o.matchId, userId: { $in: DEMO_IDS }, status: { $in: ["waiting", "assigned"] } }).toArray();
    const free = DEMO_IDS.find((id) => !busy.some((b) => b.userId === id));
    if (!free) continue;
    await ensureDemoUsers(c);
    const m = (await matches()).get(o.matchId);
    await c.claims.updateOne({ _id: `${free}:${o.matchId}` }, {
      $set: { userId: free, matchId: o.matchId, section: o.section, matchStart: new Date(m.start), gate: o.gate, gateKey: o.gateKey, status: "waiting", priority: now, rescued: false, updated: now },
      $setOnInsert: { created: now }, $unset: { offerId: "", lateOfferId: "" },
    }, { upsert: true });
    touched.add(o.matchId);
  }
  for (const id of touched) await allocate(c, id);
  for (const o of await c.offers.find({ status: "assigned", step: "afm", recipientId: { $in: DEMO_IDS } }).toArray()) await doAfm(c, o, TEST_AFM);
  for (const o of await c.offers.find({ status: "assigned", step: "transfer", ownerId: { $in: DEMO_IDS }, afm: { $exists: true } }).toArray()) await doTransfer(c, o);
  for (const o of await c.offers.find({ status: "transferred", recipientId: { $in: DEMO_IDS } }).toArray()) await doReceive(c, o);
}

// Πόσες θέσεις έχει δώσει ο καθένας (ολοκληρωμένες μεταβιβάσεις).
async function givenCounts(c, ids) {
  if (!ids.length) return {};
  const rows = await c.offers.aggregate([
    { $match: { ownerId: { $in: ids }, status: { $in: ["received", "closed"] } } },
    { $group: { _id: "$ownerId", n: { $sum: 1 } } },
  ]).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, r.n]));
}
async function nicks(c, ids) {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return {};
  const rows = await c.users.find({ _id: { $in: uniq } }, { projection: { nick: 1 } }).toArray();
  return Object.fromEntries(rows.map((u) => [u._id, u.nick]));
}

// block = «Τμήμα» (μόνο στο μπάσκετ).
const seatOf = (o) => ({ gate: o.gate, block: o.block || "", row: o.row || "", seat: o.seat || "" });
const isOpenOffer = (o) => o.status === "open" && Date.now() < cutoffOf(o.matchStart);
// Η κατάσταση όπως είναι ΤΩΡΑ, ακόμα κι αν η συντήρηση δεν έχει τρέξει.
function effective(o) {
  const now = Date.now();
  const start = new Date(o.matchStart).getTime();
  if (["open", "assigned"].includes(o.status) && now >= start - CUTOFF) return { ...o, status: "expired", afm: undefined };
  if (["transferred", "received"].includes(o.status) && now >= start + MATCH_LENGTH) return { ...o, status: "closed", afm: undefined };
  return o;
}

// Μπαίνει (ή αλλάζει θύρα) στη λίστα ενός αγώνα. Κρατά τη σειρά του αν ήταν ήδη στη λίστα.
async function joinList(c, me, m, { gate, gateKey: key }, afm = "") {
  const _id = `${me._id}:${m.nt}`;
  const cur = await c.claims.findOne({ _id });
  if (cur?.status === "assigned") fail(409, "Έχεις ήδη θέση για αυτόν τον αγώνα.");
  if (cur?.status === "done") fail(409, "Έχεις ήδη πάρει θέση για αυτόν τον αγώνα.");
  if (await c.offers.findOne({ matchId: m.nt, ownerId: me._id, status: { $in: ["open", "assigned", "transferred", "received"] } })) {
    fail(409, "Δίνεις θέση σε αυτόν τον αγώνα, οπότε δεν μπορείς να μπεις και στη λίστα.");
  }
  const now = new Date();
  const keep = cur?.status === "waiting";
  await c.claims.updateOne({ _id }, {
    $set: {
      userId: me._id, matchId: m.nt, section: m.section, matchStart: new Date(m.start), gate, gateKey: key, status: "waiting",
      priority: keep ? cur.priority : now, rescued: keep ? Boolean(cur.rescued) : false, updated: now,
      ...(afm ? { afm } : {}),
    },
    $setOnInsert: { created: now },
    ...(keep ? {} : { $unset: { offerId: "", lateOfferId: "" } }),
  }, { upsert: true });
  await allocate(c, m.nt);
  return c.claims.findOne({ _id });
}

// ---------- Ενέργειες ----------
const actions = {
  // GET: σύνοψη ανά αγώνα (ελεύθερες θέσεις, πόσοι είναι στη λίστα). Δημόσιο.
  async summary(req, c) {
    const open = new Date(Date.now() + CUTOFF);
    const [offers, claims] = await Promise.all([
      c.offers.find({ status: "open", matchStart: { $gt: open } }, { projection: { matchId: 1 } }).toArray(),
      c.claims.find({ status: "waiting", matchStart: { $gt: open } }, { projection: { matchId: 1 } }).toArray(),
    ]);
    const out = {};
    const slot = (id) => (out[id] ??= { offers: 0, seekers: 0 });
    for (const o of offers) slot(o.matchId).offers++;
    for (const w of claims) slot(w.matchId).seekers++;
    return { matches: out, demo: DEMO, cutoffHours: CUTOFF / HOUR };
  },

  // POST: συντήρηση (το καλεί το reminders.yml κάθε 15').
  async tick() {
    return { ok: true };
  },

  // POST: δοκιμαστικές θέσεις από τους demo χρήστες στους 2 επόμενους εντός έδρας του ποδοσφαίρου
  // και στον επόμενο του μπάσκετ. Δεν ξαναβάζει σε αγώνα που έχει ήδη.
  async seed(req, c) {
    if (!DEMO) fail(403, "Μόνο στη δοκιμαστική έκδοση.");
    await ensureDemoUsers(c);
    const now = Date.now();
    const all = [...(await matches()).values()];
    const pick = (section, n) => all.filter((m) => m.section === section && cutoffOf(m.start) - MIN_HANDOVER > now)
      .sort((a, b) => a.start.localeCompare(b.start)).slice(0, n);
    const targets = [...pick("football", 2), ...pick("basketball", 1)];
    const seats = {
      football: [{ gate: "4", row: "12", seat: "8" }, { gate: "1", row: "", seat: "" }, { gate: "7", row: "30", seat: "15" }],
      basketball: [{ gate: "2", block: "Β", row: "6", seat: "11" }, { gate: "4", block: "Δ", row: "", seat: "" }],
    };
    let created = 0;
    for (const m of targets) {
      if (await c.offers.findOne({ matchId: m.nt, ownerId: { $in: DEMO_IDS }, status: { $in: ["open", "assigned", "transferred"] } })) continue;
      const list = seats[m.section];
      for (let i = 0; i < list.length; i++) {
        const t = new Date(Date.now() + i);
        await c.offers.insertOne({
          _id: newId(), matchId: m.nt, section: m.section, matchStart: new Date(m.start), ownerId: DEMO_IDS[i % DEMO_IDS.length],
          block: "", ...list[i], gateKey: gateKey(list[i].gate), note: i === 0 ? "Δοκιμαστική θέση" : "",
          status: "open", sent: {}, created: t, updated: t,
        });
        created++;
      }
      await allocate(c, m.nt);
    }
    return { created };
  },

  // GET ?id=<αγώνας>: οι ελεύθερες θέσεις ενός αγώνα και η δική μου δήλωση.
  async match(req, c) {
    const id = String(req.query?.id || "");
    const [all, me] = await Promise.all([matches(), currentUser(req, c, { required: false })]);
    const m = all.get(id);
    if (!m) fail(404, "Ο αγώνας δεν βρέθηκε.");
    const isOpen = Date.now() < cutoffOf(m.start);
    const [offers, claim, seekers, mineActive] = await Promise.all([
      isOpen ? c.offers.find({ matchId: id, status: "open" }).sort({ created: 1 }).toArray() : [],
      me ? c.claims.findOne({ _id: `${me._id}:${id}` }) : null,
      c.claims.countDocuments({ matchId: id, status: "waiting" }),
      me ? c.offers.countDocuments({ matchId: id, ownerId: me._id, status: { $in: ["open", "assigned", "transferred", "received"] } }) : 0,
    ]);
    const owners = offers.map((o) => o.ownerId);
    const [people, given] = await Promise.all([nicks(c, owners), givenCounts(c, owners)]);
    return {
      deadline: deadlineOf(m.start),
      transferable: await transferable(id, m.section),
      seekers,
      giving: mineActive > 0,
      prefGate: me ? prefGate(me, m.section) : null,
      claim: claim ? { status: claim.status === "waiting" && !isOpen ? "expired" : claim.status, gate: claim.gate, rescued: Boolean(claim.rescued), hasAfm: Boolean(claim.afm) } : null,
      offers: offers.map((o) => ({
        id: o._id, ...seatOf(o), note: o.note || "", created: o.created,
        owner: people[o.ownerId] || "—", given: given[o.ownerId] || 0,
        isMine: me ? o.ownerId === me._id : false,
      })),
    };
  },

  // GET: όλα όσα με αφορούν, ως κάτοχο και ως παραλήπτη, και οι ρυθμίσεις μου.
  async mine(req, c) {
    const me = await currentUser(req, c);
    const [offersRaw, claims, devices] = await Promise.all([
      c.offers.find({ ownerId: me._id, status: { $nin: ["withdrawn"] } }).sort({ matchStart: 1 }).limit(100).toArray(),
      c.claims.find({ userId: me._id, status: { $ne: "cancelled" } }).sort({ matchStart: 1 }).limit(100).toArray(),
      c.push.countDocuments({ userId: me._id }),
    ]);
    const now = Date.now();
    const lastDayMatches = claims.filter((cl) => cl.status === "waiting" && cl.gateKey && new Date(cl.matchStart).getTime() - now <= ALT_WINDOW).map((cl) => cl.matchId);
    const [theirRaw, altRaw] = await Promise.all([
      c.offers.find({ _id: { $in: claims.map((cl) => cl.offerId || cl.lateOfferId).filter(Boolean) } }).toArray(),
      lastDayMatches.length ? c.offers.find({ matchId: { $in: lastDayMatches }, status: "open" }).sort({ created: 1 }).toArray() : [],
    ]);
    const offers = offersRaw.map(effective);
    const theirById = Object.fromEntries(theirRaw.map(effective).map((o) => [o._id, o]));
    const people = await nicks(c, [...offers.map((o) => o.recipientId), ...theirRaw.map((o) => o.ownerId), ...altRaw.map((o) => o.ownerId)]);
    const canTransfer = {};
    for (const o of [...offers, ...Object.values(theirById)]) canTransfer[o._id] = await transferable(o.matchId, o.section);
    const stepOf = (o) => ({ step: o.step || null, due: o.due || null, late: Boolean(o.late), rescued: Boolean(o.rescued) });

    return {
      user: { nick: me.nick, prefs: { football: prefGate(me, "football"), basketball: prefGate(me, "basketball") }, devices, hasPin: Boolean(me.pinHash), push: (await c.push.countDocuments({ userId: me._id }, { limit: 1 })) > 0,
        email: me.email ? maskEmail(me.email) : null, emailPending: me.emailPending && me.emailCodeUntil > new Date() ? maskEmail(me.emailPending) : null, mail: mailConfigured() },
      offers: offers.map((o) => ({
        id: o._id, matchId: o.matchId, ...seatOf(o), note: o.note || "", status: o.status, ...stepOf(o),
        deadline: deadlineOf(o.matchStart),
        recipient: o.recipientId ? people[o.recipientId] || "—" : null,
        // ΑΦΜ μόνο στον κάτοχο, μόνο στο βήμα της μεταβίβασης και πριν το κλείσιμο.
        afm: o.status === "assigned" && o.step === "transfer" && canTransfer[o._id] ? o.afm || null : null,
        transferable: canTransfer[o._id],
        canNotAccepted: o.status === "transferred" && o.step === "accept" && o.due && new Date(o.due).getTime() <= now,
      })),
      claims: claims.map((cl) => {
        const eff = cl.status === "waiting" && now >= cutoffOf(cl.matchStart) ? "expired" : cl.status;
        const o = theirById[cl.offerId];
        const late = cl.lateOfferId ? theirById[cl.lateOfferId] : null;
        return {
          id: cl._id, matchId: cl.matchId, status: eff, gate: cl.gate, rescued: Boolean(cl.rescued), hasAfm: Boolean(cl.afm),
          offer: o && o.recipientId === me._id ? {
            id: o._id, ...seatOf(o), owner: people[o.ownerId] || "—", status: o.status, ...stepOf(o),
            afmSent: Boolean(o.afm) || ["transfer", "accept"].includes(o.step), transferable: canTransfer[o._id], deadline: deadlineOf(o.matchStart),
          } : null,
          lateOffer: late && late.status === "assigned" ? { owner: people[late.ownerId] || "—", due: late.due } : null,
          alts: eff === "waiting" && cl.gateKey && lastDayMatches.includes(cl.matchId)
            ? altRaw.filter((a) => a.matchId === cl.matchId && a.gateKey !== cl.gateKey && a.ownerId !== me._id && isOpenOffer(a))
              .map((a) => ({ id: a._id, ...seatOf(a), owner: people[a.ownerId] || "—" }))
            : [],
        };
      }),
    };
  },

  // POST {nick}: νέο ψευδώνυμο σε αυτή τη συσκευή.
  async register(req, c, body) {
    const nick = str(body.nick, 20, { required: true, label: "Ψευδώνυμο" });
    if (!/^[\p{L}\p{N}._-]{3,20}$/u.test(nick)) fail(400, "Ψευδώνυμο: 3–20 γράμματα, αριθμοί, τελεία, παύλα ή κάτω παύλα.");
    if (/^demo[_.-]/i.test(nick)) fail(400, "Τα ψευδώνυμα demo_ είναι για τους δοκιμαστικούς χρήστες.");
    const bad = pinError(body.pin);
    if (bad) fail(400, bad);
    const token = crypto.randomBytes(24).toString("base64url");
    try {
      await c.users.insertOne({ _id: newId(), nick, nickLower: nick.toLocaleLowerCase("el"), tokenHash: hash(token),
        pinHash: pinHash(String(body.pin)), created: new Date() });
    } catch (e) {
      if (e?.code === 11000) fail(409, "Το ψευδώνυμο υπάρχει ήδη. Αν είναι δικό σου από άλλη συσκευή, πάτα «Έχω ήδη ψευδώνυμο» και μπες με το PIN σου.");
      throw e;
    }
    return { token, nick };
  },

  // POST {nick, code}: είσοδος σε άλλη συσκευή με PIN (6 ψηφία) ή με κωδικό σύνδεσης (8 χαρακτήρες, από τις
  // Ρυθμίσεις της παλιάς συσκευής ή από τον διαχειριστή). Η παλιά συσκευή μένει συνδεδεμένη.
  // PIN: μετά από PIN_TRIES λάθη κλειδώνει για PIN_LOCK. Κωδικός: μετά από LOGIN_TRIES λάθη ακυρώνεται.
  async login(req, c, body) {
    const nick = str(body.nick, 20, { required: true, label: "Ψευδώνυμο" }).replace(/^@/, "");
    const raw = String(body.code || "").replace(/\s/g, "");
    const u = await c.users.findOne({ nickLower: nick.toLocaleLowerCase("el"), demo: { $ne: true } });
    const now = new Date();
    if (/^\d{6}$/.test(raw)) {
      const wrong = "Λάθος ψευδώνυμο ή PIN.";
      if (!u) fail(400, wrong);
      if (u.pinLockUntil > now) fail(429, `Πολλές λάθος προσπάθειες. Δοκίμασε ξανά μετά τις ${fmtTime(u.pinLockUntil)}.`);
      if (!u.pinHash) fail(400, "Αυτό το ψευδώνυμο δεν έχει PIN ακόμα. Μπες με κωδικό σύνδεσης: πάρ' τον από τη συσκευή όπου είσαι μέσα (Ρυθμίσεις → Σύνδεση σε άλλη συσκευή).");
      if (!pinOk(raw, u.pinHash)) {
        const tries = (u.pinTries || 0) + 1;
        await c.users.updateOne({ _id: u._id }, tries >= PIN_TRIES
          ? { $set: { pinTries: 0, pinLockUntil: new Date(now.getTime() + PIN_LOCK) } }
          : { $set: { pinTries: tries } });
        fail(400, tries >= PIN_TRIES ? `Λάθος PIN. Κλείδωσε για 1 ώρα, ως τις ${fmtTime(new Date(now.getTime() + PIN_LOCK))}.` : `${wrong} Απομένουν ${PIN_TRIES - tries} προσπάθειες.`);
      }
      await c.users.updateOne({ _id: u._id }, { $unset: { pinTries: "", pinLockUntil: "" } });
      return { token: await newToken(c, u._id), nick: u.nick, hasPin: true };
    }
    const code = loginCode(raw);
    const wrong = "Λάθος ψευδώνυμο ή κωδικός, ή ο κωδικός έληξε.";
    if (!u?.loginHash || !(u.loginUntil > now) || (u.loginTries || 0) >= LOGIN_TRIES) fail(400, wrong);
    if (!code || hash(code) !== u.loginHash) {
      await c.users.updateOne({ _id: u._id }, { $inc: { loginTries: 1 } });
      fail(400, wrong);
    }
    await c.users.updateOne({ _id: u._id }, { $unset: { loginHash: "", loginUntil: "", loginTries: "" } });
    return { token: await newToken(c, u._id), nick: u.nick, hasPin: Boolean(u.pinHash) };
  },

  // POST {email}: στέλνει κωδικό και σύνδεσμο επιβεβαίωσης.
  async emailset(req, c, body) {
    const me = await currentUser(req, c);
    if (!mailConfigured()) fail(503, "Τα email δεν είναι διαθέσιμα αυτή τη στιγμή.");
    const email = cleanEmail(body.email);
    if (!email) fail(400, "Το email δεν είναι έγκυρο.");
    if (!(await startEmail(c, me, email))) fail(502, "Δεν στάλθηκε το email. Δοκίμασε ξανά σε λίγο.");
    return { ok: true, email: maskEmail(email) };
  },

  // POST {code}: επιβεβαίωση του email με τον κωδικό.
  async emailverify(req, c, body) {
    const me = await currentUser(req, c);
    return verifyEmail(c, me, body.code);
  },

  // POST {u, code}: επιβεβαίωση από τον σύνδεσμο του email (χωρίς σύνδεση· ίδιο όριο 5 προσπαθειών).
  async everify(req, c, body) {
    const u = await c.users.findOne({ _id: String(body.u || "") });
    if (!u) fail(400, "Ο σύνδεσμος δεν ισχύει.");
    return verifyEmail(c, u, body.code);
  },

  // POST: σβήνω το email μου.
  async emailremove(req, c) {
    const me = await currentUser(req, c);
    await c.users.updateOne({ _id: me._id }, { $unset: { email: "", emailPending: "", emailCodeHash: "", emailCodeUntil: "", emailTries: "", emailOff: "", emailAt: "" } });
    return { ok: true };
  },

  // POST {u, t}: σύνδεσμος «Να μη μου ξαναστείλετε email» (χωρίς σύνδεση). Σβήνει το email.
  async unsub(req, c, body) {
    const u = await c.users.findOne({ _id: String(body.u || ""), unsubToken: String(body.t || "") });
    if (u) await c.users.updateOne({ _id: u._id }, { $unset: { email: "", emailPending: "", emailCodeHash: "", emailCodeUntil: "", emailOff: "", emailAt: "" } });
    return { ok: true };
  },

  // POST {nick}: «Ξέχασα το PIN»: κωδικός σύνδεσης (15 λεπτά) στο επιβεβαιωμένο email. Η απάντηση είναι ίδια
  // είτε υπάρχει email είτε όχι, για να μη φαίνεται ποιος έχει.
  async loginmail(req, c, body) {
    const nick = str(body.nick, 21, { required: true, label: "Ψευδώνυμο" }).replace(/^@/, "");
    const u = await c.users.findOne({ nickLower: nick.toLocaleLowerCase("el"), demo: { $ne: true }, email: { $exists: true } });
    const recent = u?.loginMailAt && Date.now() - new Date(u.loginMailAt).getTime() < 2 * MIN;
    if (u && !recent && mailConfigured()) {
      const code = await newLoginCode(c, u._id, LOGIN_FOR);
      await c.users.updateOne({ _id: u._id }, { $set: { loginMailAt: new Date() } });
      await sendMail(u.email, `Κωδικός σύνδεσης: ${code}`, `Για να μπεις ως @${u.nick} στις μεταβιβάσεις: «Έχω ήδη ψευδώνυμο» → ψευδώνυμο και ο κωδικός ${code}. Ισχύει 15 λεπτά, μία φορά. Μετά όρισε νέο PIN από τις Ρυθμίσεις.\nΑν δεν το ζήτησες εσύ, αγνόησέ το.`);
    }
    return { ok: true };
  },

  // POST {pin}: ορίζω ή αλλάζω το PIN μου (από συσκευή όπου είμαι ήδη μέσα).
  async setpin(req, c, body) {
    const me = await currentUser(req, c);
    const bad = pinError(body.pin);
    if (bad) fail(400, bad);
    await c.users.updateOne({ _id: me._id }, { $set: { pinHash: pinHash(String(body.pin)) }, $unset: { pinTries: "", pinLockUntil: "" } });
    return { ok: true };
  },

  // POST: κλειδί μίας χρήσης για τη διεύθυνση έναρξης της εφαρμογής (iPhone, «Προσθήκη στην οθόνη Αφετηρίας»).
  async handoff(req, c) {
    const me = await currentUser(req, c);
    const bytes = crypto.randomBytes(16);
    const code = Array.from(bytes, (b) => LOGIN_ABC[b % LOGIN_ABC.length]).join("");
    const until = new Date(Date.now() + HANDOFF_FOR);
    await c.users.updateOne({ _id: me._id }, { $push: { handoffs: { $each: [{ h: hash(code), until }], $slice: -5 } } });
    return { code, until };
  },

  // POST {code}: η εφαρμογή ανοίγει πρώτη φορά με το κλειδί της διεύθυνσης έναρξης → μπαίνει χωρίς PIN.
  async handofflogin(req, c, body) {
    const code = handoffCode(body.code);
    if (!code) fail(400, "Άκυρο κλειδί.");
    const h = hash(code);
    const u = await c.users.findOneAndUpdate({ handoffs: { $elemMatch: { h, until: { $gt: new Date() } } } }, { $pull: { handoffs: { h } }, $inc: { handoffUsed: 1 } });
    if (!u) fail(400, "Το κλειδί χρησιμοποιήθηκε ή έληξε.");
    return { token: await newToken(c, u._id), nick: u.nick, hasPin: Boolean(u.pinHash) };
  },

  // POST: κωδικός για να μπω με το ψευδώνυμό μου σε άλλη συσκευή (ισχύει LOGIN_FOR).
  async logincode(req, c) {
    const me = await currentUser(req, c);
    return { code: await newLoginCode(c, me._id, LOGIN_FOR), minutes: LOGIN_FOR / 60000 };
  },

  // POST {section, gate | any}: η προεπιλεγμένη θύρα μου.
  async prefs(req, c, body) {
    const me = await currentUser(req, c);
    if (!SECTIONS.has(body.section)) fail(400, "Άγνωστο τμήμα.");
    const { gate } = gateFrom(body);
    await c.users.updateOne({ _id: me._id }, { $set: { [`prefs.${body.section}`]: { gate } } });
    return { ok: true };
  },

  // POST {matchId, gate | any}: μπαίνω στη λίστα (ή αλλάζω θύρα, κρατώντας τη σειρά μου).
  async join(req, c, body) {
    const me = await currentUser(req, c);
    const m = await openMatch(body.matchId);
    if (!m) fail(400, "Έκλεισαν οι μεταβιβάσεις για αυτόν τον αγώνα.");
    // Ο ΑΦΜ χρειάζεται, εκτός αν υπάρχει ήδη από προηγούμενη δήλωση για τον ίδιο αγώνα (π.χ. αλλαγή θύρας).
    const had = await c.claims.findOne({ _id: `${me._id}:${m.nt}`, status: "waiting", afm: { $exists: true } }, { projection: { _id: 1 } });
    const afm = cleanAfm(body.afm, { required: !had });
    const email = body.email ? cleanEmail(body.email) : "";
    if (body.email && !email) fail(400, "Το email δεν είναι έγκυρο.");
    // Πρώτα το email (μετρά ως κανάλι ειδοποίησης για τις προθεσμίες), μετά η λίστα.
    const mailed = await formEmail(c, me, email);
    const cl = await joinList(c, me, m, gateFrom(body), afm);
    return { status: cl.status, mailed };
  },

  // POST {matchId}: βγαίνω από τη λίστα.
  async leave(req, c, body) {
    const me = await currentUser(req, c);
    const cl = await c.claims.findOneAndUpdate({ _id: `${me._id}:${String(body.matchId || "")}`, status: "waiting" },
      { $set: { status: "cancelled", updated: new Date() } });
    if (!cl) fail(409, "Δεν είσαι στη λίστα αυτού του αγώνα.");
    if (cl.lateOfferId) await releaseLate(c, cl.lateOfferId, cl._id);
    return { ok: true };
  },

  // POST {offerId}: «Τη θέλω» σε συγκεκριμένη ελεύθερη θέση (π.χ. σε άλλη θύρα την τελευταία μέρα).
  async take(req, c, body) {
    const me = await currentUser(req, c);
    const o = await c.offers.findOne({ _id: String(body.offerId || "") });
    if (!o || !isOpenOffer(o)) fail(409, "Τη θέση την πήρε ήδη κάποιος άλλος.");
    if (o.ownerId === me._id) fail(400, "Είναι δική σου θέση.");
    const m = await openMatch(o.matchId);
    const prev = await c.claims.findOne({ _id: `${me._id}:${o.matchId}` });
    const afm = cleanAfm(body.afm, { required: !prev?.afm });
    const cl = await joinList(c, me, m, { gate: o.gate, gateKey: o.gateKey }, afm);
    if (cl.status === "assigned") return { status: "assigned", same: cl.offerId === o._id };
    // Δεν την πήρε (την πρόλαβε άλλος): η δήλωσή του γυρνά όπως ήταν.
    if (prev?.status === "waiting") {
      await c.claims.updateOne({ _id: prev._id, status: "waiting" }, { $set: { gate: prev.gate, gateKey: prev.gateKey } });
    }
    fail(409, "Τη θέση την πρόλαβε κάποιος άλλος. Παραμένεις στη λίστα.");
  },

  // POST {subscription}: αυτή η συσκευή παίρνει ειδοποιήσεις.
  async pushsub(req, c, body) {
    const me = await currentUser(req, c);
    const sub = body.subscription;
    if (!validSubscription(sub)) fail(400, "Μη έγκυρη συνδρομή.");
    await c.push.updateOne({ _id: subId(sub.endpoint) }, {
      $set: { userId: me._id, endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, updated: new Date() },
    }, { upsert: true });
    return { ok: true };
  },

  // POST {endpoint}: αυτή η συσκευή δεν θέλει πια ειδοποιήσεις.
  async pushunsub(req, c, body) {
    const me = await currentUser(req, c);
    await c.push.deleteOne({ _id: subId(String(body.endpoint || "")), userId: me._id });
    return { ok: true };
  },

  // POST {matchId, gate, block, row, seat, note, free}: δίνω τη θέση μου (block μόνο στο μπάσκετ).
  async offer(req, c, body) {
    const me = await currentUser(req, c);
    const m = await openMatch(body.matchId);
    if (!m) fail(400, `Έκλεισαν οι μεταβιβάσεις για αυτόν τον αγώνα (γίνονται έως ${CUTOFF / HOUR} ώρες πριν).`);
    if (body.free !== true) fail(400, "Οι θέσεις δίνονται μόνο δωρεάν.");
    const gate = str(body.gate, 10, { required: true, label: "Θύρα" });
    if (!gateKey(gate)) fail(400, "Θύρα: υποχρεωτικό.");
    const block = m.section === "basketball" ? str(body.block, 6, { label: "Τμήμα" }) : "";
    const row = str(body.row, 6, { label: "Σειρά" });
    const seat = str(body.seat, 6, { label: "Θέση" });
    const note = str(body.note, 140, { label: "Σημείωση" });
    const email = body.email ? cleanEmail(body.email) : "";
    if (body.email && !email) fail(400, "Το email δεν είναι έγκυρο.");
    const mineOpen = await c.offers.countDocuments({ ownerId: me._id, matchId: m.nt, status: { $in: ["open", "assigned", "transferred"] } });
    if (mineOpen >= MAX_OPEN_OFFERS_PER_MATCH) fail(429, `Έως ${MAX_OPEN_OFFERS_PER_MATCH} θέσεις ανά αγώνα.`);
    // Όποιος δίνει θέση δεν περιμένει στη λίστα του ίδιου αγώνα.
    const own = await c.claims.findOneAndUpdate({ _id: `${me._id}:${m.nt}`, status: "waiting" }, { $set: { status: "cancelled", updated: new Date() } });
    if (own?.lateOfferId) await releaseLate(c, own.lateOfferId, own._id);
    const now = new Date();
    const doc = {
      _id: newId(), matchId: m.nt, section: m.section, matchStart: new Date(m.start), ownerId: me._id,
      gate, gateKey: gateKey(gate), block, row, seat, note, status: "open", sent: {}, created: now, updated: now,
    };
    const mailed = await formEmail(c, me, email);
    await c.offers.insertOne(doc);
    await allocate(c, m.nt);
    const after = await c.offers.findOne({ _id: doc._id }, { projection: { status: 1 } });
    return { id: doc._id, assigned: after.status === "assigned", mailed };
  },

  // POST {offerId}: «Τελικά θα πάω». Αν υπήρχε παραλήπτης, μπαίνει πρώτος για άλλη θέση.
  async reclaim(req, c, body) {
    const me = await currentUser(req, c);
    const o = await c.offers.findOne({ _id: String(body.offerId || ""), ownerId: me._id, status: { $in: ["open", "assigned", "transferred", "received"] } });
    if (!o) fail(409, "Η θέση δεν είναι πια ενεργή.");
    const now = new Date();
    const r = await c.offers.updateOne({ _id: o._id, status: o.status },
      { $set: { status: o.status === "open" ? "withdrawn" : "reclaimed", updated: now }, $unset: { afm: "", step: "", due: "" } });
    if (!r.modifiedCount) fail(409, "Η θέση άλλαξε στο μεταξύ. Δοκίμασε ξανά.");
    if (o.status === "open") return { ok: true, revoke: false };
    const m = (await matches()).get(o.matchId);
    const cl = await c.claims.findOne({ _id: o.claimId });
    // Ο παραλήπτης που είχε ήδη βρει άλλη θέση (ή είχε γυρίσει σε αυτή) δεν επηρεάζεται.
    if (cl && (cl.offerId === o._id || cl.lateOfferId === o._id)) {
      await rescue(c, cl._id);
      await c.claims.updateOne({ _id: cl._id }, { $unset: { lateOfferId: "" } });
      await notify(c, [o.recipientId], {
        title: "Ο κάτοχος θα πάει τελικά",
        body: `Σου ψάχνουμε άλλη θέση για ${titleOf(m)} και είσαι πρώτος στη λίστα.` + (o.status !== "assigned" ? " Το εισιτήριο θα ανακληθεί από το Wallet σου." : ""),
        tag: `seat-${o._id}`,
      });
      await allocate(c, o.matchId);
    }
    return { ok: true, revoke: o.status !== "assigned" };
  },

  // POST {afm}: ΑΦΜ για όσες λίστες μου δεν έχουν (όσοι μπήκαν πριν ζητάμε ΑΦΜ από την αρχή). Αν κάποια θέση
  // περιμένει ήδη τον ΑΦΜ μου, στέλνεται αμέσως στον κάτοχο.
  async claimafm(req, c, body) {
    const me = await currentUser(req, c);
    const afm = cleanAfm(body.afm);
    const open = new Date(Date.now() + CUTOFF);
    const r = await c.claims.updateMany({ userId: me._id, status: { $in: ["waiting", "assigned"] }, matchStart: { $gt: open }, afm: { $exists: false } }, { $set: { afm } });
    let sent = 0;
    for (const o of await c.offers.find({ recipientId: me._id, status: "assigned", step: "afm" }).toArray()) {
      if (await transferable(o.matchId, o.section) && await doAfm(c, o, afm)) sent++;
    }
    return { ok: true, claims: r.modifiedCount, sent };
  },

  // POST {offerId, afm}: ο παραλήπτης στέλνει τον ΑΦΜ του στον κάτοχο.
  async afm(req, c, body) {
    const me = await currentUser(req, c);
    const afm = String(body.afm || "").replace(/\s/g, "");
    if (!validAfm(afm) || (!DEMO && afm === TEST_AFM)) fail(400, "Ο ΑΦΜ δεν είναι έγκυρος.");
    const o = await c.offers.findOne({ _id: String(body.offerId || ""), recipientId: me._id, status: "assigned" });
    if (!o) fail(409, "Δεν μπορεί να σταλεί ΑΦΜ για αυτή τη θέση τώρα.");
    if (o.step === "wait") fail(409, "Η μεταβίβαση ανοίγει όταν τελειώσει ο προηγούμενος εντός έδρας αγώνας.");
    if (o.step !== "afm" || !(await transferable(o.matchId, o.section))) fail(409, "Δεν μπορεί να σταλεί ΑΦΜ για αυτή τη θέση τώρα.");
    if (!(await doAfm(c, o, afm))) fail(409, "Η θέση άλλαξε στο μεταξύ.");
    return { ok: true };
  },

  // POST {offerId}: ο κάτοχος έκανε τη μεταβίβαση στο Gov.gr Wallet.
  async transferred(req, c, body) {
    const me = await currentUser(req, c);
    const o = await c.offers.findOne({ _id: String(body.offerId || ""), ownerId: me._id, status: "assigned", step: "transfer", afm: { $exists: true } });
    if (!o) fail(409, "Χρειάζεται πρώτα ο ΑΦΜ του παραλήπτη.");
    if (!(await transferable(o.matchId, o.section))) fail(409, "Έκλεισαν οι μεταβιβάσεις για αυτόν τον αγώνα.");
    if (!(await doTransfer(c, o))) fail(409, "Ο παραλήπτης βρήκε στο μεταξύ άλλη θέση. Αν έκανες ήδη μεταβίβαση, κάνε ανάκληση στο Wallet.");
    return { ok: true };
  },

  // POST {offerId}: ο παραλήπτης το αποδέχτηκε στο Wallet. Ο ΑΦΜ σβήνεται.
  async received(req, c, body) {
    const me = await currentUser(req, c);
    const o = await c.offers.findOne({ _id: String(body.offerId || ""), recipientId: me._id, status: "transferred" });
    if (!o) fail(409, "Ο κάτοχος δεν έχει δηλώσει ακόμα ότι έκανε τη μεταβίβαση.");
    await doReceive(c, o);
    return { ok: true };
  },

  // POST {offerId}: ο παραλήπτης δεν μπορεί τελικά (πριν τη μεταβίβαση). Η θέση πάει στον επόμενο.
  async backout(req, c, body) {
    const me = await currentUser(req, c);
    const o = await c.offers.findOne({ _id: String(body.offerId || ""), recipientId: me._id, status: "assigned" });
    if (!o) fail(409, "Η μεταβίβαση έχει ήδη γίνει· ζήτα από τον κάτοχο να κάνει ανάκληση.");
    const r = await c.offers.updateOne({ _id: o._id, status: "assigned", recipientId: me._id }, { $set: { status: "open", sent: {}, updated: new Date() }, $unset: OFFER_RESET });
    if (!r.modifiedCount) fail(409, "Η θέση άλλαξε στο μεταξύ.");
    await c.claims.updateOne({ _id: o.claimId }, { $set: { status: "cancelled", updated: new Date() }, $unset: { offerId: "", lateOfferId: "" } });
    await notify(c, [o.ownerId], { title: `Ο @${me.nick} δεν μπορεί τελικά`, body: `Η θέση σου (${seatLine(o)}) πάει στον επόμενο της λίστας.`, tag: `seat-${o._id}` });
    await allocate(c, o.matchId);
    return { ok: true };
  },

  // POST {offerId}: ο κάτοχος δηλώνει ότι ο παραλήπτης δεν αποδέχτηκε το εισιτήριο (αφού έληξε ο χρόνος).
  async notaccepted(req, c, body) {
    const me = await currentUser(req, c);
    const o = await c.offers.findOne({ _id: String(body.offerId || ""), ownerId: me._id, status: "transferred", step: "accept" });
    if (!o || !o.due || new Date(o.due) > new Date()) fail(409, "Περίμενε να λήξει ο χρόνος του παραλήπτη.");
    const r = await c.offers.updateOne({ _id: o._id, status: "transferred" }, { $set: { status: "open", sent: {}, updated: new Date() }, $unset: OFFER_RESET });
    if (!r.modifiedCount) fail(409, "Η θέση άλλαξε στο μεταξύ.");
    await c.claims.updateOne({ _id: o.claimId }, { $set: { status: "timedout", updated: new Date() }, $unset: { offerId: "" } });
    const m = (await matches()).get(o.matchId);
    await notify(c, [o.recipientId], { title: "Η θέση πήγε στον επόμενο", body: `Δεν επιβεβαίωσες εγκαίρως για ${titleOf(m)}. Αν θες ακόμα θέση, ξαναμπές στη λίστα.`, tag: `seat-${o._id}`, url: `${PAGE}#/m/${o.matchId}` });
    await allocate(c, o.matchId);
    return { ok: true };
  },
};

const GET_ACTIONS = new Set(["summary", "match", "mine"]);

export default async function handler(req, res) {
  if (!configured()) return send(res, 503, { error: "Η βάση δεν έχει ρυθμιστεί." });
  const a = String(req.query?.a || "");
  const fn = Object.hasOwn(actions, a) ? actions[a] : null;
  if (!fn) return send(res, 404, { error: "Άγνωστη ενέργεια." });
  const wantGet = GET_ACTIONS.has(a);
  if (req.method !== (wantGet ? "GET" : "POST")) return send(res, 405, { error: wantGet ? "Μόνο GET." : "Μόνο POST." });
  try {
    const c = await cols();
    if (a === "tick") await housekeeping(c, { fresh: true });
    const out = await fn(req, c, wantGet ? {} : await readBody(req));
    // Οι demo χρήστες απαντούν αμέσως μετά από κάθε ενέργεια, ώστε να φαίνεται στην επόμενη οθόνη.
    if (!wantGet && a !== "tick" && DEMO) await demoBots(c);
    send(res, 200, out);
    // Η συντήρηση τρέχει στο παρασκήνιο, το πολύ μία φορά το λεπτό, για να μην καθυστερεί κανέναν.
    if (a !== "tick" && Date.now() - lastMaintenance > MAINTENANCE_EVERY) {
      waitUntil(housekeeping(c).catch((e) => console.error("tx housekeeping", e)));
    }
  } catch (e) {
    if (e instanceof Fail) return send(res, e.status, { error: e.message });
    console.error("tx", a, e);
    return send(res, 500, { error: "Κάτι πήγε στραβά. Δοκίμασε ξανά.", detail: String(e?.code || e?.name || "unknown").slice(0, 40) });
  }
}
