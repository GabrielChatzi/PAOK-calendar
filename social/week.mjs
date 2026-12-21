// Το πλάνο των social για τις επόμενες 7 μέρες, από το πρόγραμμα της εφαρμογής, με έτοιμες εικόνες.
//
//   node social/week.mjs [--date 2026-11-06] [--matches docs/matches.json] [--out out/social] [--prev dir]
//
// Τρέχει μετά από κάθε ενημέρωση των δεδομένων (social.yml), οπότε το πλάνο ακολουθεί τις αλλαγές
// στο πρόγραμμα και κοιτάζει μόνο μία εβδομάδα μπροστά. Βγάζει:
//   <out>/README.md   το πλάνο ανά μέρα, με τις εικόνες και τα κείμενα (φαίνεται στο GitHub)
//   <out>/plan.json   το ίδιο σε JSON
//   <out>/img/        οι εικόνες (και το JSON από το οποίο βγήκε η καθεμία)
//
// Οι κανόνες:
//   Μπλοκ: Σαββατοκύριακο = Σάββατο, Κυριακή και η Δευτέρα όταν έχει αγώνες (συνήθως η ίδια
//          αγωνιστική)· μεσοβδόμαδο = Τρίτη ως Παρασκευή. Μπλοκ χωρίς αγώνες δεν έχει post.
//   Post «Αποτελέσματα»: το ίδιο βράδυ (30' μετά τον τελευταίο αγώνα) αν το μπλοκ τελειώνει ως τις 21:00,
//          αλλιώς το επόμενο πρωί 08:30. Ποτέ μαζί με πρόγραμμα.
//   Post «Πρόγραμμα»: 09:00 την πρώτη μέρα του μπλοκ (Τρίτη / Σάββατο), μετά τα αποτελέσματα του
//          προηγούμενου· το Σαββατοκύριακο Παρασκευή βράδυ όταν τα αποτελέσματα βγαίνουν τότε. Carousel.
//   Story «Σήμερα»: κάθε πρωί με αγώνα. Story «Αποτελέσματα ημέρας»: μετά τον τελευταίο αγώνα.
//   Ακαδημίες: τα ίδια δύο stories χωριστά (academyStories), με μία κάρτα ανά άθλημα.
//   Ενδιάμεσα: Reel + post με θέμα, ένα ζευγάρι την εβδομάδα σε διαφορετικές μέρες (βλ. addPairs).
//   Grid (σκακιέρα): ⬛ / ⬜ εναλλάσσονται. Τα αποτελέσματα ενός μπλοκ πάντα πριν από το πρόγραμμα του επόμενου.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { chromium, render as renderFixtures } from "./fixtures.mjs";
import { render as renderResults } from "./results.mjs";
import { render as renderStandings } from "./standings.mjs";
import { render as renderTvguide } from "./tvguide.mjs";
import { render as renderOverview } from "./overview.mjs";
import { render as renderEvents } from "./events.mjs";
import { nice } from "./greek.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TZ = "Europe/Athens";
const RAW = "https://raw.githubusercontent.com/GabrielChatzi/PAOK-calendar/social";
const DATA_URL = "https://raw.githubusercontent.com/GabrielChatzi/PAOK-calendar/data/matches.json";
const STANDINGS_URL = "https://raw.githubusercontent.com/GabrielChatzi/PAOK-calendar/data/standings.json";
const EVENTS_URL = "https://raw.githubusercontent.com/GabrielChatzi/PAOK-calendar/data/events.json";

export const LABEL = {
  football: "Ποδόσφαιρο Ανδρών", "football-women": "Ποδόσφαιρο Γυναικών", "football-b": "Ποδόσφαιρο ΠΑΟΚ Β",
  basketball: "Μπάσκετ Ανδρών", "basketball-women": "Μπάσκετ Γυναικών",
  volley: "Βόλεϊ Ανδρών", "volley-women": "Βόλεϊ Γυναικών",
  handball: "Χάντμπολ Ανδρών", "handball-women": "Χάντμπολ Γυναικών",
  waterpolo: "Πόλο Ανδρών", "waterpolo-women": "Πόλο Γυναικών",
  futsal: "Φούτσαλ Ανδρών", "basketball-amea": "Μπάσκετ Special Team",
};
// Περίπου πόσο κρατά ένας αγώνας (λεπτά), για να ξέρουμε πότε έχει τελειώσει η μέρα.
const DURATION = { football: 115, basketball: 120, volley: 130, handball: 95, waterpolo: 90, futsal: 100 };
const HOME_VENUE = { football: "Τούμπα", basketball: "PAOK Sports Arena", volley: "PAOK Sports Arena",
  waterpolo: "Ποσειδώνιο" };
const DAYS = ["Κυριακή", "Δευτέρα", "Τρίτη", "Τετάρτη", "Πέμπτη", "Παρασκευή", "Σάββατο"];
const DAYS_ACC = ["την Κυριακή", "τη Δευτέρα", "την Τρίτη", "την Τετάρτη", "την Πέμπτη", "την Παρασκευή", "το Σάββατο"];
const MAX_PER_CARD = 6;
const RESULTS_SAME_DAY = 21 * 60;   // ως τότε τελειωμένο μπλοκ: αποτελέσματα το ίδιο βράδυ
const TAGS = "#ΠΑΟΚ #PAOK #PAOKalendar";
const SITE = "paokalendar.gr";
// Η σειρά ξεκινά από την εβδομάδα της 30.11. Όσα έχουν ήδη ανέβει (ημερολόγιο, ειδοποιήσεις) πάνε στο τέλος.
export const REELS = [
  ["Τρόπαια και ιστορία", "Βγαίνει έτοιμο: node social/reel.mjs --topic history (Ιστορία → τρόπαια → αρχείο σεζόν → μια σεζόν).",
    "Όλοι οι τίτλοι του ΠΑΟΚ, σε κάθε τμήμα 🏆\nΚαι κάθε σεζόν από το 1953, με αγώνες και βαθμολογίες."],
  ["Βαθμολογίες όλων των τμημάτων", "Εγγραφή οθόνης: μενού → ένα ερασιτεχνικό τμήμα → «Βαθμολογία», 2–3 τμήματα στη σειρά.",
    "Πού βρίσκεται ο ΠΑΟΚ σε κάθε άθλημα; 📊\nΒαθμολογίες για όλα τα τμήματα, ανδρών και γυναικών, σε μία εφαρμογή."],
  ["Live σκορ και ειδοποίηση στο γκολ", "Εγγραφή οθόνης την ώρα αγώνα: η σελίδα του αγώνα με το live σκορ και η ειδοποίηση που έρχεται.",
    "Live σκορ για όλα τα τμήματα, με ειδοποίηση σε κάθε γκολ και στο τελικό 🔴"],
  ["Βάλε την εφαρμογή στην αρχική οθόνη", `Εγγραφή οθόνης: ${SITE} στο Safari/Chrome → Κοινοποίηση → «Προσθήκη στην αρχική οθόνη».`,
    "Το PAOKalendar γίνεται εφαρμογή στο κινητό σου σε 5'' 📲\nΧωρίς App Store, χωρίς λογαριασμό."],
  ["Όλα τα ματς στο ημερολόγιο του κινητού", "Εγγραφή οθόνης: «Ημερολόγια» → ένα τμήμα → προσθήκη → οι αγώνες στο ημερολόγιο του κινητού.",
    "Όλοι οι αγώνες του ΠΑΟΚ στο ημερολόγιο του κινητού σου 🗓️\nΕνημερώνεται μόνο του όταν αλλάζει μια ώρα."],
  ["Πώς βάζεις ειδοποίηση για έναν αγώνα", "Εγγραφή οθόνης: άνοιγμα εφαρμογής → αγώνας → «Ειδοποιήσεις» → «1 ώρα πριν» και «Live».",
    "Μάθε για κάθε γκολ πριν το δεις στην τηλεόραση ⚽🔔\nΣε 10'' από το κινητό σου, χωρίς λογαριασμό."],
];

// ---------------------------------------------------------------- ημερομηνίες (ώρα Ελλάδας)

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function local(d) {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
const addDays = (day, n) => {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
};
const weekday = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();
const ddmm = (day) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
const minutes = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const roundUp = (m) => Math.ceil(m / 30) * 30;

// ---------------------------------------------------------------- αγώνες → γραμμές εικόνας

// Λέξεις που δεν χρειάζονται στην εικόνα (νομική μορφή, χορηγοί). Ό,τι θέλει κι άλλη διόρθωση
// (π.χ. γενική «ΝΟ ΧΑΝΙΩΝ» → «ΝΟ Χανίων») μπαίνει στο names.json.
// Λεζάντες: ονόματα και γήπεδα με πεζά και τόνους (οι εικόνες τα γράφουν έτσι κι αλλιώς με κεφαλαία).
const niceRow = (r) => ({ ...r, opponent: nice(r.opponent), venue: nice(r.venue) });

const NOISE = new Set(["ΑΟ", "ΑΣ", "ΓΣ", "ΠΑΕ", "ΚΑΕ", "ΤΑΑ", "ΣΦΠ", "ΑΟΔ", "ΑΣΕ", "ΝΑΣ", "ΑΕΟ", "ΑΕΠ", "ΓΑΣ", "ΑΝΟ", "ΟΦΠΦ",
  "WFC", "FC", "BC", "VC", "QUALCO", "AFFIDEA"]);
export function cleanTeam(raw) {
  const words = raw.replace(/((?:\p{Lu}\.){2,})(?=\p{L}{2})/gu, "$1 ").split(/\s+/)
    .filter((w) => w && !/^(?:\p{Lu}\.)+\p{Lu}?\.?$/u.test(w) && !NOISE.has(w.replace(/\./g, "").toUpperCase()));
  return words.join(" ") || raw;
}
function cleanVenue(raw, names) {
  if (!raw) return "";
  if (names.venues[raw] !== undefined) return names.venues[raw];
  const v = raw.replace(/Κλειστό Γυμναστήριο|ΚΛΕΙΣΤΟ ΓΥΜΝΑΣΤΗΡΙΟ|Δημοτικό Στάδιο|ΔΗΜΟΤΙΚΟ ΣΤΑΔΙΟ|ΓΗΠ\.|ΔΗΜ\.|Stadium/gu, " ")
    .replace(/["«»].*$/u, "").replace(/\s+/g, " ").trim();
  // «Κλειστό «Κατσιμήδειο» Τρικάλων» → «Κατσιμήδειο Τρικάλων» (όχι σκέτο «Κλειστό»).
  const q = /[«"]([^»"]+)[»"]\s*(.*)$/u.exec(raw);
  if (q && /^(?:Κλειστό|Γήπεδο|Στάδιο|Γυμναστήριο|Κολυμβητήριο)?$/iu.test(v)) {
    // «Γυμναστήριο «Ανδρέας Βαρίκας», Νέα Σμύρνη» → «Ανδρέας Βαρίκας, Νέα Σμύρνη»· αν δεν χωράει, μόνο το όνομα
    // (όχι κομμένη λέξη).
    const place = q[2].trim();
    const full = place ? `${q[1]}${place.startsWith(",") ? "" : " "}${place}` : q[1];
    return full.length <= 28 ? full : q[1].length <= 28 ? q[1] : "";
  }
  return v.length <= 24 ? v : "";
}
function cleanTv(raw, names) {
  if (!raw) return "";
  if (names.tv[raw] !== undefined) return names.tv[raw];
  return raw.split(" / ")[0].replace(/\s+HD$/i, "").trim();
}

// Ακαδημίες: «Ποδόσφαιρο Κ19», «Μπάσκετ Έφηβοι», «Βόλεϊ Κ18 Κοριτσιών» (από τα sections του matches.json).
export function academyLabels(sections = []) {
  const out = {};
  for (const s of sections) if (s.academy) out[s.key] = s.key === "football-b" ? s.name : `${s.sport} ${s.name}`;
  return out;
}

// Σήματα αντιπάλων που πέρασε ο διαχειριστής (#/academies/crests, api/admin.js, συλλογή crests), ανά άθλημα·
// ταιριάζουν με το όνομα όπως στη σελίδα (crestWords/crestKey του docs/index.html), ώστε να βγαίνουν και εδώ.
export function crestWords(name) {
  const t = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()
    .replace(/[ABEZHIKMNOPTYX]/g, (c) => "ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ"["ABEZHIKMNOPTYX".indexOf(c)]);
  return (t.match(/[Α-ΩA-Z0-9]+/g) || []).filter((w) => w.length > 1 && !["ΑΟ", "ΑΣ", "ΓΣ", "ΠΑΕ", "ΠΑΣ", "ΑΠΣ", "ΝΠΣ", "ΠΟΤ", "ΦΚ"].includes(w))
    .map((w) => w.slice(0, 6));
}
export const crestKey = (sport, name) => `${sport}|${crestWords(name).join(" ")}`;
export function savedCrests(list = []) {
  const out = {};
  for (const c of list || []) if (c && c.url) out[crestKey(c.sport, c.name)] = c.url;
  return out;
}

export function row(m, names) {
  const raw = m.paokHome ? m.away : m.home;
  const team = names.teams[`${m.section}:${raw}`] || {};
  const saved = names.crests && names.sports?.[m.section] ? names.crests[crestKey(names.sports[m.section], raw)] : "";
  const t = local(new Date(m.start));
  const r = {
    section: LABEL[m.section] || names.labels?.[m.section] || m.section,
    opponent: team.name || cleanTeam(raw),
    logo: team.logo ? path.join(HERE, "logos", team.logo) : saved || (m.paokHome ? m.awayLogo : m.homeLogo) || "",
    venue: m.venue ? cleanVenue(m.venue, names) : m.paokHome ? HOME_VENUE[m.section] || "" : "",
    tv: cleanTv(m.tv, names),
    home: m.paokHome,
    time: m.timeKnown ? t.time : "",
  };
  // Η διοργάνωση φαίνεται μόνο όταν δεν είναι το πρωτάθλημα (Ευρώπη, κύπελλο, φιλικό).
  if (/Euro|Cup|Κύπελλ|Champions|Conference|EHF|CEV|Φιλικ/i.test(m.competition)) r.competition = m.competition;
  const s = /^(\d+)-(\d+)$/.exec(m.score || "");
  if (s) {
    const [h, a] = [+s[1], +s[2]];
    r.us = m.paokHome ? h : a; r.them = m.paokHome ? a : h;
  }
  return r;
}

// Μία γραμμή ανά αγώνα (τμήμα, αντίπαλος, μέρα, ώρα, γήπεδο): με αυτές το social_remind.py βλέπει τι
// άλλαξε στο πρόγραμμα αφού ανέβηκε το post.
export function matchLine(m, names) {
  const r = row(m, names), t = local(new Date(m.start));
  return `${r.section}: ${r.home ? `ΠΑΟΚ – ${r.opponent}` : `${r.opponent} – ΠΑΟΚ`}, ${DAYS[weekday(t.day)].slice(0, 3)} ${ddmm(t.day)}` +
    `${m.timeKnown ? ` ${t.time}` : ""}${r.venue ? `, ${r.venue}` : ""}`;
}

// ---------------------------------------------------------------- το πλάνο

// Μπλοκ: «Σαββατοκύριακο» = η αγωνιστική (Παρασκευή–Δευτέρα), «εβδομάδα» = Τρίτη–Πέμπτη (ευρωπαϊκά,
// κύπελλα, εμβόλιμες). Ως τις 30.11.2026 η Παρασκευή ήταν στην εβδομάδα (Σάββατο–Δευτέρα το Σαββατοκύριακο).
const FRIDAY_WEEKEND_FROM = "2026-12-01";
export function blockKey(day) {
  const w = weekday(day);
  const fri = day >= FRIDAY_WEEKEND_FROM;
  if (w === 5 && fri) return { key: day, kind: "weekend" };
  if (w === 6) return { key: fri ? addDays(day, -1) : day, kind: "weekend" };
  if (w === 0) return { key: addDays(day, fri ? -2 : -1), kind: "weekend" };
  if (w === 1) return { key: addDays(day, fri ? -3 : -2), kind: "weekend" };
  return { key: addDays(day, 2 - w), kind: "midweek" };
}

export function plan(matches, today, { names = { teams: {}, venues: {}, tv: {} } } = {}) {
  // Και η χθεσινή μέρα: ό,τι δεν πρόλαβε να ανέβει (π.χ. το πρόγραμμα της Δευτέρας στις 22:00) κρατά τις
  // εικόνες του ως την επόμενη μέρα, αντί να σβηστούν τα μεσάνυχτα.
  const from = addDays(today, -2), to = addDays(today, 6);
  const byDay = new Map();
  for (const m of matches) {
    const { day } = local(new Date(m.start));
    if (day < addDays(today, -8) || day > addDays(today, 14)) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(m);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.start.localeCompare(b.start));
  const gameDays = [...byDay.keys()].sort();

  // Πότε τελειώνει ο τελευταίος αγώνας μιας μέρας (λεπτά από τα μεσάνυχτα), ή null.
  const dayEnd = (day) => {
    const list = byDay.get(day);
    if (!list) return null;
    return Math.max(...list.map((m) => minutes(local(new Date(m.start)).time) +
      (DURATION[m.section.split("-")[0]] || 110)));
  };

  const blocks = new Map();
  for (const day of gameDays) {
    const b = blockKey(day);
    if (!blocks.has(b.key)) blocks.set(b.key, { ...b, days: [] });
    blocks.get(b.key).days.push(day);
  }

  const items = [];
  const card = (kind, day, list) => {
    const rows = list.map((m) => row(m, names));
    const per = Math.ceil(rows.length / Math.ceil(rows.length / MAX_PER_CARD));
    const chunks = [];
    for (let i = 0; i < rows.length; i += per) chunks.push(rows.slice(i, i + per));
    return chunks.map((matches, i) => ({ kind, day: DAYS[weekday(day)], date: ddmm(day),
      file: `${day}${chunks.length > 1 ? `-${i + 1}` : ""}`, matches }));
  };

  // Λίγοι αγώνες σε πολλές μέρες: μία κάρτα για όλο το μπλοκ (με τη μέρα σε κάθε αγώνα), αντί για
  // κάρτες με έναν αγώνα η καθεμία.
  const COMBINE_UP_TO = 4;
  const blockCards = (kind, b, pick) => {
    const per = b.days.map((d) => [d, pick(byDay.get(d))]).filter(([, l]) => l.length);
    const total = per.reduce((n, [, l]) => n + l.length, 0);
    if (per.length < 2 || total > COMBINE_UP_TO) return per.flatMap(([d, l]) => card(kind, d, l));
    // Οι μέρες η μία κάτω από την άλλη, η καθεμία με τον τίτλο της (όπως στις κάρτες μίας μέρας).
    const first = per[0][0], last = per.at(-1)[0];
    const sections = per.map(([d, l]) => ({ day: DAYS[weekday(d)], date: ddmm(d), matches: l.map((m) => row(m, names)) }));
    return [{ kind, day: sections[0].day, date: sections[0].date, file: `${first}_${last}`, sections,
      matches: sections.flatMap((x) => x.matches) }];
  };

  // Αποτελέσματα: το ίδιο βράδυ, 30' μετά τον τελευταίο αγώνα, αν αυτός τελειώνει ως τις 21:00· αλλιώς
  // το επόμενο πρωί στις 08:30. Πρόγραμμα: το πρωί στις 09:00, της Τρίτης για την εβδομάδα και της πρώτης
  // μέρας με αγώνα για το Σαββατοκύριακο (Παρασκευή ή Σάββατο), μετά τα αποτελέσματα του προηγούμενου. Το
  // Σαββατοκύριακο ανεβαίνει από το προηγούμενο βράδυ, 30' μετά τα αποτελέσματα της εβδομάδας, όταν αυτά
  // βγαίνουν εκείνο το βράδυ.
  const resultsAt = (b) => {
    const last = b.days.at(-1), end = dayEnd(last);
    return end <= RESULTS_SAME_DAY ? [last, hhmm(roundUp(end + 30))] : [addDays(last, 1), "08:30"];
  };
  const scheduleAt = (b) => {
    const prev = [...blocks.values()].filter((x) => x.key < b.key).at(-1);
    const first = b.kind === "weekend" ? b.days[0] : b.key;
    if (b.kind === "weekend" && prev) {
      const [d, t] = resultsAt(prev);
      if (d === addDays(first, -1) && minutes(t) >= 12 * 60) return [d, hhmm(minutes(t) + 30)];
    }
    return [first, "09:00"];
  };

  for (const b of blocks.values()) {
    const first = b.days[0], last = b.days.at(-1);
    const all = b.days.flatMap((d) => byDay.get(d));
    const label = b.kind === "weekend" ? "του Σαββατοκύριακου" : "της εβδομάδας";
    const [pday, ptime] = scheduleAt(b);
    // Πρόγραμμα που έχει ήδη ανέβει (πριν από το πλάνο) αλλά το μπλοκ δεν έχει τελειώσει: μένει στο πλάνο ως
    // «posted», χωρίς εικόνες, για να φαίνονται οι αλλαγές (νέος αγώνας, άλλη ώρα) ως τον τελευταίο αγώνα.
    const posted = pday < from && pday >= addDays(today, -8) && last >= today;
    if ((pday >= from && pday <= to) || posted) {
      items.push({ type: "post", what: "schedule", block: b.key, track: `${b.kind}-${b.key}`, day: pday,
        ...(posted && { posted: true }),
        first: all[0].start,
        time: ptime,
        title: `Πρόγραμμα ${label}`, cards: blockCards("fixtures", b, (l) => l),
        until: all.at(-1).start, lines: all.map((m) => matchLine(m, names)),
        caption: scheduleCaption(b, all, byDay, names), games: all });
    }
    const [rday, rtime] = resultsAt(b);
    if (rday >= from && rday <= to) {
      const done = all.filter((m) => /^\d+-\d+$/.test(m.score || ""));
      const missing = all.filter((m) => !done.includes(m));
      items.push({ type: "post", what: "results", block: b.key, day: rday, time: rtime, title: `Αποτελέσματα ${label}`,
        ends: `${last}T${hhmm(Math.min(dayEnd(last), 23 * 60 + 59))}`,
        cards: blockCards("results", b, (l) => l.filter((m) => done.includes(m))),
        caption: done.length ? resultsCaption(b, done, names) : "", record: tally(done, names), games: done,
        missing: missing.map((m) => `${m.home} – ${m.away}`) });
    }
  }
  for (const day of gameDays) {
    if (day < from || day > to) continue;
    const list = byDay.get(day);
    const firstStart = minutes(local(new Date(list[0].start)).time);
    items.push({ type: "story", what: "today", day, time: firstStart < 10 * 60 ? "08:00" : "09:00",
      title: "Σήμερα παίζει", cards: card("fixtures", day, list).map((c) => ({ ...c, story: true })),
      note: `Sticker «Σύνδεσμος» → ${SITE}` });
    const done = list.filter((m) => /^\d+-\d+$/.test(m.score || ""));
    items.push({ type: "story", what: "dayResults", day, time: hhmm(roundUp(dayEnd(day) + 20)),
      title: "Αποτελέσματα ημέρας",
      cards: done.length ? card("results", day, done).map((c) => ({ ...c, story: true })) : [],
      missing: list.filter((m) => !done.includes(m)).map((m) => `${m.home} – ${m.away}`) });
  }

  const order = { post: 0, reel: 1, story: 2 };
  items.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || order[a.type] - order[b.type]);
  return { today, from, to, items };
}

// ---------------------------------------------------------------- ακαδημίες

// Ακαδημίες: μόνο το Σαββατοκύριακο (εκεί παίζουν σχεδόν όλες). Μπαίνουν ως κάρτες στο carousel του
// κανονικού προγράμματος/αποτελεσμάτων (mergeAcademy)· οι ώρες εδώ μετράνε μόνο όταν δεν υπάρχει κανονικό
// post: πρόγραμμα Σάββατο 09:00, αποτελέσματα όπως τα κανονικά (ίδιο βράδυ ως τις 21:00, αλλιώς 08:30).
// Αν αλλάξει κάτι αφού ανέβει το πρόγραμμα, το social_remind.py στέλνει ειδοποίηση (βλ. «lines»).
const SPORT_NAME = { football: "Ποδόσφαιρο", basketball: "Μπάσκετ", volley: "Βόλεϊ", waterpolo: "Πόλο", handball: "Χάντμπολ" };
const sportOf = (m) => m.section.split("-")[0];
// «21.11», «21–22.11», «30.11–01.12»
const span = (ds) => ds.length < 2 ? ddmm(ds[0]) : ds[0].slice(5, 7) === ds.at(-1).slice(5, 7)
  ? `${ds[0].slice(8, 10)}–${ddmm(ds.at(-1))}` : `${ddmm(ds[0])}–${ddmm(ds.at(-1))}`;
function teamLabel(m, names) {
  if (m.section === "football-b") return "Β' Ομάδα";
  return (names.labels?.[m.section] || m.section).replace(/^(Ποδόσφαιρο|Μπάσκετ|Βόλεϊ|Πόλο|Χάντμπολ) /, "");
}

// Μία κάρτα ανά άθλημα (ποδόσφαιρο, μπάσκετ, βόλεϊ) και από κάτω οι μέρες, για να μη μοιάζει με το
// κανονικό πρόγραμμα (εκεί μία κάρτα ανά μέρα). Στις γραμμές μόνο η ομάδα («Κ19», «Κ15 Κοριτσιών»).
const ACAD_SPORT = { football: 0, basketball: 1, volley: 2, waterpolo: 3, handball: 4 };
function academyCards(kind, days, byDay, pick, names, tag = "") {
  const SPORT = ACAD_SPORT;
  const out = [];
  const sports = [...new Set(days.flatMap((d) => pick(byDay.get(d))).map(sportOf))]
    .sort((a, b) => (SPORT[a] ?? 9) - (SPORT[b] ?? 9));
  for (const sport of sports) {
    const rows = days.flatMap((day) => pick(byDay.get(day)).filter((m) => sportOf(m) === sport)
      .map((m) => ({ day, r: { ...row(m, names), section: teamLabel(m, names) } })));
    // Ισομοιρασμένα (13 αγώνες → 5+4+4, όχι 6+6+1), για να μη μένει κάρτα με έναν αγώνα.
    const per = Math.ceil(rows.length / Math.ceil(rows.length / MAX_PER_CARD));
    const chunks = [];
    for (let i = 0; i < rows.length; i += per) chunks.push(rows.slice(i, i + per));
    chunks.forEach((ch, i) => {
      const ds = [...new Set(ch.map((x) => x.day))];
      out.push({ kind, academy: true, sport, kick: kind === "results" ? "ΥΠΟΔΟΜΕΣ · ΑΠΟΤΕΛΕΣΜΑΤΑ" : "ΥΠΟΔΟΜΕΣ · ΠΡΟΓΡΑΜΜΑ",
        day: SPORT_NAME[sport] || sport, date: span(ds),
        file: `akadimies-${tag}${days[0]}-${sport}${chunks.length > 1 ? `-${i + 1}` : ""}`,
        sections: ds.map((d) => ({ day: DAYS[weekday(d)], date: ddmm(d), matches: ch.filter((x) => x.day === d).map((x) => x.r) })),
        matches: ch.map((x) => x.r) });
    });
  }
  return out;
}

// Stories ακαδημιών, χωριστά από των κανονικών τμημάτων: «Σήμερα παίζουν οι ακαδημίες» το πρωί κάθε μέρας
// με αγώνα ακαδημιών (10' μετά το «Σήμερα παίζει», ή στην ίδια ώρα όταν δεν παίζει κανονικό τμήμα) και
// «Αποτελέσματα ημέρας ακαδημιών» 20' μετά τον τελευταίο τους αγώνα. Μία κάρτα ανά άθλημα, όπως στα post.
export function academyStories(matches, today, { names = { teams: {}, venues: {}, tv: {} }, mainDays = new Set() } = {}) {
  const from = addDays(today, -2), to = addDays(today, 6);
  const byDay = new Map();
  for (const m of matches) {
    const { day } = local(new Date(m.start));
    if (day < from || day > to) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(m);
  }
  const items = [];
  for (const day of [...byDay.keys()].sort()) {
    const list = byDay.get(day).sort((a, b) => (ACAD_SPORT[sportOf(a)] ?? 9) - (ACAD_SPORT[sportOf(b)] ?? 9) || a.start.localeCompare(b.start));
    const starts = list.map((m) => minutes(local(new Date(m.start)).time));
    const base = Math.min(...starts) < 10 * 60 ? "08:00" : "09:00";
    items.push({ type: "story", what: "academyToday", academy: true, day, time: mainDays.has(day) ? hhmm(minutes(base) + 10) : base,
      title: "Σήμερα παίζουν οι υποδομές",
      cards: academyCards("fixtures", [day], byDay, (l) => l, names, "story-").map((c) => ({ ...c, story: true })),
      note: `Sticker «Σύνδεσμος» → ${SITE}` });
    const end = Math.max(...list.map((m) => minutes(local(new Date(m.start)).time) + (DURATION[sportOf(m)] || 110)));
    const done = list.filter((m) => /^\d+-\d+$/.test(m.score || ""));
    items.push({ type: "story", what: "academyDayResults", academy: true, day, time: hhmm(Math.min(roundUp(end + 20), 23 * 60 + 59)),
      title: "Αποτελέσματα ημέρας υποδομών",
      cards: done.length ? academyCards("results", [day], byDay, (l) => l.filter((m) => done.includes(m)), names, "story-")
        .map((c) => ({ ...c, story: true })) : [],
      missing: list.filter((m) => !done.includes(m)).map((m) => `${m.home} – ${m.away}`) });
  }
  return items;
}

// Τα stories των ακαδημιών μέσα στα κανονικά («Σήμερα παίζει», «Αποτελέσματα ημέρας»), ως επιπλέον κάρτες
// στο τέλος. Μέρα χωρίς κανονικό αγώνα: το story των ακαδημιών μόνο του, με τον ίδιο τίτλο. Τα αποτελέσματα
// ανεβαίνουν όταν έχουν τελειώσει και οι δύο (η πιο αργή ώρα).
export function mergeStories(items, stories) {
  const out = [...items];
  for (const a of stories) {
    const what = a.what === "academyToday" ? "today" : "dayResults";
    const host = out.find((i) => i.type === "story" && i.what === what && i.day === a.day && !i.academy);
    if (!host) {
      out.push({ ...a, what, title: what === "today" ? "Σήμερα παίζει" : "Αποτελέσματα ημέρας" });
      continue;
    }
    host.cards = [...host.cards, ...a.cards];
    host.academyCards = a.cards.length;
    if (what === "dayResults") {
      if (a.time > host.time) host.time = a.time;
      host.missing = [...(host.missing || []), ...(a.missing || [])];
    }
  }
  return out;
}

// Από αυτή την εβδομάδα οι ακαδημίες μπαίνουν και στο πρόγραμμα της εβδομάδας (όχι μόνο του Σαββατοκύριακου)·
// στα αποτελέσματα μπαίνουν πάντα. Όχι νωρίτερα: το πρόγραμμα της 15/12 έχει ήδη ανέβει και νέες γραμμές θα έβγαζαν
// «Αλλαγή προγράμματος».
export const ACADEMY_MIDWEEK_FROM = "2026-12-22";

export function academyPlan(matches, today, { names = { teams: {}, venues: {}, tv: {} } } = {}) {
  const from = addDays(today, -2), to = addDays(today, 6);
  const byDay = new Map();
  for (const m of matches) {
    const { day } = local(new Date(m.start));
    const b = blockKey(day);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(m);
  }
  // Ανά μέρα: πρώτα ποδόσφαιρο, μετά μπάσκετ, βόλεϊ· μέσα στο άθλημα με την ώρα.
  const SPORT = ACAD_SPORT;
  for (const list of byDay.values()) list.sort((a, b) => (SPORT[a.section.split("-")[0]] ?? 9) -
    (SPORT[b.section.split("-")[0]] ?? 9) || a.start.localeCompare(b.start));
  const blocks = new Map();
  for (const day of [...byDay.keys()].sort()) {
    const k = blockKey(day).key;
    if (!blocks.has(k)) blocks.set(k, []);
    blocks.get(k).push(day);
  }
  const cards = (kind, days, pick) => academyCards(kind, days, byDay, pick, names);
  const items = [];
  for (const [key, days] of blocks) {
    const first = days[0], last = days.at(-1);
    const all = days.flatMap((d) => byDay.get(d));
    // Όπως το κανονικό πρόγραμμα: 09:00 της πρώτης μέρας (μέσα στο carousel του κανονικού, όταν υπάρχει).
    const pday = first;
    const posted = pday < from && last >= today;   // όπως στο plan(): ανέβηκε, παρακολουθούμε τις αλλαγές
    const midweekOld = blockKey(first).kind !== "weekend" && key < ACADEMY_MIDWEEK_FROM;
    if (!midweekOld && ((pday >= from && pday <= to) || posted)) {
      items.push({ type: "post", what: "academySchedule", block: key, track: `academy-${key}`, day: pday, time: "09:00",
        ...(posted && { posted: true }),
        first: all.map((m) => m.start).sort()[0],
        title: "Πρόγραμμα υποδομών", cards: cards("fixtures", days, (l) => l),
        until: all.map((m) => m.start).sort().at(-1), lines: all.map((m) => matchLine(m, names)),
        caption: academyCaption("schedule", all), games: all });
    }
    const endMin = Math.max(...byDay.get(last).map((m) => minutes(local(new Date(m.start)).time) + (DURATION[m.section.split("-")[0]] || 110)));
    const [rday, rtime] = endMin <= RESULTS_SAME_DAY ? [last, hhmm(roundUp(endMin + 30))] : [addDays(last, 1), "08:30"];
    if (rday >= from && rday <= to) {
      const done = all.filter((m) => /^\d+-\d+$/.test(m.score || ""));
      items.push({ type: "post", what: "academyResults", block: key, day: rday, time: rtime, title: "Αποτελέσματα υποδομών",
        ends: `${last}T${hhmm(Math.min(endMin, 23 * 60 + 59))}`,
        cards: cards("results", days, (l) => l.filter((m) => done.includes(m))),
        caption: done.length ? academyCaption("results", done, names) : "", record: tally(done, names), games: done,
        missing: all.filter((m) => !done.includes(m)).map((m) => `${m.home} – ${m.away}`) });
    }
  }
  return items;
}

// Οι ακαδημίες μπαίνουν ως επιπλέον κάρτες στο carousel του Σαββατοκύριακου (εξώφυλλο το κανονικό), ώστε
// στο grid να εναλλάσσονται πάντα ⬛ πρόγραμμα και ⬜ αποτελέσματα (σκακιέρα). Μόνο Σαββατοκύριακο χωρίς
// κανονικό post έχει δικό του post ακαδημιών, που τότε μετρά ως το πρόγραμμα/αποτελέσματα του μπλοκ.
// Τα σκορ των ακαδημιών που αργούν δεν κρατάνε πίσω το post (μπαίνουν όσα έχουν έρθει).
export function mergeAcademy(items, acad) {
  const out = [...items];
  for (const a of acad) {
    const what = a.what === "academySchedule" ? "schedule" : "results";
    const host = out.find((i) => i.type === "post" && i.what === what && i.block === a.block);
    if (!host) { out.push({ ...a, what, academy: true }); continue; }
    host.cards = [...host.cards, ...a.cards];
    host.games = [...(host.games || []), ...(a.games || [])];
    host.academyCards = a.cards.length;
    if (what === "schedule") {
      host.lines = [...(host.lines || []), ...a.lines];
      host.until = [host.until, a.until].sort().at(-1);
      host.caption = host.caption.replace(/\n\n(Ώρες)/, `\nΣτο carousel και οι ${a.lines.length} αγώνες των υποδομών 👶⚪️⚫️\n\n$1`);
    } else {
      host.ends = [host.ends, a.ends].sort().at(-1);
      // Συνολικό απολογισμό (ομάδες + ακαδημίες) και από κάτω χωριστά.
      if (a.cards.length && host.record?.n) {
        const sum = { w: host.record.w + a.record.w, l: host.record.l + a.record.l, d: host.record.d + a.record.d, n: host.record.n + a.record.n };
        host.caption = host.caption.replace(/^(.*)\n.*\n\n(Όλα τα σκορ)/,
          `$1\nΣυνολικά ${recordText(sum)}:\n▪️ Πρώτες ομάδες: ${recordText(host.record)}\n▪️ Υποδομές: ${recordText(a.record)}\n` +
          `Μπράβο σε όλα τα παιδιά! 👏\n\n$2`);
      } else if (a.cards.length) host.caption = (host.caption || a.caption).replace(/\n\n(Όλα τα σκορ)/, "\nΣτο carousel και τα αποτελέσματα των υποδομών 👏\n\n$1");
      if (a.missing?.length) host.note = `Ακαδημίες χωρίς σκορ ακόμα: ${a.missing.length}`;
    }
  }
  return out;
}

const at = (it) => `${it.day}T${it.time}`;
const plus = (day, time, m) => { const t = minutes(time) + m;
  return t >= 24 * 60 ? [addDays(day, 1), hhmm(t - 24 * 60)] : t < 0 ? [addDays(day, -1), hhmm(t + 24 * 60)] : [day, hhmm(t)]; };

// Σκακιέρα στο grid: τα post πρέπει να εναλλάσσονται ⬛ πρόγραμμα / ⬜ αποτελέσματα. Όταν δύο ίδια πέφτουν
// στη σειρά, φέρνουμε νωρίτερα το επόμενο post του άλλου χρώματος: αποτελέσματα αμέσως μόλις τελειώσει το μπλοκ
// τους (και το πρόγραμμα 30' μετά, με «after» για να μην έρθει η υπενθύμιση πριν από αυτά), πρόγραμμα αμέσως
// μετά τα αποτελέσματα. Αλλιώς σημείωση «δύο ίδια στη σειρά».
export function gridOrder(items, before = null) {
  // before: το τελευταίο post που έχει ήδη ανέβει ({day, time, what}), για να συνεχίσει η εναλλαγή.
  const lead = before && { ...before, type: "post", lead: true };
  // Τα ενδιάμεσα (addPairs) μετρούν με το χρώμα τους και δεν μετακινούνται.
  for (const i of items) if (i.extra) { i.what = i.grid === "⬛" ? "schedule" : "results"; i.pin = true; }
  // Το Reel μετρά στο grid με το χρώμα του εξωφύλλου του (what), αλλά δεν μετακινείται.
  const posts = () => [...(lead ? [lead] : []), ...items.filter((i) => (i.type === "post" || i.type === "reel") && (!i.posted || i.pinDone))]
    .sort((a, b) => at(a).localeCompare(at(b)));
  for (let guard = 0; guard < 10; guard++) {
    const ps = posts();
    const i = ps.findIndex((p, k) => k > 0 && p.what === ps[k - 1].what);
    if (i < 0) break;
    const cur = ps[i], prev = ps[i - 1];
    if (cur.lead || cur.type === "reel" || cur.pin || cur.pinDone) { if (!cur.lead) cur.note = [cur.note, "⚠️ Δύο ίδια χρώματα στη σειρά στο grid"].filter(Boolean).join(" · "); break; }
    const j = ps.findIndex((p, k) => k > i && p.what !== cur.what && p.type !== "reel" && !p.pin && !p.pinDone);
    const other = j > 0 ? ps[j] : null;
    let fixed = false;
    if (other && cur.what === "schedule" && other.ends && other.ends <= at(cur)) {
      [other.day, other.time] = [cur.day, cur.time];
      [cur.day, cur.time] = plus(cur.day, cur.time, 30);
      cur.after = `${other.day}-${other.time.replace(":", "")}-${other.what}`;
      fixed = true;
    } else if (other && cur.what === "results") {
      const [d, t] = plus(prev.day, prev.time, 30);
      if (`${d}T${t}` < at(cur)) {
        [other.day, other.time] = [d, t];
        other.after = `${prev.day}-${prev.time.replace(":", "")}-${prev.what}`;
        fixed = true;
      }
    }
    if (!fixed) { cur.note = [cur.note, "⚠️ Δύο ίδια χρώματα στη σειρά στο grid"].filter(Boolean).join(" · "); break; }
  }
  for (const p of items) {
    delete p.pinDone;
    if (p.extra) { p.what = "extra"; delete p.pin; continue; }
    if (p.type === "post" || (p.type === "reel" && p.what)) p.grid = p.what === "schedule" ? "⬛" : "⬜";
  }
  return items;
}

// Ενδιάμεσα: κάθε εβδομάδα ένα ζευγάρι Reel + post με θέμα, σε διαφορετικές μέρες, στο κενό ανάμεσα σε
// δύο post διαφορετικού χρώματος, ώστε να κρατά η σκακιέρα (μετά από ⬛ πρώτα ⬜ και μετά ⬛, μετά από ⬜
// ανάποδα). Κανονικά Τετάρτη–Πέμπτη, ανάμεσα στο ⬛ πρόγραμμα και τα ⬜ αποτελέσματα της εβδομάδας· όταν η
// εβδομάδα κλείνει νωρίς, Πέμπτη–Παρασκευή μετά τα αποτελέσματα. Το Reel είναι ⬛ τις ζυγές εβδομάδες
// (από 30.11· το Reel της 23.11 ήταν ⬜) και ⬜ τις μονές, ανεξάρτητα από το θέμα του post.
export const THEMES = [
  ["Πού θα τους δεις", "Τα κανάλια όλων των αγώνων του Σαββατοκύριακου.",
    "Όλα τα ματς του Σαββατοκύριακου και πού θα τα δεις 📺"],
  ["Φόρμα", "Τα τελευταία 5 αποτελέσματα κάθε τμήματος (Ν-Ι-Η).",
    "Η φόρμα του ΠΑΟΚ σε όλα τα τμήματα 📈"],
  ["Το ματς της εβδομάδας", "Ο μεγάλος αγώνας της εβδομάδας: αντίπαλος, ώρα, κανάλι, γήπεδο.",
    "Το ματς της εβδομάδας 🔥"],
  ["Σκόρερ", "Οι πρώτοι σκόρερ κάθε τμήματος.",
    "Οι σκόρερ του ΠΑΟΚ σε όλα τα τμήματα ⚽🏀🤾"],
  ["Σαν σήμερα", "Ένας τίτλος ή ένας αγώνας από το αρχείο των σεζόν.",
    "Σαν σήμερα στην ιστορία του ΠΑΟΚ 🏆"],
  // Οι βαθμολογίες ανέβηκαν ήδη στις 30.11 (χειροκίνητο post στο grid.json), γι' αυτό είναι τελευταίες.
  ["Βαθμολογίες", "Οι βαθμολογίες όλων των τμημάτων που παίζουν σε πρωτάθλημα: εξώφυλλο με τη θέση του ΠΑΟΚ και μία κάρτα ανά τμήμα (βγαίνουν αυτόματα).",
    "Πού βρίσκεται ο ΠΑΟΚ σε κάθε άθλημα; 📊"],
];
const MONTHLY = ["Ο μήνας του ΠΑΟΚ", "Απολογισμός του μήνα που πέρασε: νίκες, ισοπαλίες, ήττες σε όλα τα τμήματα.",
  "Ο μήνας του ΠΑΟΚ σε όλα τα τμήματα 🗓️"];
const PAIR_EPOCH = "2026-11-30";   // Δευτέρα· εβδομάδα 0
const weekOf = (day) => Math.floor((new Date(`${day}T12:00:00Z`) - new Date(`${PAIR_EPOCH}T12:00:00Z`)) / (7 * 864e5));
const monday = (day) => addDays(day, -((weekday(day) + 6) % 7));
// Η πρώτη εβδομάδα του μήνα (η Δευτέρα της πέφτει 1–7) έχει απολογισμό· το θέμα της πάει στην επόμενη.
const isMonthly = (mon) => +mon.slice(8, 10) <= 7;
export function themeOf(mon) {
  if (isMonthly(mon)) return MONTHLY;
  let n = 0;
  for (let d = PAIR_EPOCH; d < mon; d = addDays(d, 7)) if (!isMonthly(d)) n++;
  return THEMES[((n % THEMES.length) + THEMES.length) % THEMES.length];
}

export function addPairs(items, lead, { today, to, now, gameDays = new Set(), prev = [], keptOnly = false } = {}) {
  const color = (i) => i.grid || (i.what === "schedule" ? "⬛" : "⬜");
  const other = (c) => c === "⬛" ? "⬜" : "⬛";
  const slot = (d) => [d, gameDays.has(d) ? "13:00" : "19:00"];
  const out = [];
  for (let mon = monday(today); mon <= to; mon = addDays(mon, 7)) {
    const wk = weekOf(mon);
    const reelColor = wk % 2 === 0 ? "⬛" : "⬜";
    const [title, how, line] = themeOf(mon);
    const [rTitle, rHow, rCap] = REELS[((wk % REELS.length) + REELS.length) % REELS.length];
    const make = (day, time, c) => c === reelColor
      ? { type: "reel", what: "extra", extra: true, week: mon, day, time, grid: c, title: rTitle, how: rHow,
        caption: `${rCap}\n\nΔωρεάν στο ${SITE} (link στο bio)\n\n${TAGS}`, cards: [] }
      : { type: "post", what: "extra", extra: true, week: mon, day, time, grid: c, title, how,
        caption: `${line}\n\nΌλα σε μία εφαρμογή: ${SITE} (link στο bio)\n\n${TAGS}`, cards: [] };
    // Ό,τι αποφασίστηκε σε προηγούμενο τρέξιμο μένει ίδιο (για να μην αλλάξει μέρα ή χρώμα στη μέση).
    const old = prev.filter((i) => i.extra && i.week === mon);
    if (old.length === 2) {
      for (const o of old) out.push({ ...make(o.day, o.time, o.grid), ...(`${o.day}T${o.time}` <= now && { posted: true }) });
      continue;
    }
    // Αποφασίζουμε μόνο όταν όλη η εβδομάδα (ως την Παρασκευή) είναι μέσα στο πλάνο, για να φαίνονται τα
    // αποτελέσματα της εβδομάδας πριν διαλέξουμε μέρες.
    if (keptOnly || addDays(mon, 4) > to) continue;
    const seq = [...(lead ? [lead] : []), ...items.filter((i) => (i.type === "post" || i.type === "reel") && !i.posted)]
      .map((i) => ({ at: at(i), c: color(i) })).sort((a, b) => a.at.localeCompare(b.at));
    const cands = [[2, 3], [3, 4], [2, 4], [1, 3], [1, 2]].map(([a, b]) => [slot(addDays(mon, a)), slot(addDays(mon, b))]);
    for (const [[d1, t1], [d2, t2]] of cands) {
      const s1 = `${d1}T${t1}`, s2 = `${d2}T${t2}`;
      if (d1 < today || s1 <= now || d2 > to) continue;
      if (seq.some((x) => x.at > s1 && x.at < s2)) continue;
      const P = seq.filter((x) => x.at <= s1).at(-1), N = seq.find((x) => x.at >= s2);
      if (P && N && P.c === N.c) continue;
      const c1 = P ? other(P.c) : N ? N.c : "⬛";
      out.push(make(d1, t1, c1), make(d2, t2, other(c1)));
      break;
    }
  }
  for (const e of out) if (e.type === "reel") e.note = `Εξώφυλλο ${e.grid === "⬛" ? "⬛ σκούρο" : "⬜ ανοιχτό"}, για να κρατήσει η σκακιέρα στο grid.`;
    else e.note = `${e.grid === "⬛" ? "⬛ Σκούρο" : "⬜ Ανοιχτό"} σχέδιο. Η εικόνα δεν βγαίνει ακόμα αυτόματα.`;
  return out;
}

// Αλλαγές μετά την ανάρτηση του προγράμματος: νέος αγώνας (π.χ. αναβληθείς που ανακοινώθηκε την
// τελευταία στιγμή), άλλη ώρα/μέρα/γήπεδο ή αγώνας που βγήκε. Οι γραμμές του προγράμματος όπως ήταν όταν
// ανέβηκε («sentLines») κρατιούνται από το προηγούμενο plan.json· για κάθε διαφορά βγαίνει story
// «Αλλαγή προγράμματος» με τους αγώνες που μπήκαν ή άλλαξαν (όχι post, για να μη χαλάσει η σκακιέρα).
// now: «YYYY-MM-DDTHH:MM» ώρα Ελλάδας.
export function changeStories(items, prev = [], now, matches = [], names = { teams: {}, venues: {}, tv: {} }) {
  const out = [];
  const nowDate = new Date(`${now}:00${offset(now)}`);
  const byLine = new Map(matches.map((m) => [matchLine(m, names), m]));
  for (const it of items) {
    if (it.type !== "post" || it.what !== "schedule" || !it.track || !it.lines) continue;
    const old = prev.find((p) => p.type === "post" && p.what === "schedule" && p.track === it.track);
    // Ανέβηκε; Όταν έχει περάσει η ώρα του και η υπενθύμιση δεν περιμένει κάτι άλλο (τα σκορ του, ή τα
    // αποτελέσματα που πρέπει να μπουν πρώτα στο grid, «after»). Από εκεί κρατάμε τις γραμμές του.
    const dep = it.after && items.find((x) => `${x.day}-${x.time.replace(":", "")}-${x.what}` === it.after);
    const up = it.posted || (at(it) <= now && !it.missing?.length && !dep?.missing?.length);
    if (!up && !old?.sentLines) continue;
    it.sentLines = old?.sentLines || it.lines;
    if (!it.until || new Date(it.until) <= nowDate) continue;
    const added = it.lines.filter((l) => !it.sentLines.includes(l));
    const gone = it.sentLines.filter((l) => !it.lines.includes(l));
    if (!added.length && !gone.length) continue;
    const sig = crypto.createHash("sha1").update(JSON.stringify([added, gone])).digest("hex").slice(0, 8);
    const was = prev.find((p) => p.what === "change" && p.track === it.track && p.sig === sig);
    const [day, time] = was ? [was.day, was.time] : now.split("T");
    const ms = added.map((l) => byLine.get(l)).filter(Boolean).sort((a, b) => a.start.localeCompare(b.start));
    const days = [...new Set(ms.map((m) => local(new Date(m.start)).day))];
    const cards = days.flatMap((d) => {
      const rows = ms.filter((m) => local(new Date(m.start)).day === d).map((m) => row(m, names));
      const chunks = [];
      for (let i = 0; i < rows.length; i += MAX_PER_CARD) chunks.push(rows.slice(i, i + MAX_PER_CARD));
      return chunks.map((matches, i) => ({ kind: "fixtures", story: true, kick: "ΑΛΛΑΓΗ ΠΡΟΓΡΑΜΜΑΤΟΣ",
        day: DAYS[weekday(d)], date: ddmm(d), file: `allagi-${sig}-${d}${chunks.length > 1 ? `-${i + 1}` : ""}`, matches }));
    });
    // Ίδιος αγώνας με άλλη ώρα: «Άλλαξε», αλλιώς «Νέος» / «Βγήκε».
    const what = (l) => l.split(",")[0];
    const changed = added.filter((l) => gone.some((g) => what(g) === what(l)));
    const parts = [...changed.map((l) => `Άλλαξε: ${l}`),
      ...added.filter((l) => !changed.includes(l)).map((l) => `Νέος: ${l}`),
      ...gone.filter((g) => !added.some((l) => what(l) === what(g))).map((g) => `Βγήκε: ${g}`)];
    out.push({ type: "story", what: "change", track: it.track, sig, day, time, title: "Αλλαγή προγράμματος",
      cards, added, gone,
      note: `${parts.join(" · ")} · Sticker «Σύνδεσμος» → ${SITE}. Αν θέλεις, πρόσθεσε και στο post τη νέα εικόνα (επεξεργασία carousel).` });
  }
  return out;
}
// Η διαφορά ώρας της Ελλάδας μια συγκεκριμένη ώρα («+02:00» ή «+03:00»).
function offset(t) {
  const d = new Date(`${t}:00Z`);
  const l = local(d);
  const diff = (new Date(`${l.day}T${l.time}:00Z`) - d) / 36e5;
  return `+0${diff}:00`;
}

function academyCaption(what, list, names) {
  const sports = new Set(list.map((m) => m.section.split("-")[0]));
  const n = list.length;
  const tail = "\n\nΤο παιδί σου παίζει στις ακαδημίες του ΠΑΟΚ; Βάλε τους αγώνες της ομάδας του στο ημερολόγιο " +
    `του κινητού, με ειδοποιήσεις και βαθμολογία: ${SITE} → Ακαδημίες (link στο bio)\n\n#ΠΑΟΚ #PAOK #PAOKAcademy #PAOKalendar`;
  if (what === "schedule") {
    return `Οι ακαδημίες του ΠΑΟΚ το Σαββατοκύριακο ⚪️⚫️\n${n} ${n === 1 ? "αγώνας" : "αγώνες"}` +
      `${sports.size > 1 ? ` σε ${sports.size} αθλήματα` : ""}, από την Β' ομάδα ως τα μικρά τμήματα.${tail}`;
  }
  const rows = list.map((m) => row(m, names));
  const w = rows.filter((r) => r.us > r.them).length;
  return `Τα αποτελέσματα των υποδομών ⚪️⚫️\n${w} ${w === 1 ? "νίκη" : "νίκες"} σε ${n} ${n === 1 ? "αγώνα" : "αγώνες"}. ` +
    `Μπράβο σε όλα τα παιδιά! 👏${tail}`;
}

function scheduleCaption(b, all, byDay, names) {
  const sports = new Set(all.map((m) => m.section.replace("-women", "")));
  const head = b.kind === "weekend" ? "Το Σαββατοκύριακο του ΠΑΟΚ σε όλα τα τμήματα ⚪️⚫️" : "Η εβδομάδα του ΠΑΟΚ σε όλα τα τμήματα ⚪️⚫️";
  const span = b.days.length > 1 ? `από ${DAYS_ACC[weekday(b.days[0])].replace(/^(την|τη|το) /, "")} ως ${DAYS_ACC[weekday(b.days.at(-1))].replace(/^(την|τη|το) /, "")}` : DAYS_ACC[weekday(b.days[0])];
  const n = all.length;
  let line = `${n} ${n === 1 ? "αγώνας" : "αγώνες"}${sports.size > 1 ? ` σε ${sports.size} αθλήματα` : ""}, ${span}`;
  const big = all.find((m) => m.section === "football") || all.find((m) => m.section === "basketball");
  if (big && n > 1) {
    const d = local(new Date(big.start));
    const r = niceRow(row(big, names));
    const pair = big.paokHome ? `ΠΑΟΚ–${r.opponent}` : `${r.opponent}–ΠΑΟΚ`;
    line += `, με το ${pair} ${DAYS_ACC[weekday(d.day)]}${big.timeKnown ? ` στις ${d.time}` : ""}`;
  }
  return `${head}\n${line}.\n\nΏρες, κανάλια και ειδοποιήσεις για κάθε αγώνα: ${SITE} (link στο bio)\n\n${TAGS}`;
}

// ---------------------------------------------------------------- πανόραμα και λεζάντες
// Πρόγραμμα/αποτελέσματα με 3+ κάρτες: πρώτη κάρτα το πανόραμα (όλες οι μέρες, μία γραμμή η καθεμία) και
// λεζάντα ανά μέρα. Με 1–2 κάρτες: χωρίς πανόραμα, η λεζάντα γράφει κάθε αγώνα. Κανένας αγώνας δεν
// ξεχωρίζει (15/12/2026). Ομάδες και ακαδημίες μαζί, όπως στο carousel.
export const PANORAMA_FROM = 3;
const SPORT_EMOJI = { football: "⚽", basketball: "🏀", volley: "🏐", handball: "🤾", waterpolo: "🤽", futsal: "🥅" };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const isAcad = (m, names) => !!names.sports?.[m.section];

// Λεζάντα κάθε κάρτας, για το Facebook (εκεί κάθε φωτογραφία ενός post έχει τη δική της περιγραφή· στο
// Instagram μένει μία λεζάντα για όλο το carousel).
const LABEL_EMOJI = [[/^Ποδόσφαιρο/, "⚽"], [/^Μπάσκετ/, "🏀"], [/^Βόλεϊ/, "🏐"], [/^Χάντμπολ/, "🤾"], [/^Πόλο/, "🤽"], [/^Φούτσαλ/, "🥅"]];
function cardCaption(c, results) {
  const emo = (r) => c.sport ? SPORT_EMOJI[c.sport] || "" : (LABEL_EMOJI.find(([re]) => re.test(r.section)) || [, "▪️"])[1];
  const line = (r0) => {
    const r = niceRow(r0);
    const pair = results ? (r.home ? `ΠΑΟΚ ${r.us}-${r.them} ${r.opponent}` : `${r.opponent} ${r.them}-${r.us} ΠΑΟΚ`)
      : r.home ? `ΠΑΟΚ – ${r.opponent}` : `${r.opponent} – ΠΑΟΚ`;
    const mark = results ? ` ${r.us > r.them ? "✅" : r.us < r.them ? "❌" : "➖"}` : "";
    const more = results ? "" : `${r.time ? `, ${r.time}` : ", ώρα αναμένεται"}${r.venue ? `, ${r.venue}` : ""}${r.tv ? ` (${r.tv})` : ""}`;
    return `${emo(r)} ${r.section}: ${pair}${more}${mark}`;
  };
  const secs = (c.sections || [{ day: c.day, date: c.date, matches: c.matches }]).filter((x) => x.matches?.length);
  if (!secs.length) return "";
  const head = c.academy ? `Υποδομές · ${c.day} ${results ? "· αποτελέσματα " : ""}⚪️⚫️` :
    secs.length > 1 ? `${results ? "Αποτελέσματα " : ""}${secs.map((x) => `${x.day} ${x.date}`).join(" · ")} ⚪️⚫️` :
      `${results ? "Αποτελέσματα · " : ""}${c.day} ${c.date} ⚪️⚫️`;
  const body = c.academy || secs.length > 1
    ? secs.map((x) => [`📅 ${x.day} ${x.date}`, ...x.matches.map(line)].join("\n")).join("\n\n")
    : secs[0].matches.map(line).join("\n");
  return `${head}\n\n${body}\n\n${results ? "Όλα τα σκορ" : "Ώρες και ειδοποιήσεις"}: ${SITE}`;
}

function gameLine(m, names, results) {
  const r = niceRow(row(m, names)), t = local(new Date(m.start));
  const who = isAcad(m, names) ? `${SPORT_NAME[sportOf(m)] || ""} ${teamLabel(m, names)}`.trim() : r.section;
  const pair = results ? (r.home ? `ΠΑΟΚ ${r.us}-${r.them} ${r.opponent}` : `${r.opponent} ${r.them}-${r.us} ΠΑΟΚ`)
    : r.home ? `ΠΑΟΚ – ${r.opponent}` : `${r.opponent} – ΠΑΟΚ`;
  const mark = results ? ` ${r.us > r.them ? "✅" : r.us < r.them ? "❌" : "➖"}` : "";
  const when = results ? "" : `, ${DAYS[weekday(t.day)]}${m.timeKnown ? ` ${t.time}` : ""}${r.venue ? `, ${r.venue}` : ""}${r.tv ? ` (${r.tv})` : ""}`;
  return `${SPORT_EMOJI[sportOf(m)] || "▪️"} ${who}: ${pair}${when}${mark}`;
}

export function panorama(it, names) {
  const games = it.games;
  delete it.games;
  if (!games || it.type !== "post" || it.extra || (it.what !== "schedule" && it.what !== "results")) return;
  const results = it.what === "results";
  if (!games.length) return;
  const sorted = [...games].sort((a, b) => a.start.localeCompare(b.start));
  const kind = blockKey(local(new Date(sorted[0].start)).day).kind;
  const label = kind === "weekend" ? "του Σαββατοκύριακου" : "της εβδομάδας";
  const main = sorted.filter((m) => !isAcad(m, names)), acad = sorted.filter((m) => isAcad(m, names));
  const days = [...new Set(sorted.map((m) => local(new Date(m.start)).day))].sort();
  const big = (it.cards?.length || 0) >= PANORAMA_FROM;
  const lines = [results ? `Τα αποτελέσματα ${label} ⚪️⚫️` :
    `${kind === "weekend" ? "Το Σαββατοκύριακο" : "Η εβδομάδα"} του ΠΑΟΚ σε όλα τα τμήματα ⚪️⚫️`];
  if (results) {
    lines.push(main.length && acad.length
      ? `Συνολικά ${recordText(tally(sorted, names))}:\n▪️ Πρώτες ομάδες: ${recordText(tally(main, names))}\n▪️ Υποδομές: ${recordText(tally(acad, names))}`
      : `${recordText(tally(sorted, names))}.`);
  } else if (big) {
    lines.push(`${plural(sorted.length, "αγώνας", "αγώνες")}${main.length && acad.length
      ? `: ${main.length} των πρώτων ομάδων, ${acad.length} των υποδομών` : !main.length ? " των υποδομών" : ""}.`);
  }
  lines.push("");
  const per = days.map((d) => ({ d, list: sorted.filter((m) => local(new Date(m.start)).day === d) }));
  const sportsOf = (list) => [...new Set(list.map(sportOf))].sort((a, b) => (ACAD_SPORT[a] ?? 9) - (ACAD_SPORT[b] ?? 9));
  // Ομάδες/ακαδημίες της μέρας: «5 ομάδες · 14 ακαδημίες» (πρόγραμμα), «ομάδες 2-1 · ακαδημίες 8-3» (αποτελέσματα).
  const wl = (l) => { const t = tally(l, names); return `${t.w}-${t.l}${t.d ? `-${t.d}` : ""}`; };
  const splitOf = (list) => {
    const a = list.filter((m) => isAcad(m, names)), t = list.filter((m) => !isAcad(m, names));
    if (results) return a.length && t.length ? `πρώτες ομάδες ${wl(t)} · υποδομές ${wl(a)}` : a.length ? "υποδομές" : "";
    return a.length && t.length ? `${t.length} ${t.length === 1 ? "πρώτη ομάδα" : "πρώτες ομάδες"} · ${plural(a.length, "υποδομή", "υποδομές")}` : a.length ? "υποδομές" : "";
  };
  if (big) {
    for (const { d, list } of per) {
      const what = results ? recordText(tally(list, names)) : plural(list.length, "αγώνας", "αγώνες");
      const sp = splitOf(list);
      lines.push(`📅 ${DAYS[weekday(d)]} ${ddmm(d)} · ${what}${sp && !results ? ` (${sp.replace(" · ", ", ")})` : ""} · ${sportsOf(list).map((x) => SPORT_EMOJI[x] || "").join("")}`);
    }
    lines.push("", results ? "Κάθε μέρα αναλυτικά στο carousel 👉" : "Όλο το πρόγραμμα στο carousel 👉");
  } else {
    for (const m of main) lines.push(gameLine(m, names, results));
    if (acad.length) {
      if (main.length) lines.push("");
      lines.push("👶 Υποδομές:", ...acad.map((m) => gameLine(m, names, results)));
    }
    lines.push("");
  }
  lines.push(results ? `Όλα τα σκορ και οι βαθμολογίες: ${SITE} (link στο bio)` :
    `Ώρες, κανάλια και ειδοποιήσεις για κάθε αγώνα: ${SITE} (link στο bio)`, "", TAGS);
  it.caption = lines.join("\n");
  for (const c of it.cards || []) if (c.kind !== "overview") c.caption = cardCaption(c, results);
  if (!big) return;
  const file = `${it.block}-panorama${results ? "-apotelesmata" : ""}`;
  it.cards.unshift({ kind: "overview", file, caption: it.caption, spec: {
    file, dark: !results, kick: results ? "ΑΠΟΤΕΛΕΣΜΑΤΑ" : "ΠΡΟΓΡΑΜΜΑ ΑΓΩΝΩΝ",
    title: kind === "weekend" ? "ΣΑΒΒΑΤΟΚΥΡΙΑΚΟ" : "ΕΒΔΟΜΑΔΑ", date: span(days),
    rows: per.map(({ d, list }) => {
      const times = list.filter((m) => m.timeKnown).map((m) => local(new Date(m.start)).time).sort();
      const home = list.filter((m) => m.paokHome).length;
      const res = (m) => { const r = row(m, names); return r.us > r.them ? "W" : r.us < r.them ? "L" : "D"; };
      return { day: DAYS[weekday(d)], date: ddmm(d), sports: sportsOf(list),
        main: results ? recordText(tally(list, names)).replace(/ σε \d+ αγών(α|ες)$/, "") : plural(list.length, "αγώνας", "αγώνες"),
        split: splitOf(list),
        ...(results ? { dots: list.map(res).join("") } :
          { extra: [home && `${home} εντός`, times.length && (times[0] === times.at(-1) ? times[0] : `${times[0]}–${times.at(-1)}`)].filter(Boolean).join(" · ") }) };
    }),
    swipe: `σύρε για ${results ? "όλα τα σκορ" : "όλο το πρόγραμμα"} · ${plural(it.cards.length, "κάρτα", "κάρτες")}`,
    total: [plural(sorted.length, "αγώνας", "αγώνες"), main.length && acad.length ? `${acad.length} των υποδομών` : ""].filter(Boolean).join(" · "),
  } });
}

function tally(done, names) {
  const rows = done.map((m) => row(m, names));
  const w = rows.filter((r) => r.us > r.them).length, l = rows.filter((r) => r.us < r.them).length;
  return { w, l, d: rows.length - w - l, n: rows.length };
}
function recordText({ w, l, d, n }) {
  const parts = [w && `${w} ${w === 1 ? "νίκη" : "νίκες"}`, l && `${l} ${l === 1 ? "ήττα" : "ήττες"}`,
    d && `${d} ${d === 1 ? "ισοπαλία" : "ισοπαλίες"}`].filter(Boolean);
  return `${parts.join(", ")} σε ${n} ${n === 1 ? "αγώνα" : "αγώνες"}`;
}

function resultsCaption(b, done, names) {
  const head = b.kind === "weekend" ? "Τα αποτελέσματα του Σαββατοκύριακου ⚪️⚫️" : "Τα αποτελέσματα της εβδομάδας ⚪️⚫️";
  return `${head}\n${recordText(tally(done, names))}.\n\n` +
    `Όλα τα σκορ και οι βαθμολογίες: ${SITE} (link στο bio)\n\n${TAGS}`;
}

// ---------------------------------------------------------------- ατομικά αθλήματα
// Οι διοργανώσεις των ατομικών αθλημάτων (events.json: κολύμβηση, στίβος, πάλη…) μπαίνουν ως επιπλέον κάρτες
// «ΑΤΟΜΙΚΑ» στο post του μπλοκ (πρόγραμμα ⬛ / αποτελέσματα ⬜) και στα stories των ημερών τους, ώστε να μην αλλάζει
// η σκακιέρα. Αποτελέσματα: οι γραμμές «Αποτελέσματα» της διοργάνωσης, μία ανά αθλητή:
//   📅 Παρασκευή 18.12                      (προαιρετικά: από εδώ και κάτω η μέρα)
//   🥇 Δημήτρης Μάρκος – 1500μ. ελεύθερο ανδρών
//   6η Μαριλίτα Παπαδάκη – 50μ. πεταλούδα γυναικών
//   1ος Χρήστος Δημανόπουλος – 50μ. πεταλούδα ανδρών (Β' τελικός)
// Ό,τι δεν ταιριάζει (π.χ. «🏅 44 μετάλλια συνολικά») μπαίνει στη λεζάντα, όχι στην κάρτα.
const EVENT_SPORTS = { athletics: ["Στίβος", "🏃"], swimming: ["Κολύμβηση", "🏊"], finswimming: ["Τεχνική Κολύμβηση", "🤿"],
  weightlifting: ["Άρση Βαρών", "🏋️"], wrestling: ["Πάλη", "🤼"], boxing: ["Πυγμαχία", "🥊"], judo: ["Τζούντο", "🥋"],
  taekwondo: ["Ταεκβοντό", "🥋"], kickboxing: ["Kick Boxing", "🥊"], sambo: ["Σάμπο", "🤼"], cycling: ["Ποδηλασία", "🚴"], chess: ["Σκάκι", "♟️"] };
const EV_ROWS = 12;
const evName = (e) => EVENT_SPORTS[e.sport]?.[0] || e.sport;
const evEmoji = (e) => EVENT_SPORTS[e.sport]?.[1] || "🏅";
const evDays = (e) => { const out = []; for (let d = e.start; d <= (e.end || e.start) && out.length < 31; d = addDays(d, 1)) out.push(d); return out; };
const shortDay = (d) => `${DAYS[weekday(d)].slice(0, 3)} ${d.slice(8, 10)}`;
const evWhen = (e) => { const ds = evDays(e); return ds.length < 2 ? `${DAYS[weekday(ds[0])]} ${ddmm(ds[0])}` : `${shortDay(ds[0])} – ${shortDay(ds.at(-1))}.${ds.at(-1).slice(5, 7)}`; };
// Τίτλος για την κάρτα: χωρίς σεζόν («2026-27») και χωρίς το άθλημα όταν φαίνεται ήδη από πάνω.
const evTitle = (e) => e.title.replace(/\s*\d{4}(?:\s*[-–]\s*\d{2,4})?\s*$/, "").trim();

// Οι διοργανώσεις που πέφτουν μέσα σε [from, to], χωρίς κρυμμένες και διπλές (η αυτόματη από το άρθρο της ΑΣ
// ΠΑΟΚ και αυτή του διαχειριστή για τις ίδιες μέρες: κρατάμε του διαχειριστή ή αυτή με αποτελέσματα).
export function liveEvents(events = [], from, to) {
  const list = events.filter((e) => !e.hidden && e.start && e.start <= to && (e.end || e.start) >= from);
  const score = (e) => (e.source === "admin" || e.edited ? 2 : 0) + (String(e.results || "").trim() ? 1 : 0);
  const out = [];
  for (const e of list.sort((a, b) => score(b) - score(a))) {
    if (out.some((o) => o.sport === e.sport && o.start === e.start && (o.end || o.start) === (e.end || e.start))) continue;
    out.push(e);
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.sport.localeCompare(b.sport));
}

const PLACE_RE = /^((?:🥇|🥈|🥉)+|\d{1,2}\s*(?:η|ος|ο|ης)?)\s+(.+?)\s+[–—-]\s+(.+?)(?:\s*\(([^)]*)\))?\s*$/u;
export function eventRows(e) {
  const year = e.start.slice(0, 4);
  let day = "";
  const rows = [], extra = [];
  for (const raw of String(e.results || "").split("\n")) {
    const t = raw.trim();
    if (!t) continue;
    const h = /^📅.*?(\d{1,2})[./](\d{1,2})/u.exec(t);
    if (h) { day = `${year}-${h[2].padStart(2, "0")}-${h[1].padStart(2, "0")}`; continue; }
    const m = PLACE_RE.exec(t);
    if (!m) { extra.push(t); continue; }
    const place = /^[🥇🥈🥉]/u.test(m[1]) ? [...m[1]][0] : m[1].replace(/\s+/g, "");
    rows.push({ day, place, name: m[2], what: m[3], sub: m[4] || "" });
  }
  return { rows, extra };
}

function eventScheduleCards(evs, { story = false, tag = "" } = {}) {
  const bySport = new Map();
  for (const e of evs) { if (!bySport.has(e.sport)) bySport.set(e.sport, []); bySport.get(e.sport).push(e); }
  return [...bySport].map(([sport, list]) => {
    const days = [...new Set(list.flatMap(evDays))].sort();
    const file = tag ? `atomika-${tag}${sport}` : `atomika-${days[0]}-${sport}`;
    return { kind: "events", file, story, spec: { file, sport: evName(list[0]), date: span(days),
      events: list.map((e) => ({ title: evTitle(e), when: evWhen(e), venue: e.venue || "" })) }, events: list };
  });
}

// Κάρτες αποτελεσμάτων μιας διοργάνωσης: πρώτα οι τελικοί / τα μετάλλια, μετά όσα έχουν σημείωση (Β' τελικός).
// days: μόνο οι γραμμές αυτών των ημερών (stories)· γραμμές χωρίς μέρα μετρούν στην τελευταία μέρα.
function eventResultCards(e, { days = null, story = false, tag = "" } = {}) {
  const { rows } = eventRows(e);
  const last = e.end || e.start;
  const pick = days ? rows.filter((r) => days.includes(r.day || last)) : rows;
  if (!pick.length) return [];
  const ord = (p) => p === "🥇" ? 1 : p === "🥈" ? 2 : p === "🥉" ? 3 : parseInt(p, 10) || 99;
  // Ομάδες ανά σημείωση: πρώτα η βαθμολογία συλλόγων (η μεγάλη διάκριση), μετά οι τελικοί (χωρίς σημείωση), μετά
  // «Β' τελικός», «Κ19-23»… Μπαίνουν όσο πιο σφιχτά γίνεται, ως EV_ROWS γραμμές ανά κάρτα: μια κάρτα μπορεί να έχει
  // περισσότερες ομάδες, η καθεμία με μικρό τίτλο από πάνω· μόνη της, η ομάδα γράφεται στον τίτλο της κάρτας.
  const rank = (x) => /^βαθμολογία/i.test(x) ? 0 : x ? 2 : 1;
  const subs = [...new Set(pick.map((r) => r.sub))].sort((a, b) => rank(a) - rank(b));
  const groups = subs.map((sub) => ({ sub, rows: pick.filter((r) => r.sub === sub).sort((a, b) => ord(a.place) - ord(b.place)) }));
  const total = pick.length, ncards = Math.ceil(total / EV_ROWS), cap = Math.ceil(total / ncards);
  const cards = [[]];
  let used = 0;
  for (const g of groups) {
    let rest = g.rows;
    // Μικρό υπόλοιπο χώρου (λιγότερο από 3 γραμμές ή από τη μισή ομάδα): η ομάδα ξεκινά σε νέα κάρτα.
    if (used && cap - used < Math.min(3, rest.length)) { cards.push([]); used = 0; }
    while (rest.length) {
      const room = Math.max(1, cap - used), take = rest.slice(0, room);
      cards.at(-1).push({ sub: g.sub, rows: take });
      used += take.length;
      rest = rest.slice(take.length);
      if (rest.length || used >= cap) { cards.push([]); used = 0; }
    }
  }
  const full = cards.filter((c) => c.length);
  const label = (sub) => sub ? sub.replace(/τελικός$/i, "τελικοί") : "Τελικοί";
  const ds = [...new Set(pick.map((r) => r.day || last))].sort();
  const out = [];
  full.forEach((secs, k) => {
    const file = `atomika-${tag}${ds[0]}-${e.sport}-apotelesmata${full.length > 1 ? `-${k + 1}` : ""}`;
    const clean = (rows) => rows.map(({ place, name, what }) => ({ place, name, what, sub: "" }));
    const one = secs.length === 1;
    const part = secs.flatMap((x) => x.rows.map(({ place, name, what, sub }) => ({ place, name, what, sub })));
    const spec = { results: true, file, sport: evName(e), date: span(ds), title: evTitle(e) };
    if (one) Object.assign(spec, secs[0].sub ? { group: label(secs[0].sub), rows: clean(secs[0].rows) } : { rows: clean(secs[0].rows) });
    else spec.sections = secs.map((x) => ({ head: label(x.sub), rows: clean(x.rows) }));
    out.push({ kind: "events", results: true, file, story, events: [e], spec, rows: part });
  });
  return out;
}

const medalCount = (rows) => {
  const c = { "🥇": 0, "🥈": 0, "🥉": 0 };
  for (const r of rows) if (c[r.place] !== undefined) c[r.place]++;
  return Object.entries(c).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(" · ");
};
function eventCaption(cards, results) {
  const lines = [];
  for (const c of cards) for (const e of c.events) {
    if (lines.some((l) => l.includes(evTitle(e)))) continue;
    if (!results) { lines.push(`${evEmoji(e)} ${evName(e)}: ${evTitle(e)}, ${evWhen(e)}${e.venue ? `, ${e.venue}` : ""}`); continue; }
    const rows = cards.filter((x) => x.events.includes(e)).flatMap((x) => x.rows);
    // Μετάλλια χωριστά ανά κατηγορία (π.χ. Open και Κ19-23), για να μη μετρούν δύο φορές.
    const main = rows.filter((r) => !r.sub), m = medalCount(main), fin = main.length;
    const cats = [...new Set(rows.map((r) => r.sub).filter(Boolean))].map((sub) => [sub, medalCount(rows.filter((r) => r.sub === sub))]).filter(([, x]) => x);
    // «θέσεις σε τελικούς» μόνο όταν υπάρχουν και θέσεις χωρίς μετάλλιο (όχι π.χ. στην πυγμαχία).
    const medals = main.filter((r) => /^[🥇🥈🥉]/u.test(r.place)).length;
    lines.push(`${evEmoji(e)} ${evName(e)} · ${evTitle(e)}: ${[m, fin > medals && `${plural(fin, "θέση", "θέσεις")} σε τελικούς`, ...cats.map(([sub, x]) => `${sub}: ${x}`)].filter(Boolean).join(", ")}`);
  }
  return lines.length ? `🏅 Ατομικά αθλήματα:\n${lines.join("\n")}` : "";
}
function eventCardCaption(c) {
  const e = c.events[0];
  if (!c.results) return `${evEmoji(e)} ${c.spec.sport} · πρόγραμμα ⚪️⚫️\n\n` +
    c.events.map((x) => `${evTitle(x)}\n📅 ${evWhen(x)}${x.venue ? `\n📍 ${x.venue}` : ""}`).join("\n\n") + `\n\nΌλες οι διοργανώσεις: ${SITE}`;
  const place = (p) => /^[🥇🥈🥉]/u.test(p) ? p : `${p}`;
  return `${evEmoji(e)} ${c.spec.sport} · ${evTitle(e)} · αποτελέσματα ⚪️⚫️\n\n` +
    c.rows.map((r) => `${place(r.place)} ${r.name} – ${r.what}${r.sub ? ` (${r.sub})` : ""}`).join("\n") + `\n\nΌλα τα αποτελέσματα: ${SITE}`;
}
// Η λεζάντα του post: οι διοργανώσεις πριν από την τελευταία παράγραφο πριν από τα hashtags (εκεί που είναι το
// «Όλο το πρόγραμμα στο carousel 👉 / Ώρες…: paokalendar.gr»).
const withEvents = (caption, text) => {
  if (!text) return caption;
  if (!caption) return `${text}\n\n${TAGS}`;
  const tags = caption.lastIndexOf("\n\n#");
  if (tags < 0) return `${caption}\n\n${text}`;
  const para = caption.lastIndexOf("\n\n", tags - 1);
  const at = para < 0 ? tags : para;
  return `${caption.slice(0, at)}\n\n${text}${caption.slice(at)}`;
};

const blockDays = (key) => { const out = []; for (let d = key; out.length < 6 && blockKey(d).key === key; d = addDays(d, 1)) out.push(d); return out; };

// Βάζει τις κάρτες των ατομικών στα post (πρόγραμμα / αποτελέσματα του μπλοκ) και στα stories (μέρα προς μέρα).
// Μέρα με ατομικά αλλά χωρίς αγώνα: δικό του story. Τρέχει μετά το panorama (οι λεζάντες είναι έτοιμες).
export function addEvents(items, events, { from, to } = {}) {
  const evs = liveEvents(events, addDays(from, -7), addDays(to, 7));
  if (!evs.length) return items;
  for (const it of items) {
    if (it.type !== "post" || it.extra || !it.block || (it.what !== "schedule" && it.what !== "results")) continue;
    const ds = blockDays(it.block);
    if (it.what === "schedule") {
      const here = evs.filter((e) => e.start <= ds.at(-1) && (e.end || e.start) >= ds[0]);
      const cards = eventScheduleCards(here);
      if (!cards.length) continue;
      for (const c of cards) c.caption = eventCardCaption(c);
      it.cards = [...(it.cards || []), ...cards];
      it.eventCards = cards.length;
      it.caption = withEvents(it.caption, eventCaption(cards, false));
    } else {
      // Αποτελέσματα: οι διοργανώσεις που τελείωσαν μέσα στο μπλοκ (όλες οι μέρες τους).
      const here = evs.filter((e) => (e.end || e.start) >= ds[0] && (e.end || e.start) <= ds.at(-1));
      const cards = here.flatMap((e) => eventResultCards(e));
      const waiting = here.filter((e) => !eventRows(e).rows.length);
      if (waiting.length) it.note = [it.note, `Ατομικά χωρίς αποτελέσματα ακόμα: ${waiting.map((e) => `${evName(e)} – ${evTitle(e)}`).join(", ")} (πέρασέ τα στη διοργάνωση, μία γραμμή ανά αθλητή)`].filter(Boolean).join(" · ");
      if (!cards.length) continue;
      for (const c of cards) c.caption = eventCardCaption(c);
      it.cards = [...(it.cards || []), ...cards];
      it.eventCards = cards.length;
      it.caption = withEvents(it.caption, eventCaption(cards, true));
    }
  }
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const today = evs.filter((e) => e.start <= day && (e.end || e.start) >= day);
    if (!today.length) continue;
    const sched = eventScheduleCards(today, { story: true, tag: `story-${day}-` });
    let host = items.find((i) => i.type === "story" && i.what === "today" && i.day === day);
    if (!host) items.push(host = { type: "story", what: "today", day, time: "09:00", title: "Σήμερα παίζει", cards: [],
      note: `Sticker «Σύνδεσμος» → ${SITE}` });
    host.cards = [...host.cards, ...sched];
    const res = today.flatMap((e) => eventResultCards(e, { days: [day], story: true, tag: "story-" }));
    let rh = items.find((i) => i.type === "story" && i.what === "dayResults" && i.day === day);
    if (!rh && res.length) items.push(rh = { type: "story", what: "dayResults", day, time: "21:00", title: "Αποτελέσματα ημέρας", cards: [] });
    if (rh) {
      rh.cards = [...rh.cards, ...res];
      const none = today.filter((e) => !eventRows(e).rows.some((r) => (r.day || e.end || e.start) === day));
      if (none.length) rh.note = [rh.note, `Ατομικά χωρίς αποτελέσματα ημέρας: ${none.map((e) => evName(e)).join(", ")}`].filter(Boolean).join(" · ");
    }
  }
  return items;
}

// ---------------------------------------------------------------- εικόνες και README

const TYPE = { post: "📸 Post", story: "⭕ Story", reel: "🎬 Reel" };

export function readme(p) {
  const lines = [`# Social: ${ddmm(p.today)} – ${ddmm(p.to)}`, "",
    "Φτιάχνεται μόνο του μετά από κάθε ενημέρωση του προγράμματος (social.yml), οπότε δείχνει πάντα τις τελευταίες ώρες και αλλαγές. " +
    "Στο iPhone (Safari): πάτα μια εικόνα, κράτα το δάχτυλο πάνω της → «Προσθήκη στις Φωτογραφίες».", ""];
  // Όσα πέρασε η ώρα τους (και έχουν εικόνες) πρώτα, σε δική τους ενότητα, με τη σειρά που ανεβαίνουν·
  // μετά τα επόμενα, ανά μέρα.
  // Με τα «Ανέβηκε ✓» (p.done): posted = σημειώθηκε ότι ανέβηκε· «πέρασε η ώρα» = όσα δεν σημειώθηκαν.
  const late = p.done
    ? p.items.filter((i) => !i.posted && (i.type === "post" || i.type === "reel") && at(i) <= p.now)
    : p.items.filter((i) => i.posted && i.images?.length && at(i) > p.keepFrom);
  const next = p.items.filter((i) => !i.posted && !late.includes(i));
  if (late.length) lines.push("## ⏰ Πέρασε η ώρα τους", "",
    p.done ? "Δεν έχουν σημειωθεί ως «Ανέβηκε ✓» στο paokalendar.gr/social. Ανέβασέ τα τώρα, με αυτή τη σειρά." :
      "Αν κάποιο δεν το ανέβασες, ανέβασέ το τώρα, με αυτή τη σειρά. Μένουν εδώ για 2 μέρες.", "");
  let cur = "";
  for (const it of [...late, ...next]) {
    if (!late.includes(it) && it.day !== cur) {
      cur = it.day;
      lines.push(`## ${DAYS[weekday(it.day)]} ${ddmm(it.day)}${it.day === p.today ? " (σήμερα)" : ""}`, "");
    }
    lines.push(`### ${late.includes(it) ? `${DAYS[weekday(it.day)]} ${ddmm(it.day)} ` : ""}${it.time} · ${TYPE[it.type]}${it.grid ? ` ${it.grid}` : ""}: ${it.title}`, "");
    if (it.how) lines.push(it.how, "");
    if (it.note) lines.push(it.note, "");
    if (it.missing?.length) {
      lines.push(it.images?.length ? `Λείπει ακόμα το σκορ: ${it.missing.join(", ")}. Θα μπει μόλις έρθει.` :
        "Οι εικόνες θα βγουν μόλις έρθουν τα σκορ.", "");
    }
    // Το πάτημα ανοίγει σκέτη την εικόνα (raw), όπου στο iPhone κρατάς πατημένο → «Προσθήκη στις Φωτογραφίες».
    if (it.images?.length) lines.push(it.images.map((f) => `<a href="${RAW}/img/${f}"><img src="img/${f}" width="${it.type === "story" ? 160 : 216}"></a>`).join(" "), "");
    if (it.caption) lines.push("```", it.caption, "```", "");
    // Facebook: κάθε φωτογραφία του post με τη δική της περιγραφή (η πρώτη = η λεζάντα του post).
    if (it.captions?.some(Boolean)) lines.push("<details><summary>Facebook: περιγραφή ανά φωτογραφία</summary>", "",
      ...it.captions.flatMap((c, i) => c && i ? [`**${i + 1}.** ${it.images[i]}`, "", "```", c, "```", ""] : []), "</details>", "");
  }
  return lines.join("\n");
}

// Όλο το πλάνο της εβδομάδας με τη σκακιέρα του grid. Το τελευταίο post που ανέβηκε (από όπου συνεχίζει
// η εναλλαγή): --last, αλλιώς το τελευταίο post ή Reel του προηγούμενου πλάνου που έχει περάσει η ώρα του,
// αλλιώς το πλάνο της προηγούμενης εβδομάδας. Ό,τι έχει περάσει η ώρα του θεωρείται ότι ανέβηκε.
// Σταθερό κλειδί κάθε post / Reel / story (δεν αλλάζει όταν μετακινείται η ώρα του): για το «Ανέβηκε ✓» της
// σελίδας /social/ (api/admin.js, συλλογή socialdone) και τις υπενθυμίσεις (social_remind.py).
export function idOf(i) {
  if (i.manual) return `manual-${i.manualAt}`;
  if (i.extra) return `extra-${i.week}-${i.type}`;
  if (i.type === "post" && i.block && i.what !== "extra") return `${i.what}-${i.block}`;
  return `${i.what}-${i.day}-${(i.time || "").replace(":", "")}`;
}

export function weekGrid(main, acad, today, now, { names, prevItems = [], last = null, moves = {}, manual = [], done = null, events = [] } = {}) {
  const gameDays = new Set(main.map((m) => local(new Date(m.start)).day));
  const p = plan(main, today, { names });
  // social/grid.json «moves»: post που ανεβαίνει σε άλλη ώρα από το πλάνο, π.χ.
  // {"2026-11-30T08:30 results": "2026-11-30T12:30"}.
  for (const it of p.items) {
    const to = it.type === "post" && moves[`${it.day}T${it.time} ${it.what}`];
    if (to) [it.day, it.time] = [to.slice(0, 10), to.slice(11, 16)];
  }
  // social/grid.json «posts»: επιπλέον post εκτός πλάνου (π.χ. οι βαθμολογίες για να κρατήσει η σκακιέρα),
  // {"at": "2026-11-30T12:00", "title": "Βαθμολογίες", "grid": "⬛"}. Μετρά στο grid με το χρώμα του.
  for (const m of manual) {
    const [day, time] = [m.at.slice(0, 10), m.at.slice(11, 16)];
    if (day < p.from || day > p.to) continue;
    const [title, how, line] = THEMES.find((t) => t[0] === m.title) || [m.title, m.how || "", m.caption || m.title];
    p.items.push({ type: "post", what: "extra", extra: true, manual: true, manualAt: m.at, day, time, grid: m.grid, title, how,
      caption: `${line}\n\nΌλα σε μία εφαρμογή: ${SITE} (link στο bio)\n\n${TAGS}`, cards: [],
      note: `${m.grid === "⬛" ? "⬛ Σκούρο" : "⬜ Ανοιχτό"} σχέδιο.` });
  }
  const grid = (i) => (i.type === "post" || i.type === "reel") && i.day && i.time;
  const ac = academyPlan(acad, today, { names });
  // Από πού συνεχίζει η σκακιέρα: το πιο πρόσφατο από το --last (ή social/grid.json), το τελευταίο post ή Reel
  // του προηγούμενου πλάνου που έχει περάσει η ώρα του, και ό,τι του τωρινού πλάνου έχει περάσει η ώρα του.
  const asPost = (a) => ({ ...a, type: "post", what: a.what === "academySchedule" ? "schedule" : "results" });
  const cands = [last,
    ...prevItems.filter((i) => grid(i) && (i.what === "schedule" || i.what === "results") && at(i) <= now),
    // Τα ενδιάμεσα (Reel + post) μετρούν με το χρώμα τους.
    ...prevItems.filter((i) => i.extra && at(i) <= now).map((i) => ({ ...i, what: i.grid === "⬛" ? "schedule" : "results" })),
    ...[...p.items.filter((i) => i.type === "post").map((i) => i.extra ? { ...i, what: i.grid === "⬛" ? "schedule" : "results" } : i),
      ...ac.map(asPost)].filter((i) => at(i) <= now)].filter(Boolean);
  let lead = cands.sort((x, y) => at(x).localeCompare(at(y))).at(-1);
  lead &&= { day: lead.day, time: lead.time, what: lead.what };
  if (!lead) {
    const past = mergeAcademy(plan(main, addDays(today, -7), { names }).items, academyPlan(acad, addDays(today, -7), { names }))
      .filter((i) => i.type === "post" && i.day < p.from).sort((a, b) => at(a).localeCompare(at(b))).at(-1);
    if (past) lead = { day: past.day, time: past.time, what: past.what };
  }
  let gone = (i) => grid(i) && lead && at(i) <= at(lead);
  // Με τα «Ανέβηκε ✓» (done: [{id, at, grid}]): ανέβηκε μόνο ό,τι σημειώθηκε, και η σκακιέρα συνεχίζει από το
  // χρώμα του τελευταίου που σημειώθηκε. Ό,τι πέρασε η ώρα του χωρίς σημείωση μένει να ανέβει πρώτο.
  if (done?.length) {
    const ids = new Set(done.map((d) => d.id));
    // Σειρά στο grid = η σειρά του πλάνου (ό,τι ανέβηκε αργότερα μπαίνει στη θέση του με «Αλλαγή σειράς»).
    const pos = (d) => d.day && d.time ? `${d.day}T${d.time}` : String(d.at);
    gone = (i) => grid(i) && ids.has(i.id || idOf(i));
    const keepFrom0 = `${addDays(now.slice(0, 10), -2)}T${now.slice(11, 16)}`;
    const waiting = [...p.items, ...ac].filter((i) => (i.type === "post" || i.type === "reel") && i.day && !gone(i) && at(i) <= now && at(i) > keepFrom0);
    const first = waiting.map(at).sort()[0] || now;
    // Το χρώμα πριν από το πρώτο που περιμένει· όσα σημειώθηκαν μετά από αυτό μετρούν στη θέση τους (pinDone).
    const lastDone = [...done].filter((d) => d.grid && pos(d) < first).sort((a, b) => pos(a).localeCompare(pos(b))).at(-1);
    if (lastDone) {
      const [d, t] = plus(first.slice(0, 10), first.slice(11, 16), -1);
      lead = { day: d, time: t, what: lastDone.grid === "⬛" ? "schedule" : "results" };
    }
    p.pinFrom = first;
  }
  // Όσα πέρασε η ώρα τους μένουν στο πλάνο (με εικόνες και λεζάντα) για 2 μέρες ακόμα: το «πέρασε η ώρα» δεν
  // σημαίνει ότι ανέβηκαν (π.χ. αποτελέσματα στις 08:30 και ενημέρωση του πλάνου στις 10:00).
  const keepFrom = `${addDays(now.slice(0, 10), -2)}T${now.slice(11, 16)}`;
  const recent = (i) => at(i) > keepFrom;
  for (const i of p.items) if ((i.type === "post" || (done?.length && i.type === "reel")) && gone(i)) i.posted = true;
  for (const a of ac) if (gone(a)) a.posted = true;
  const opts = { today, to: p.to, now, gameDays, prev: prevItems };
  const merged = mergeAcademy(p.items, ac.filter((a) => !a.posted || a.what === "academySchedule" || recent(a)));
  const kept = addPairs(merged, lead, { ...opts, keptOnly: true });   // ζευγάρια που έχουν ήδη αποφασιστεί
  if (done?.length) for (const k of [...merged, ...kept]) if (gone(k)) { k.posted = true; if (at(k) > p.pinFrom) k.pinDone = true; }
  p.items = gridOrder([...merged, ...kept], lead);
  p.items.push(...addPairs(p.items, lead, { ...opts, prev: [] }).filter((e) => !kept.some((k) => k.week === e.week)));
  p.items = p.items.filter((i) => !(i.type === "post" && i.posted && i.what === "results" && !recent(i)));
  p.lead = lead;
  p.keepFrom = keepFrom;
  p.items = mergeStories(p.items, academyStories(acad, today, { names, mainDays: gameDays }));
  for (const i of p.items) panorama(i, names);
  addEvents(p.items, events, { from: p.from, to: p.to });
  for (const i of p.items) i.id = idOf(i);
  if (done?.length) {
    p.done = true;
    // Ό,τι δεν σημειώθηκε και πέρασε η ώρα του πάνω από 2 μέρες, φεύγει.
    p.items = p.items.filter((i) => !(grid(i) && !i.posted && !recent(i) && at(i) <= now));
  }
  p.now = now;
  return p;
}

// Οι βαθμολογίες των κανονικών τμημάτων (το πρωτάθλημα, ο πρώτος πίνακας κάθε τμήματος): εξώφυλλο με τη
// θέση του ΠΑΟΚ σε καθένα και μία κάρτα ανά τμήμα.
export function standingsCards(st, day) {
  const keys = Object.keys(LABEL).filter((k) => k !== "basketball-amea" && k !== "football-b" && st[k]?.[0]?.rows?.some((r) => r.paok));
  const tab = (k) => st[k][0];
  const league = (t) => t.title.replace(/\s*\(ενημέρωση[^)]*\)/, "");
  const cover = { kind: "standings", file: `vathmologies-${day}-0`, spec: { cover: true, date: ddmm(day), file: `vathmologies-${day}-0`,
    list: keys.map((k) => { const r = tab(k).rows.find((x) => x.paok); return { label: LABEL[k], league: league(tab(k)), pos: r.pos, pts: r.cells.at(-1) }; }) } };
  return [cover, ...keys.map((k, i) => {
    const t = tab(k), file = `vathmologies-${day}-${i + 1}`;
    return { kind: "standings", file, spec: { file, label: LABEL[k], league: league(t), columns: t.columns,
      rows: t.rows.map((r) => ({ pos: r.pos, team: r.paok ? "ΠΑΟΚ" : cleanTeam(r.team), logo: r.logo, paok: r.paok, cells: r.cells })) } };
  })];
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean)
    .map((a) => a.trim().split(/\s+/)).map(([k, v]) => [k, v]));
  const today = args.date || local(new Date()).day;
  const out = path.resolve(args.out || "out/social");
  let prev = args.prev && path.resolve(args.prev);
  // Το προηγούμενο πλάνο: από εκεί οι γραμμές του προγράμματος όπως ήταν όταν ανέβηκε (changeStories).
  const prevItems = (() => { try { return JSON.parse(fs.readFileSync(path.join(prev || out, "plan.json"), "utf8")).items || []; } catch { return []; } })();
  const src = args.matches || (fs.existsSync("docs/matches.json") ? "docs/matches.json" : DATA_URL);
  const data = /^https?:/.test(src) ? await (await fetch(src)).json() : JSON.parse(fs.readFileSync(src, "utf8"));
  const names = JSON.parse(fs.readFileSync(path.join(HERE, "names.json"), "utf8"));
  // Β' ομάδα και ακαδημίες: δικά τους post (academyPlan), όχι μέσα στο κανονικό πρόγραμμα.
  const academy = new Set((data.sections || []).filter((s) => s.academy).map((s) => s.key));
  names.labels = academyLabels(data.sections);
  // Τα σήματα της σελίδας «Σήματα» του διαχειριστή (μόνο για τις ακαδημίες, όπως στη σελίδα).
  names.sports = Object.fromEntries((data.sections || []).filter((s) => s.academy).map((s) => [s.key, s.sport]));
  names.crests = await (async () => {
    try { const r = await fetch(args.crests || "https://paokalendar.gr/api/admin"); return r.ok ? savedCrests((await r.json()).crests) : {}; }
    catch { return {}; }
  })();
  const main = data.matches.filter((m) => !academy.has(m.section)), acad = data.matches.filter((m) => academy.has(m.section));
  const n = local(new Date());
  const now = args.date && args.date !== n.day ? `${today}T12:00` : `${n.day}T${n.time}`;
  // --last «2026-11-24T19:30 schedule»: το τελευταίο post που ανέβηκε στο grid, όταν διαφέρει από το πλάνο.
  const pick = (v) => v && { day: v.slice(0, 10), time: v.slice(11, 16) };
  // social/grid.json: {"last": "2026-11-24T19:30 schedule"}, για όταν τα post στο Instagram ανέβηκαν αλλιώς
  // από το πλάνο (το --last υπερισχύει).
  const conf = (() => { try { return JSON.parse(fs.readFileSync(path.join(HERE, "grid.json"), "utf8")); } catch { return {}; } })();
  if (!args.last && conf.last) { args.last = conf.last.split(" ")[0]; process.argv.push("--last", ...conf.last.split(" ")); }
  const last = args.last && { ...pick(args.last), what: process.argv.join(" ").match(/--last\s+\S+\s+(schedule|results)/)?.[1] || "schedule" };
  // Τα «Ανέβηκε ✓» της σελίδας /social/.
  const done = await (async () => {
    try { const r = await fetch(args.done || "https://paokalendar.gr/api/admin?social=1"); return r.ok ? (await r.json()).done : null; }
    catch { return null; }
  })();
  // Τα ατομικά αθλήματα (events.py): κάρτες «ΑΤΟΜΙΚΑ» στο πρόγραμμα, στα αποτελέσματα και στα stories.
  const evSrc = args.events || EVENTS_URL;
  const events = await (async () => { try { const d = /^https?:/.test(evSrc) ? await (await fetch(evSrc)).json() : JSON.parse(fs.readFileSync(evSrc, "utf8")); return d.events || []; } catch { return []; } })();
  const p = weekGrid(main, acad, today, now, { names, prevItems, last, moves: conf.moves || {}, manual: conf.posts || [], done, events });
  const stSrc = args.standings || STANDINGS_URL;
  const st = await (async () => { try { return /^https?:/.test(stSrc) ? await (await fetch(stSrc)).json() : JSON.parse(fs.readFileSync(stSrc, "utf8")); } catch { return null; } })();
  // «Πού θα τους δεις» (⬜): τα κανάλια των αγώνων του επόμενου Σαββατοκύριακου, στο ανοιχτό σχέδιο των
  // αποτελεσμάτων, με το κανάλι και την ώρα στη θέση του σκορ.
  for (const it of p.items) {
    if (!(it.extra && it.type === "post" && it.title === "Πού θα τους δεις" && it.grid === "⬜")) continue;
    const days = [1, 2, 3, 4].map((n) => addDays(it.day, n)).filter((d) => blockKey(d).kind === "weekend");
    const by = days.map((d) => ({ d, ms: main.filter((m) => !m.score && local(new Date(m.start)).day === d)
      .sort((a, b) => a.start.localeCompare(b.start)).map((m) => row(m, names)) })).filter((x) => x.ms.length);
    if (!by.length) continue;
    const file = `pou-tha-tous-deis-${by[0].d}`;
    const range = by.length > 1 ? `${by[0].d.slice(8, 10)}–${ddmm(by.at(-1).d)}` : ddmm(by[0].d);
    it.cards = [{ kind: "tvguide", file, spec: { file, range, sections: by.map((x) => ({ day: DAYS[weekday(x.d)], date: ddmm(x.d), matches: x.ms })) } }];
    it.note = "⬜ Ανοιχτό σχέδιο. Τα κανάλια των αγώνων του Σαββατοκύριακου.";
    const n = by.reduce((a, x) => a + x.ms.length, 0);
    it.caption = `Ο ΠΑΟΚ στην TV αυτό το Σαββατοκύριακο 📺⚪️⚫️\n${n} αγώνες, όλα τα κανάλια σε μία εικόνα.\n\n` +
      `Ειδοποιήσεις για κάθε αγώνα: ${SITE} (link στο bio)\n\n${TAGS}`;
  }
  for (const it of p.items) {
    if (!(it.extra && it.type === "post" && it.title === "Βαθμολογίες")) continue;
    if (st && it.grid === "⬛") {
      it.cards = standingsCards(st, it.day);
      it.note = "⬛ Σκούρο σχέδιο. Carousel: εξώφυλλο με τη θέση του ΠΑΟΚ σε κάθε τμήμα και μία κάρτα ανά βαθμολογία.";
    } else it.note = `${it.note || ""} Οι εικόνες βγαίνουν αυτόματα μόνο στο σκούρο σχέδιο (⬛).`.trim();
  }
  p.items.push(...changeStories(p.items, prevItems, now, data.matches, names));
  // Έχει ήδη ανέβει: μόνο για τις αλλαγές. Όσα πέρασε η ώρα τους σήμερα κρατούν τις εικόνες τους, γιατί το
  // «πέρασε η ώρα» δεν σημαίνει ότι ανέβηκαν (π.χ. ενημέρωση στις 20:07 για post των 20:00).
  for (const it of p.items) if (it.posted && !(at(it) > p.keepFrom)) it.cards = [];
  const order = { post: 0, reel: 1, story: 2 };
  p.items.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || order[a.type] - order[b.type]);

  if (prev === out && fs.existsSync(out)) {   // ίδιος φάκελος: κρατάμε τις παλιές εικόνες στην άκρη
    fs.rmSync(`${out}.prev`, { recursive: true, force: true });
    fs.renameSync(out, `${out}.prev`);
    prev = `${out}.prev`;
  }
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "img"), { recursive: true });
  let browser = null;
  for (const it of p.items) {
    it.images = [];
    if (it.cards.some((c) => c.caption)) it.captions = [];
    for (const c of it.cards) {
      const kind = c.story ? "story" : "post";
      const spec = c.kind === "standings" || c.kind === "tvguide" || c.kind === "overview" || c.kind === "events" ? c.spec : { day: c.day, date: c.date, file: c.file, matches: c.matches, ...(c.sections && { sections: c.sections }),
        ...(c.academy && { academy: true }), ...(c.tv && { tv: true }),
        ...(c.kick && { kick: c.kick }) };
      const name = `${c.file}-${c.kind === "results" ? "apotelesmata-" : ""}${kind}.png`;
      const json = JSON.stringify(spec);
      const hash = crypto.createHash("sha1").update(json + fs.readFileSync(path.join(HERE, `${c.kind}.mjs`))).digest("hex").slice(0, 10);
      const target = path.join(out, "img", name);
      if (!fs.existsSync(target)) {
        let keep = true;
        const old = prev && path.join(prev, "img", name);
        if (old && fs.existsSync(old) && fs.existsSync(`${old}.hash`) && fs.readFileSync(`${old}.hash`, "utf8") === hash) {
          fs.copyFileSync(old, target);
        } else {
          browser ||= await (await chromium()).launch();
          const r = c.kind === "results" ? renderResults : c.kind === "standings" ? renderStandings : c.kind === "tvguide" ? renderTvguide :
            c.kind === "overview" ? renderOverview : c.kind === "events" ? renderEvents : renderFixtures;
          const made = await r(spec, path.join(out, "img"), { browser, kinds: [kind] });
          // Χωρίς κάποιο σήμα (η πηγή δεν απάντησε με εικόνα): χωρίς .hash, για να ξαναβγεί στο επόμενο τρέξιμο
          // αντί να μείνει έτσι όσο δεν αλλάζουν τα δεδομένα.
          if (made.missing?.length) { console.error(`  ! ${name}: χωρίς σήμα για ${made.missing.join(", ")}`); keep = false; }
        }
        if (keep) fs.writeFileSync(`${target}.hash`, hash);
      }
      it.images.push(name);
      it.captions?.push(c.caption || "");
    }
    delete it.cards;
  }
  if (browser) await browser.close();
  if (prev?.endsWith(".prev")) fs.rmSync(prev, { recursive: true, force: true });
  fs.writeFileSync(path.join(out, "plan.json"), JSON.stringify(p, null, 1));
  fs.writeFileSync(path.join(out, "README.md"), readme(p));
  console.log(`${p.items.length} καταχωρίσεις, ${fs.readdirSync(path.join(out, "img")).filter((f) => f.endsWith(".png")).length} εικόνες → ${out}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
