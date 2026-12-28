// Καταχωρίσεις του διαχειριστή από τη σελίδα του αγώνα: σκορ (σε εξέλιξη ή τελικό), με ειδοποίηση.
//
//   GET                                             οι καταχωρίσεις των τελευταίων ημερών (δημόσιες:
//                                                   τις διαβάζουν η σελίδα και το build_calendars.py)
//   POST {password, action: "check"}                έλεγχος κωδικού
//   POST {password, action: "score", nt, home, away, event, side, points, minute, scorer, period, set, note,
//         title, body, dry, silent}
//                                                   αποθήκευση και ειδοποίηση (dry: μόνο προεπισκόπηση·
//                                                   silent: μόνο αποθήκευση, χωρίς ειδοποίηση·
//                                                   event: βλ. EVENTS· χωρίς event, final → τελικό, αλλιώς σκορ)
//   POST {password, action: "clear", nt}            σβήσιμο (χωρίς ειδοποίηση)
//   POST {password, action: "match-save", match}    νέος αγώνας ή αλλαγή αγώνα (κυρίως Β' ομάδα και ακαδημίες,
//                                                   που δεν έχουν σταθερή πηγή)· match: {id?, section, date,
//                                                   time, paokHome, opponent, venue, competition, round, us, them}
//   POST {password, action: "match-delete", id}     σβήσιμο αγώνα της φόρμας
//   POST {password, action: "crest-save", crest}     σήμα αντιπάλου των ακαδημιών ({sport, name, url}): διεύθυνση
//                                                    εικόνας ή μικρή εικόνα (data:image/…) από το κινητό
//   POST {password, action: "crest-delete", crest}   σβήσιμο σήματος ({sport, name})
//   POST {password, action: "tx"}                   μεταβιβάσεις διαρκείας: ανά αγώνα όσοι δίνουν και όσοι ζητούν
//                                                   (ψευδώνυμα, θέσεις, κατάσταση· χωρίς ΑΦΜ), από 2 μέρες πριν και μετά
//   POST {password, action: "tx-code", nick}        κωδικός σύνδεσης (48 ώρες) για χρήστη των μεταβιβάσεων που
//                                                   έχασε τη συσκευή του· μπαίνει με «Έχω ήδη ψευδώνυμο»
//   POST {password, action: "tx-act", op, …}        ενέργειες: unlock-pin {nick}, block {nick, on}, claim-cancel {claimId},
//                                                   offer-withdraw {offerId}, offer-next {offerId},
//                                                   offer-received {offerId, nick} (βλ. adminOp στο api/tx.js)
//   POST {password, action: "tx-user", nick}         όλο το ιστορικό ενός χρήστη (λίστες, θέσεις, και ακυρωμένα)
//   POST {password, action: "tx-merge", from, to}  μεταφορά θέσεων/λιστών/συσκευών από το ψευδώνυμο «from» στο «to»·
//                                                   το «from» σβήνεται (π.χ. διπλός λογαριασμός σε άλλη συσκευή)
//   POST {password, action: "stats"}                στατιστικά: εγκαταστάσεις (συλλογή devices, βλ. health.js),
//                                                   συσκευές με ειδοποιήσεις ανά υπηρεσία και θέμα
//   POST {password, action: "info-save", nt, tv, tvUrl, time, venue, status, reason}
//                                                   πληροφορίες για αγώνα του προγράμματος (κανάλι, σύνδεσμος
//                                                   μετάδοσης, ώρα, γήπεδο, αναβολή/ματαίωση/διακοπή με λόγο),
//                                                   πάνω από ό,τι δίνουν οι πηγές· κενό πεδίο: μένει ό,τι λέει η πηγή
//   POST {password, action: "info-clear", nt}       σβήσιμο των πληροφοριών
//   POST {password, action: "event-save", event}    ατομικά αθλήματα: νέα διοργάνωση ή αλλαγή (και αυτόματης,
//                                                   με event.auto)· event: {id?, sport, title, start, end, time,
//                                                   venue, athletes, results, para, url}
//   POST {password, action: "goals-save", nt, homeText, awayText}  σκόρερ αγώνα (κενά: σβήσιμο)
//   POST {password, action: "event-delete", id, auto}  σβήσιμο (auto: κρύψιμο αυτόματης διοργάνωσης)
//   POST {password, action: "audit"}                 ιστορικό: οι τελευταίες αλλαγές του διαχειριστή (συλλογή «audit»,
//                                                   60 μέρες), με την προηγούμενη και τη νέα μορφή
//   POST {password, action: "undo", id}              αναίρεση μιας αλλαγής του ιστορικού (επαναφορά της προηγούμενης μορφής·
//                                                   μια ειδοποίηση που έφυγε δεν ανακαλείται)
//   POST {password, action: "run-update"}            ξεκινά τώρα την ενημέρωση (update.yml) στο GitHub· θέλει το
//                                                   GITHUB_DISPATCH_TOKEN στη Vercel (fine-grained, Actions: read & write)
//   POST {password, action: "run-status"}            η τελευταία εκτέλεση της ενημέρωσης (πότε, αποτέλεσμα)
//
// Οι πληροφορίες (συλλογή «info») επιστρέφονται στο GET ως info: η σελίδα τις δείχνει αμέσως και το
// build_calendars.py τις περνά στο πρόγραμμα, στα ημερολόγια και στις υπενθυμίσεις.
//
// Οι αγώνες της φόρμας (συλλογή «custom») επιστρέφονται στο GET ως custom, στη μορφή του matches.json:
// η σελίδα τους δείχνει αμέσως και το build_calendars.py τους βάζει στο πρόγραμμα, στα ημερολόγια
// και στις ειδοποιήσεις, όπως τις καταχωρίσεις του manual.json.
//
// Ο κωδικός είναι η μεταβλητή ADMIN_PASSWORD της Vercel. Ό,τι γράφει ο διαχειριστής έχει
// προτεραιότητα: το τελικό στέλνεται με το ίδιο κλειδί «once» με το αυτόματο (live.py,
// ενημέρωση προγράμματος), οπότε όποια συσκευή το πήρε από εδώ δεν το ξαναπαίρνει, και το ίδιο
// για ένα σκορ σε εξέλιξη (π.χ. ένα γκολ) που θα έφερνε μετά το live.
import crypto from "node:crypto";
import { waitUntil } from "@vercel/functions";
import { configured, deliver, getDb, readBody, send } from "./_lib.js";
import { newLoginCode, LOGIN_FOR_ADMIN, adminOp, sendMail, mailConfigured } from "./tx.js";

const EMOJI = {
  football: "⚽", "football-women": "⚽", basketball: "🏀", "basketball-women": "🏀",
  volley: "🏐", "volley-women": "🏐", handball: "🤾", "handball-women": "🤾",
  waterpolo: "🤽", "waterpolo-women": "🤽", futsal: "🥅",
  "football-b": "⚽", "football-u19": "⚽", "football-u17": "⚽", "football-u16": "⚽", "football-u15": "⚽",
  "volley-u21": "🏐", "volley-u18": "🏐", "volley-women-u20": "🏐", "volley-women-u18": "🏐", "volley-women-u18es1": "🏐", "volley-women-u18es2": "🏐",
  "football-u14": "⚽", "football-u13": "⚽", "football-u13b": "⚽", "football-u12": "⚽", "football-women-u17": "⚽", "football-women-u15": "⚽", "football-women-u15b": "⚽", "football-women-u12": "⚽",
  "basketball-u18": "🏀", "basketball-u16": "🏀", "basketball-u16b": "🏀", "basketball-women-u18": "🏀", "basketball-women-u16": "🏀", "basketball-women-u16b": "🏀",
  "basketball-amea": "🏀",
  "waterpolo-u18": "🤽", "waterpolo-u16": "🤽", "waterpolo-women-u20": "🤽", "waterpolo-women-u18": "🤽",
  "handball-u12": "🤾", "handball-women-u12": "🤾",
};
const KEEP_DAYS = 4;

function passwordOk(given) {
  const want = process.env.ADMIN_PASSWORD || "";
  if (!want || typeof given !== "string" || !given) return false;
  const h = (x) => crypto.createHash("sha256").update(x).digest();
  return crypto.timingSafeEqual(h(given), h(want));
}

async function findMatch(nt, db) {
  // Αγώνας της φόρμας που δεν έχει περάσει ακόμα στο πρόγραμμα.
  if (db) {
    for (const doc of await db.collection("custom").find({}).toArray()) {
      const m = customToMatch(doc);
      if (m.nt === nt) return m;
    }
  }
  const urls = [
    `https://raw.githubusercontent.com/GabrielChatzi/PAOK-calendar/data/matches.json?t=${Math.floor(Date.now() / 60000)}`,
    "https://paokalendar.gr/matches.json",
  ];
  for (const url of urls) {
    try {
      const r = await fetch(url, { headers: { "Cache-Control": "no-cache" } });
      if (r.ok) return ((await r.json()).matches || []).find((m) => m.nt === nt) || null;
    } catch { /* επόμενη */ }
  }
  throw new Error("Δεν διαβάστηκε το πρόγραμμα.");
}

// ---- Στατιστικά για τον διαχειριστή
export function summarizeDevices(docs, now = new Date()) {
  const day = 86400 * 1000, out = { total: docs.length, last7: {}, last30: {}, new7: {}, all: {} };
  const add = (o, k) => { o[k] = (o[k] || 0) + 1; o.total = (o.total || 0) + 1; };
  docs.forEach((d) => {
    const p = d.platform || "other";
    add(out.all, p);
    if (now - new Date(d.last) <= 7 * day) add(out.last7, p);
    if (now - new Date(d.last) <= 30 * day) add(out.last30, p);
    if (now - new Date(d.first) <= 7 * day) add(out.new7, p);
  });
  out.since = docs.reduce((a, d) => (!a || new Date(d.first) < a ? new Date(d.first) : a), null);
  return out;
}

// Θέματα ειδοποιήσεων: «s:<τμήμα>:<είδος>» ανά τμήμα και είδος· «m:<αγώνας>:…» μαζί, ως αγώνες που ακολουθούνται.
export function summarizeSubs(docs, service) {
  // Οι συνδρομές που ακύρωσε η συσκευή (gone) μετρούν χωριστά: δεν παίρνουν πια ειδοποιήσεις.
  const out = { total: 0, gone: 0, byService: {}, noTopics: 0, sections: {}, matchFollowers: 0, matchTopics: 0 };
  docs.forEach((d) => {
    if (d.gone) { out.gone++; return; }
    out.total++;
    const s = service(d.endpoint);
    out.byService[s] = (out.byService[s] || 0) + 1;
    const topics = d.topics || [];
    if (!topics.length) out.noTopics++;
    let followsMatch = false;
    topics.forEach((t) => {
      const [kind, id, what] = t.split(":");
      if (kind === "s") {
        const sec = (out.sections[id] = out.sections[id] || { devices: 0, pre: 0, time: 0, live: 0, result: 0 });
        sec[what] = (sec[what] || 0) + 1;
      } else if (kind === "e") {
        // Ατομικά αθλήματα: ως «ev:<άθλημα>» στον ίδιο πίνακα.
        const sec = (out.sections["ev:" + id] = out.sections["ev:" + id] || { devices: 0, pre: 0, time: 0, live: 0, result: 0 });
        sec[what] = (sec[what] || 0) + 1;
      } else if (kind === "m") { out.matchTopics++; followsMatch = true; }
    });
    // Συσκευές ανά τμήμα (με οποιοδήποτε είδος ειδοποίησης).
    new Set(topics.filter((t) => t.startsWith("s:")).map((t) => t.split(":")[1])).forEach((id) => out.sections[id].devices++);
    new Set(topics.filter((t) => t.startsWith("e:")).map((t) => "ev:" + t.split(":")[1])).forEach((id) => out.sections[id].devices++);
    if (followsMatch) out.matchFollowers++;
  });
  return out;
}

// Χρήση των καρτελών: άθροισμα των ημερήσιων εγγραφών («usage») για 7 και 30 μέρες, και πόσες συσκευές
// (που άνοιξαν την εφαρμογή τις τελευταίες 7 μέρες) έχουν διαλέξει «Τι ακολουθώ».
export function summarizeUsage(days, devices, now = new Date()) {
  const day = 86400 * 1000, out = { last7: {}, last30: {}, followSet: 0, active7: 0, avgFollows: 0 };
  days.forEach((d) => {
    const age = now - new Date(d._id + "T12:00:00Z");
    for (const [t, n] of Object.entries(d.tabs || {})) {
      if (age <= 7.5 * day) out.last7[t] = (out.last7[t] || 0) + n;
      if (age <= 30.5 * day) out.last30[t] = (out.last30[t] || 0) + n;
    }
  });
  let sum = 0;
  devices.forEach((d) => {
    if (now - new Date(d.last) > 7 * day) return;
    out.active7++;
    if (d.followSet) { out.followSet++; sum += d.follows || 0; }
  });
  out.avgFollows = out.followSet ? Math.round((sum / out.followSet) * 10) / 10 : 0;
  return out;
}

// Μεταβιβάσεις διαρκείας (api/tx.js): όσοι δίνουν και όσοι ζητούν, ανά αγώνα. Ο ΑΦΜ δεν επιστρέφεται.
async function txOverview(db) {
  const now = Date.now(), nowD = new Date(now), DAY = 24 * 3600 * 1000;
  const since = new Date(now - 2 * DAY);
  const [offers, claims] = await Promise.all([
    db.collection("tx_offers").find({ matchStart: { $gte: since } }, { projection: { afm: 0, sent: 0, altNotified: 0 } }).toArray(),
    db.collection("tx_claims").find({ matchStart: { $gte: since } }).toArray(),
  ]);
  const all = await db.collection("tx_users").find({ demo: { $ne: true } },
    { projection: { nick: 1, created: 1, tokens: 1, loginUntil: 1, pinHash: 1, pinLockUntil: 1, blocked: 1, email: 1, emailPending: 1, emailCodeUntil: 1 } }).sort({ created: -1 }).toArray();
  const users = new Map(all.map((u) => [u._id, u]));
  const withPush = new Set(await db.collection("tx_push").distinct("userId"));
  const nick = (id) => (id ? (users.get(id)?.nick || "—") : "");
  // Κανάλι ειδοποίησης: push, επιβεβαιωμένο email ή email που έγραψε σε φόρμα (ισχύει 7 μέρες).
  const reach = (id) => withPush.has(id) || Boolean(users.get(id)?.email) || (Boolean(users.get(id)?.emailPending) && users.get(id).emailCodeUntil > nowD);
  const byMatch = {};
  const slot = (o) => (byMatch[o.matchId] ??= { nt: o.matchId, section: o.section, start: o.matchStart, offers: [], claims: [] });
  for (const o of offers) {
    slot(o).offers.push({
      id: o._id, owner: nick(o.ownerId), ownerPush: withPush.has(o.ownerId), recipientPush: withPush.has(o.recipientId), gate: o.gate || "", block: o.block || "", row: o.row || "", seat: o.seat || "", note: o.note || "",
      status: o.status, step: o.step || "", late: Boolean(o.late), due: o.due || null, recipient: nick(o.recipientId),
      created: o.created, updated: o.updated,
    });
  }
  for (const c of claims) {
    slot(c).claims.push({
      id: c._id, nick: nick(c.userId), push: withPush.has(c.userId), gate: c.gate || "", status: c.status, rescued: Boolean(c.rescued), priority: c.priority, created: c.created, updated: c.updated,
    });
  }
  const matches = Object.values(byMatch).sort((a, b) => new Date(a.start) - new Date(b.start));
  const flags = new Map((await db.collection("tx_flags").find({ _id: { $in: matches.map((m) => m.nt) } }).toArray()).map((f) => [f._id, f]));
  for (const m of matches) {
    m.pushFirst = Boolean(flags.get(m.nt)?.pushFirst);
    m.waitingPush = m.claims.filter((c) => c.status === "waiting" && c.push).length;
  }
  for (const m of matches) {
    m.offers.sort((a, b) => new Date(a.created) - new Date(b.created));
    m.claims.sort((a, b) => new Date(a.priority) - new Date(b.priority));
  }

  // Τι θέλει προσοχή (μόνο για αγώνες που δεν έχουν γίνει).
  const closeAt = (start) => new Intl.DateTimeFormat("el-GR", { timeZone: "Europe/Athens", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date(new Date(start).getTime() - 6 * 3600 * 1000));
  const attention = [];
  const H = 3600 * 1000;
  for (const m of matches) {
    const start = new Date(m.start).getTime();
    if (start <= now) continue;
    const waiting = m.claims.filter((c) => c.status === "waiting");
    const free = m.offers.filter((o) => o.status === "open");
    for (const o of m.offers) {
      const due = o.due ? new Date(o.due).getTime() : 0;
      if (o.status === "assigned" && o.step === "transfer" && o.late) attention.push({ level: "high", nt: m.nt, offer: o.id, kind: "late-owner",
        text: `Ο κάτοχος @${o.owner} δεν έχει πατήσει «Έκανα τη μεταβίβαση» για τον @${o.recipient}. Ο @${o.recipient} μπήκε πρώτος στη λίστα· αν ο κάτοχος τη στείλει ως τις ${closeAt(m.start)}, την κρατά.` });
      else if (o.status === "assigned" && o.step === "afm" && due && due - now < H) attention.push({ level: "mid", nt: m.nt, offer: o.id, kind: "afm-soon", text: `Ο @${o.recipient} δεν έχει στείλει ΑΦΜ (λήγει σύντομα)` });
    }
    if (free.length && !waiting.length && start - now < 48 * H) attention.push({ level: "low", nt: m.nt, kind: "free", text: `${free.length} ελεύθερ${free.length === 1 ? "η θέση" : "ες θέσεις"} χωρίς κανέναν στη λίστα` });
    if (waiting.length && !free.length && start - now < 72 * H && !m.offers.some((o) => ["assigned", "transferred"].includes(o.status))) {
      attention.push({ level: "low", nt: m.nt, kind: "demand", text: `${waiting.length} ζητούν θέση και δεν έχει δοθεί καμία` });
    }
  }
  for (const u of all) if (u.pinLockUntil > nowD) attention.push({ level: "mid", nick: u.nick, kind: "pin-locked", text: `Κλείδωσε το PIN του @${u.nick} (λάθος προσπάθειες)` });
  const order = { high: 0, mid: 1, low: 2 };
  attention.sort((a, b) => order[a.level] - order[b.level]);

  // Αριθμοί: σύνολα και ανά μέρα (14 μέρες, ώρα Ελλάδας).
  const O = db.collection("tx_offers"), C = db.collection("tx_claims");
  const [offerStats, claimStats] = await Promise.all([
    O.aggregate([{ $match: { ownerId: { $not: /^demo/ } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]).toArray(),
    C.aggregate([{ $match: { userId: { $not: /^demo/ } } }, { $group: { _id: "$status", n: { $sum: 1 } } }]).toArray(),
  ]);
  const by = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.n]));
  const os = by(offerStats), cs = by(claimStats);
  const done = (os.received || 0) + (os.closed || 0) + (os.transferred || 0); // χωρίς «Το πήρα»: η μεταβίβαση είναι η ολοκλήρωση
  const given = Object.entries(os).filter(([k]) => k !== "withdrawn").reduce((n, [, v]) => n + v, 0);
  const from = new Date(now - 13 * DAY);
  const day = (field) => ({ $dateToString: { format: "%Y-%m-%d", date: "$" + field, timezone: "Europe/Athens" } });
  const series = async (col, match, field) => Object.fromEntries((await db.collection(col).aggregate([
    { $match: { ...match, [field]: { $gte: from } } }, { $group: { _id: day(field), n: { $sum: 1 } } }]).toArray()).map((r) => [r._id, r.n]));
  const [dUsers, dOffers, dClaims, dDone] = await Promise.all([
    series("tx_users", { demo: { $ne: true } }, "created"),
    series("tx_offers", { ownerId: { $not: /^demo/ } }, "created"),
    series("tx_claims", { userId: { $not: /^demo/ } }, "created"),
    series("tx_offers", { ownerId: { $not: /^demo/ }, status: { $in: ["transferred", "received", "closed"] } }, "updated"),
  ]);
  const days = [];
  for (let t = from.getTime(); t <= now + 1; t += DAY) {
    const k = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date(t));
    days.push({ day: k, users: dUsers[k] || 0, offers: dOffers[k] || 0, claims: dClaims[k] || 0, done: dDone[k] || 0 });
  }
  const stats = {
    users: all.length, newUsers7: all.filter((u) => now - new Date(u.created).getTime() < 7 * DAY).length,
    noPin: all.filter((u) => !u.pinHash).length, withEmail: all.filter((u) => u.email).length, blocked: all.filter((u) => u.blocked).length,
    given, done, rate: given ? Math.round((100 * done) / given) : 0,
    waitingNow: claims.filter((c) => c.status === "waiting" && new Date(c.matchStart).getTime() > now).length,
    givingNoPush: offers.filter((o) => ["open", "assigned"].includes(o.status) && new Date(o.matchStart).getTime() > now && !withPush.has(o.ownerId)).length,
    waitingNoPush: claims.filter((c) => c.status === "waiting" && new Date(c.matchStart).getTime() > now && !withPush.has(c.userId)).length,
    freeNow: offers.filter((o) => o.status === "open" && new Date(o.matchStart).getTime() > now).length,
    inProgress: offers.filter((o) => ["assigned", "transferred"].includes(o.status) && new Date(o.matchStart).getTime() > now).length,
    claimsDone: cs.done || 0, expired: (cs.expired || 0) + (cs.timedout || 0),
  };
  // Κανάλια ειδοποίησης όλων των χρηστών: μόνο push, μόνο email, και τα δύο, κανένα.
  const ch = { push: 0, email: 0, both: 0, none: 0 };
  for (const u of all) {
    const p = withPush.has(u._id), e = Boolean(u.email);
    ch[p && e ? "both" : p ? "push" : e ? "email" : "none"]++;
  }
  stats.channels = ch;

  // Όλοι οι χρήστες, με το πόσες θέσεις έδωσαν / λίστες μπήκαν (για να βρεθεί π.χ. διπλός λογαριασμός).
  const count = async (col, field) => Object.fromEntries((await db.collection(col).aggregate([
    { $group: { _id: "$" + field, n: { $sum: 1 } } }]).toArray()).map((r) => [r._id, r.n]));
  const [givenBy, askedBy] = await Promise.all([count("tx_offers", "ownerId"), count("tx_claims", "userId")]);
  const people = all.map((u) => ({ nick: u.nick, created: u.created, devices: 1 + (u.tokens?.length || 0),
    code: u.loginUntil > nowD, pin: Boolean(u.pinHash), email: Boolean(u.email), push: withPush.has(u._id), locked: u.pinLockUntil > nowD, blocked: Boolean(u.blocked),
    offers: givenBy[u._id] || 0, claims: askedBy[u._id] || 0 }));
  // Όσοι συμμετέχουν τώρα χωρίς κανένα κανάλι: δεν μαθαίνουν τίποτα αν δεν ανοίξουν τη σελίδα.
  const noChannel = [];
  for (const o of offers) if (["open", "assigned", "transferred"].includes(o.status) && new Date(o.matchStart).getTime() > now && !reach(o.ownerId))
    noChannel.push({ nick: nick(o.ownerId), role: "give", nt: o.matchId, start: o.matchStart, status: o.status, step: o.step || "" });
  for (const c of claims) if (["waiting", "assigned"].includes(c.status) && new Date(c.matchStart).getTime() > now && !reach(c.userId))
    noChannel.push({ nick: nick(c.userId), role: "seek", nt: c.matchId, start: c.matchStart, status: c.status, afm: Boolean(c.afm) });
  noChannel.sort((a, b) => new Date(a.start) - new Date(b.start) || (a.role === "give" ? -1 : 1));
  return { matches, users: people.length, people, attention, stats, days, noChannel };
}

// Όλο το ιστορικό ενός χρήστη (και ακυρωμένα / παλιά), για να φαίνεται τι έγινε. Χωρίς ΑΦΜ.
async function txUser(db, nick) {
  const u = await db.collection("tx_users").findOne({ nickLower: String(nick || "").trim().replace(/^@/, "").toLocaleLowerCase("el") },
    { projection: { nick: 1, created: 1, tokens: 1, prefs: 1, demo: 1, pinHash: 1, pinLockUntil: 1, blocked: 1, handoffs: 1, handoffUsed: 1 } });
  if (!u) return null;
  const [claims, offers, push] = await Promise.all([
    db.collection("tx_claims").find({ userId: u._id }).sort({ matchStart: -1 }).limit(50).toArray(),
    db.collection("tx_offers").find({ $or: [{ ownerId: u._id }, { recipientId: u._id }] }, { projection: { afm: 0, sent: 0 } })
      .sort({ matchStart: -1 }).limit(50).toArray(),
    db.collection("tx_push").countDocuments({ userId: u._id }),
  ]);
  const ids = [...new Set(offers.flatMap((o) => [o.ownerId, o.recipientId]).filter(Boolean))];
  const names = new Map((await db.collection("tx_users").find({ _id: { $in: ids } }, { projection: { nick: 1 } }).toArray()).map((x) => [x._id, x.nick]));
  return {
    nick: u.nick, created: u.created, devices: 1 + (u.tokens?.length || 0), push, prefs: u.prefs || {},
    pin: Boolean(u.pinHash), pinLocked: u.pinLockUntil > new Date() ? u.pinLockUntil : null, blocked: Boolean(u.blocked),
    // Αυτόματη σύνδεση εφαρμογής iPhone: πόσα κλειδιά ετοίμασε το Safari και πόσες φορές άνοιξε η εφαρμογή με αυτά.
    handoffs: (u.handoffs || []).length, handoffUsed: u.handoffUsed || 0,
    claims: claims.map((c) => ({ nt: c.matchId, section: c.section, start: c.matchStart, gate: c.gate || "", status: c.status,
      rescued: Boolean(c.rescued), offer: Boolean(c.offerId), created: c.created, updated: c.updated })),
    offers: offers.map((o) => ({ nt: o.matchId, section: o.section, start: o.matchStart, mine: o.ownerId === u._id,
      owner: names.get(o.ownerId) || "—", recipient: names.get(o.recipientId) || "", gate: o.gate || "", status: o.status,
      step: o.step || "", created: o.created, updated: o.updated })),
  };
}

// Μεταφορά όλων των θέσεων / λιστών από έναν λογαριασμό σε άλλον (π.χ. όποιος έφτιαξε νέο ψευδώνυμο σε
// άλλη συσκευή). Ο λογαριασμός «from» σβήνεται· οι συσκευές του (κλειδιά, ειδοποιήσεις) περνούν στον «to».
async function txMerge(db, fromNick, toNick) {
  const users = db.collection("tx_users");
  const find = (n) => users.findOne({ nickLower: String(n || "").trim().replace(/^@/, "").toLocaleLowerCase("el"), demo: { $ne: true } });
  const [a, b] = await Promise.all([find(fromNick), find(toNick)]);
  if (!a || !b) return { status: 404, error: `Δεν υπάρχει χρήστης @${!a ? fromNick : toNick}.` };
  if (a._id === b._id) return { status: 400, error: "Είναι ο ίδιος λογαριασμός." };
  const claims = db.collection("tx_claims");
  // Αν είναι και οι δύο στη λίστα του ίδιου αγώνα, κρατιέται η παλαιότερη θέση στη σειρά.
  const dup = await claims.find({ userId: { $in: [a._id, b._id] }, status: { $in: ["waiting", "assigned"] } }).toArray();
  const byMatch = {};
  for (const c of dup) (byMatch[c.matchId] ??= []).push(c);
  let dropped = 0;
  for (const list of Object.values(byMatch)) {
    if (list.length < 2) continue;
    list.sort((x, y) => (x.status === "assigned" ? -1 : y.status === "assigned" ? 1 : new Date(x.priority) - new Date(y.priority)));
    for (const c of list.slice(1)) if (c.status === "waiting") { await claims.updateOne({ _id: c._id }, { $set: { status: "cancelled", updated: new Date() } }); dropped++; }
  }
  const [o1, o2, c1, p1] = await Promise.all([
    db.collection("tx_offers").updateMany({ ownerId: a._id }, { $set: { ownerId: b._id } }),
    db.collection("tx_offers").updateMany({ recipientId: a._id }, { $set: { recipientId: b._id } }),
    claims.updateMany({ userId: a._id }, { $set: { userId: b._id } }),
    db.collection("tx_push").updateMany({ userId: a._id }, { $set: { userId: b._id } }),
  ]);
  const keys = [a.tokenHash, ...(a.tokens || [])].filter(Boolean);
  await users.deleteOne({ _id: a._id });
  if (keys.length) await users.updateOne({ _id: b._id }, { $push: { tokens: { $each: keys, $slice: -10 } } });
  if (!b.prefs && a.prefs) await users.updateOne({ _id: b._id }, { $set: { prefs: a.prefs } });
  return { status: 200, from: a.nick, to: b.nick, offers: o1.modifiedCount + o2.modifiedCount, claims: c1.modifiedCount, devices: p1.modifiedCount, dropped };
}

async function stats(db) {
  const { service } = await import("./health.js");
  const [devices, subsDocs] = await Promise.all([
    db.collection("devices").find({}, { projection: { platform: 1, first: 1, last: 1, followSet: 1, follows: 1 } }).toArray(),
    db.collection("subs").find({}, { projection: { endpoint: 1, topics: 1, gone: 1 } }).toArray(),
  ]);
  const since = new Date(Date.now() - 31 * 86400 * 1000).toISOString().slice(0, 10);
  const days = await db.collection("usage").find({ _id: { $gte: since } }).toArray().catch(() => []);
  return { installs: summarizeDevices(devices), push: summarizeSubs(subsDocs, service), usage: summarizeUsage(days, devices), at: new Date() };
}

// ---- Αγώνες της φόρμας «Νέος αγώνας»
const shortId = (uid) => crypto.createHash("sha1").update(uid).digest("hex").slice(0, 10);  // ίδιο με match_topic_id

// Η ώρα Ελλάδας ως ISO με τη σωστή μετατόπιση (+02:00 / +03:00) για εκείνη τη μέρα.
export function athensIso(date, time) {
  const [y, mo, d] = date.split("-").map(Number), [h, mi] = (time || "18:00").split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Athens", hour12: false, year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  const off = Math.round((shown - guess) / 60000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date}T${pad(h)}:${pad(mi)}:00+${pad(Math.floor(off / 60))}:${pad(off % 60)}`;
}

// Μια εγγραφή της συλλογής στη μορφή του matches.json.
// Η διεύθυνση δίνει εικόνα; Όχι όταν απαντά με σελίδα (π.χ. ανάρτηση στο Facebook). Αν η πηγή δεν απαντά
// (μπλοκάρει τα αυτόματα αιτήματα), την αφήνουμε: στο κινητό μπορεί να φορτώνει κανονικά.
export async function looksLikeImage(url, fetcher = fetch) {
  try {
    const r = await fetcher(url, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return true;
    return /^image\//.test(r.headers.get("content-type") || "");
  } catch {
    return true;
  }
}

// Σήμα αντιπάλου (συλλογή «crests»): ένα ανά άθλημα και όνομα, όπως το γράφει η πηγή.
export function parseCrest(x, needUrl = true) {
  if (!x || typeof x !== "object") return { error: "Λείπει το σήμα." };
  const sport = String(x.sport ?? "").trim().slice(0, 40), name = String(x.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!sport || !name) return { error: "Λείπει η ομάδα." };
  const url = String(x.url ?? "").trim();
  if (needUrl) {
    if (!url) return { error: "Βάλε διεύθυνση εικόνας ή διάλεξε φωτογραφία." };
    if (/^data:/.test(url) ? !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url) || url.length > 120000
      : !/^https:\/\/[^\s"'<>]+$/.test(url) || url.length > 600) return { error: "Η εικόνα δεν είναι έγκυρη (https://… ή φωτογραφία ως 80 KB)." };
  }
  return { id: `${sport}|${name}`, sport, name, url };
}

export function customToMatch(doc) {
  const uid = `${doc.section}-custom-${doc._id}`;
  const m = {
    section: doc.section, uid, nt: shortId(uid), custom: doc._id, start: athensIso(doc.date, doc.time), timeKnown: !!doc.time,
    home: doc.paokHome ? "ΠΑΟΚ" : doc.opponent, away: doc.paokHome ? doc.opponent : "ΠΑΟΚ", paokHome: doc.paokHome,
    venue: doc.venue || "", competition: doc.competition || "", round: doc.round || "", score: "", tv: "", tvUrl: "", url: "",
    homeLogo: "", awayLogo: "",
  };
  if (Number.isInteger(doc.us) && Number.isInteger(doc.them)) m.score = doc.paokHome ? `${doc.us}-${doc.them}` : `${doc.them}-${doc.us}`;
  return m;
}

// Ο αγώνας από τη φόρμα, ελεγμένος· σε λάθος { error }.
export function parseCustom(x) {
  if (!x || typeof x !== "object") return { error: "Λείπει ο αγώνας." };
  const text = (v, n) => String(v ?? "").trim().slice(0, n);
  const c = {
    section: text(x.section, 40), date: text(x.date, 10), time: text(x.time, 5), paokHome: x.paokHome !== false,
    opponent: text(x.opponent, 60), venue: text(x.venue, 80), competition: text(x.competition, 80), round: text(x.round, 60),
  };
  if (!/^[a-z0-9-]+$/.test(c.section)) return { error: "Διάλεξε ομάδα." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || Number.isNaN(Date.parse(c.date))) return { error: "Διάλεξε ημερομηνία." };
  if (c.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)) return { error: "Η ώρα θέλει μορφή 15:30." };
  if (!c.opponent) return { error: "Γράψε τον αντίπαλο." };
  if (/^\s*(ΠΑΟΚ|PAOK)\s*$/i.test(c.opponent)) return { error: "Ο αντίπαλος δεν μπορεί να είναι ο ΠΑΟΚ." };
  const has = (v) => v !== undefined && v !== null && v !== "";
  if (has(x.us) || has(x.them)) {
    const us = Number(x.us), them = Number(x.them);
    if (![us, them].every((n) => Number.isInteger(n) && n >= 0 && n <= 300)) return { error: "Το σκορ θέλει δύο αριθμούς (ή κανέναν)." };
    c.us = us; c.them = them;
  } else { c.us = null; c.them = null; }
  if (x.id != null && !/^[0-9a-f]{12}$/.test(String(x.id))) return { error: "Άγνωστος αγώνας." };
  c.id = x.id ? String(x.id) : crypto.randomBytes(6).toString("hex");
  return c;
}

// ---- Ατομικά αθλήματα: διοργανώσεις (συλλογή «events», βλ. events.py). Τα κλειδιά όπως στο SPORTS του events.py.
export const EVENT_SPORTS = ["athletics", "swimming", "finswimming", "weightlifting", "wrestling", "boxing", "judo",
  "taekwondo", "kickboxing", "sambo", "cycling", "chess"];

// Η διοργάνωση από τη φόρμα, ελεγμένη· σε λάθος { error }. id: δικό της (νέα) ή μιας αυτόματης (αλλαγή της).
export function parseCompetition(x) {
  if (!x || typeof x !== "object") return { error: "Λείπει η διοργάνωση." };
  const line = (v, n) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, n);
  const lines = (v, n) => String(v ?? "").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n").slice(0, n);
  const e = {
    sport: line(x.sport, 20), title: line(x.title, 120), start: line(x.start, 10), end: line(x.end, 10) || line(x.start, 10),
    time: line(x.time, 5), venue: line(x.venue, 100), athletes: lines(x.athletes, 800), results: lines(x.results, 1500),
    para: x.para === true, url: line(x.url, 300),
  };
  if (!EVENT_SPORTS.includes(e.sport)) return { error: "Διάλεξε άθλημα." };
  if (!e.title) return { error: "Γράψε το όνομα της διοργάνωσης." };
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(e.start) || Number.isNaN(Date.parse(e.start))) return { error: "Διάλεξε ημερομηνία έναρξης." };
  if (!day.test(e.end) || Number.isNaN(Date.parse(e.end))) return { error: "Η ημερομηνία λήξης δεν είναι σωστή." };
  if (e.end < e.start) return { error: "Η λήξη είναι πριν από την έναρξη." };
  if ((Date.parse(e.end) - Date.parse(e.start)) / 86400000 > 31) return { error: "Μια διοργάνωση κρατά ως έναν μήνα." };
  if (e.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)) return { error: "Η ώρα θέλει μορφή 15:30." };
  if (e.url && !/^https?:\/\/[^\s"'<>]+$/i.test(e.url)) return { error: "Ο σύνδεσμος θέλει να ξεκινά με https://" };
  if (x.id != null && !/^[0-9a-f]{12}$/.test(String(x.id))) return { error: "Άγνωστη διοργάνωση." };
  e.id = x.id ? String(x.id) : crypto.randomBytes(6).toString("hex");
  return e;
}

// Πληροφορίες αγώνα από τη φόρμα, ελεγμένες· σε λάθος { error }.
export function parseInfo(x) {
  if (!x || typeof x !== "object") return { error: "Λείπουν οι πληροφορίες." };
  const text = (v, n) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, n);
  const i = { tv: text(x.tv, 60), tvUrl: text(x.tvUrl, 300), time: text(x.time, 5), venue: text(x.venue, 80),
    status: ["postponed", "cancelled", "abandoned"].includes(x.status) ? x.status : "", reason: text(x.reason, 80) };
  if (!i.status) i.reason = "";
  if (i.tvUrl && !/^https?:\/\/[^\s"'<>]+$/i.test(i.tvUrl)) return { error: "Ο σύνδεσμος θέλει να ξεκινά με https://" };
  if (i.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(i.time)) return { error: "Η ώρα θέλει μορφή 15:30." };
  if (!i.tv && !i.tvUrl && !i.time && !i.venue && !i.status) return { error: "Γράψε τουλάχιστον μία πληροφορία." };
  return i;
}

// Το κλειδί «once» για ένα σκορ σε εξέλιξη: το ίδιο φτιάχνει και το live.py για τα γκολ.
export function scoreKey(nt, home, away) {
  return `${nt}-s${home}-${away}`;
}

// Τα γεγονότα της φόρμας, με τους ίδιους τίτλους και τα ίδια κλειδιά «once» με το live.py
// (once_key), ώστε όποια συσκευή πήρε κάτι από εδώ να μην το ξαναπάρει από το live, και ανάποδα.
//   start       Ξεκίνησε
//   goal        ΓΚΟΛ ΤΟΥ ΠΑΟΚ! / Γκολ: (αντίπαλος) με το νέο σκορ· side: ποιος σκόραρε, minute, scorer·
//               στο μπάσκετ points 1–3: ΒΟΛΗ / ΚΑΛΑΘΙ / ΤΡΙΠΟΝΤΟ (του αντιπάλου: Βολή / Καλάθι / Τρίποντο)
//   disallowed  Ακυρώθηκε γκολ, με το σκορ μετά την ακύρωση
//   red         Κόκκινη κάρτα· side, minute, scorer (ο παίκτης ή η παίκτρια)
//   half        Ημίχρονο
//   second      Ξεκίνησε το 2ο ημίχρονο
//   et, pens    Πάμε παράταση / Πάμε στα πέναλτι
//   pstart      αρχή περιόδου ή σετ (period: 1–5)
//   period      τέλος περιόδου ή σετ (period: 1–5, set: πόντοι του σετ στο βόλεϊ)
//   score       σκορ τώρα, με σημείωση· στο βόλεϊ και με τους πόντους του σετ (set, period)
//   final       Τελικό
//   custom      ελεύθερη: title και body όπως τα γράφει ο διαχειριστής (κενός τίτλος → το σκορ)
export const EVENTS = ["start", "goal", "disallowed", "red", "half", "second", "et", "pens", "pstart", "period",
  "score", "final", "custom"];

// Το άθλημα του τμήματος, και για Γυναικών, ακαδημίες και ΑμεΑ (volley-women-u18 → volley).
const sport = (section) => String(section || "").split("-")[0];

// Ο τίτλος για το τέλος της περιόδου n, όπως στο live.py.
export function periodLabel(section, n) {
  const s = sport(section);
  if (s === "volley") return `Τέλος ${n}ου σετ`;
  if (n === 2) return "Ημίχρονο";
  if (n === 4) return s === "waterpolo" ? "Ισοπαλία, πάμε στα πέναλτι" : "Ισοπαλία, πάμε παράταση";
  return n <= 4 ? `Τέλος ${n}ης περιόδου` : "Τέλος παράτασης";
}

// Ο τίτλος για την αρχή της περιόδου ή του σετ n.
export function periodStartLabel(section, n) {
  if (sport(section) === "volley") return n >= 5 ? "Ξεκίνησε το τάι-μπρέικ" : `Ξεκίνησε το ${n}ο σετ`;
  return n >= 5 ? "Ξεκίνησε η παράταση" : `Ξεκίνησε η ${n}η περίοδος`;
}

function paokScored(m, side) {
  if (typeof m.paokHome === "boolean") return side === "home" ? m.paokHome : !m.paokHome;
  return /ΠΑΟΚ|PAOK/i.test(side === "home" ? m.home : m.away);
}

// «23» → «23'», «45+2» → «45+2'»· ό,τι άλλο μένει όπως γράφτηκε.
function minuteText(x) {
  const t = String(x || "").trim();
  return /^\d+(\+\d+)?$/.test(t) ? `${t}'` : t;
}

export function message(m, e) {
  const emoji = EMOJI[m.section] || EMOJI[sport(m.section)] || "";
  const score = `${m.home} ${e.home}–${e.away} ${m.away}`;
  const note = e.note ? ` (${e.note})` : "";
  const comp = m.competition || "";
  const url = `/#/m/${m.nt}`;
  const topics = (kinds) => kinds.flatMap((k) => [`s:${m.section}:${k}`, `m:${m.nt}:${k}`]);
  const event = e.event || (e.final ? "final" : "score");
  const volley = sport(m.section) === "volley";
  if (event === "final") {
    return {
      topics: topics(["result", "live"]), once: `${m.nt}-result`, label: "Τελικό",
      payload: { title: `${emoji} Τελικό: ${score}${note}`, body: [comp, m.round].filter(Boolean).join(", "),
        url, tag: `${m.nt}-result` },
    };
  }
  // Σε εξέλιξη: σε όσους θέλουν το live· στα τμήματα χωρίς live, σε όσους θέλουν την υπενθύμιση
  // (όπως και η ειδοποίηση έναρξης). Χωρίς tag, όπως οι αυτόματες: η μία δεν σβήνει την άλλη.
  const live = (title, body, once, label) => ({
    topics: topics(m.live ? ["live"] : ["live", "pre"]), once, label,
    payload: { title: `${emoji} ${title}`, body, url },
  });
  const who = [minuteText(e.minute), e.scorer].filter(Boolean).join(" ");
  if (event === "start") return live(`Ξεκίνησε: ${m.home} – ${m.away}`, comp, `${m.nt}-start`, "Ξεκίνησε");
  if (event === "goal") {
    const word = sport(m.section) !== "basketball" ? "ΓΚΟΛ"
      : e.points === 3 ? "ΤΡΙΠΟΝΤΟ" : e.points === 1 ? "ΒΟΛΗ" : "ΚΑΛΑΘΙ";
    const label = word === "ΓΚΟΛ" ? "Γκολ" : word === "ΤΡΙΠΟΝΤΟ" ? "Τρίποντο" : word === "ΒΟΛΗ" ? "Βολή" : "Καλάθι";
    // Με κεφαλαία και θαυμαστικό μόνο όταν σκοράρει ο ΠΑΟΚ· ο αντίπαλος απλά «Γκολ: …», «Καλάθι: …».
    return live(paokScored(m, e.side) ? `${word} ΤΟΥ ΠΑΟΚ! ${score}` : `${label}: ${score}`, who || comp,
      scoreKey(m.nt, e.home, e.away), [label, minuteText(e.minute)].filter(Boolean).join(" "));
  }
  if (event === "disallowed") {
    return live(`Ακυρώθηκε γκολ: ${score}`, e.note || comp, `${m.nt}-x${e.home}-${e.away}`, "Ακυρώθηκε γκολ");
  }
  if (event === "red") {
    const r = live(`Κόκκινη κάρτα (${m[e.side]}): ${score}`, who || comp, undefined, "Κόκκινη κάρτα");
    r.payload.title = `🟥 ${r.payload.title.replace(`${emoji} `, "")}`;  // η κάρτα στη θέση του emoji του αθλήματος
    return r;
  }
  if (event === "half") return live(`Ημίχρονο: ${score}`, comp, `${m.nt}-ht`, "Ημίχρονο");
  if (event === "second") return live(`Ξεκίνησε το 2ο ημίχρονο: ${score}`, comp, `${m.nt}-h2`, "2ο ημίχρονο");
  if (event === "et") return live(`Πάμε παράταση: ${score}`, comp, `${m.nt}-et`, "Παράταση");
  if (event === "pens") return live(`Πάμε στα πέναλτι: ${score}`, comp, `${m.nt}-pens`, "Πέναλτι");
  if (event === "pstart") {
    const what = periodStartLabel(m.section, e.period);
    return live(`${what}: ${score}`, comp, `${m.nt}-ps${e.period}`, what.replace(/^Ξεκίνησε (η |το )?/, ""));
  }
  if (event === "period") {
    const what = periodLabel(m.section, e.period);
    const pts = volley && e.set ? ` (${e.set.home}–${e.set.away})` : "";
    const once = what === "Ημίχρονο" ? `${m.nt}-ht` : `${m.nt}-${volley ? "set" : "p"}${e.period}`;
    return live(`${what}${pts}: ${score}`, comp, once, what);
  }
  if (event === "custom") {
    return live(e.title || score, e.body || comp, undefined, "Σε εξέλιξη");
  }
  // Σκορ τώρα· στο βόλεϊ μαζί με τους πόντους του σετ που παίζεται.
  // (όχι όταν μια ομάδα έφτασε τα 3 σετ: ο αγώνας τελείωσε, δεν υπάρχει επόμενο σετ)
  if (volley && e.set && Math.max(e.home, e.away) < 3) {
    const n = e.period || e.home + e.away + 1;
    return live(`${score} (${e.set.home}–${e.set.away} στο ${n}ο σετ)`, e.note || comp,
      `${scoreKey(m.nt, e.home, e.away)}-p${n}-${e.set.home}-${e.set.away}`, `${n}ο σετ ${e.set.home}–${e.set.away}`);
  }
  return live(score, e.note || "Σκορ τώρα", scoreKey(m.nt, e.home, e.away), e.note || "Σε εξέλιξη");
}

// Το γεγονός από το αίτημα, ελεγμένο· σε λάθος { error }.
export function parseEvent(body) {
  const event = EVENTS.includes(body.event) ? body.event : body.final ? "final" : "score";
  const home = Number(body.home), away = Number(body.away);
  if (![home, away].every((x) => Number.isInteger(x) && x >= 0 && x <= 300)) {
    return { error: "Το σκορ πρέπει να είναι δύο αριθμοί." };
  }
  const text = (x, n) => String(x ?? "").trim().slice(0, n);
  const e = { event, home, away, final: event === "final", note: text(body.note, 80) };
  if (["goal", "disallowed", "red"].includes(event)) {
    if (body.side !== "home" && body.side !== "away") return { error: "Διάλεξε ομάδα." };
    e.side = body.side;
  }
  if (event === "goal" || event === "red") { e.minute = text(body.minute, 10); e.scorer = text(body.scorer, 40); }
  if (event === "goal") e.points = [1, 2, 3].includes(Number(body.points)) ? Number(body.points) : 1;
  if (event === "custom") { e.title = text(body.title, 100); e.body = text(body.body, 140); }
  if (body.period != null && body.period !== "") {
    e.period = Number(body.period);
    if (!Number.isInteger(e.period) || e.period < 1 || e.period > 5) return { error: "Διάλεξε περίοδο." };
  }
  if ((event === "period" || event === "pstart") && !e.period) return { error: "Διάλεξε περίοδο." };
  const sh = Number(body.set?.home), sa = Number(body.set?.away);
  if (body.set && [sh, sa].every((x) => Number.isInteger(x) && x >= 0 && x <= 99)) e.set = { home: sh, away: sa };
  return e;
}

// ---- Σκόρερ αγώνα (συλλογή «goals», _id: nt). Για όλα τα τμήματα, μαζί με ακαδημίες.
// Ποδόσφαιρο, σάλας, χάντμπολ, πόλο: γκολ, ένα ανά γραμμή «45+1 Όνομα» (με «πεν» ή «αυτ»), ή «Όνομα 7» για πολλά
// γκολ χωρίς λεπτά. Μπάσκετ, βόλεϊ: πόντοι, «Όνομα 18». Κάθε γραμμή: {name, min?, n?, pen?, og?}.
export const POINTS_SPORTS = ["basketball", "volley"];
export function pointsSport(section) { return POINTS_SPORTS.includes(sport(section).split("-")[0]); }

export function parseScorerLines(text, points) {
  const out = [];
  for (const raw of String(text ?? "").replace(/\r/g, "").split("\n").slice(0, 60)) {
    let l = raw.trim().replace(/\s+/g, " ");
    if (!l) continue;
    const g = {};
    const pen = /\s+\(?(πεν|πέν|πέναλτι|pen)\.?\)?$/i, og = /\s+\(?(αυτ|αυτογκόλ|og)\.?\)?$/i;
    if (pen.test(l)) { g.pen = true; l = l.replace(pen, ""); }
    if (og.test(l)) { g.og = true; l = l.replace(og, ""); }
    let m = /^(\d{1,3}(?:\+\d{1,2})?)['΄’]?\s+(.+)$/.exec(l);
    if (m && !points) { g.min = m[1]; l = m[2]; }
    m = /^(.+?)\s+[x×]?(\d{1,3})$/.exec(l);
    if (m) { l = m[1]; g.n = Number(m[2]); }
    g.name = l.replace(/[–-]\s*$/, "").trim().slice(0, 40);
    if (!g.name) return { error: `Δεν καταλαβαίνω τη γραμμή «${raw.trim()}».` };
    if (points && !g.n) return { error: `Γράψε τους πόντους: «${g.name} 12».` };
    if (g.n === 1 && !points) delete g.n;
    out.push(g);
  }
  return out;
}

export function parseGoals(body, section) {
  const points = pointsSport(section);
  const home = parseScorerLines(body.homeText, points);
  if (home.error) return home;
  const away = parseScorerLines(body.awayText, points);
  if (away.error) return away;
  return { home, away, points };
}

// ---- Ιστορικό αλλαγών (συλλογή «audit»): κάθε αλλαγή του διαχειριστή με την προηγούμενη μορφή του εγγράφου,
// ώστε να αναιρείται με ένα πάτημα. Η αλλαγή γίνεται κανονικά από το handle(). εδώ μόνο φωτογραφίζεται πριν και μετά.
const AUDIT_COLL = {
  score: "admin", clear: "admin", "info-save": "info", "info-clear": "info", "goals-save": "goals",
  "match-save": "custom", "match-delete": "custom", "crest-save": "crests", "crest-delete": "crests",
  "event-save": "events", "event-delete": "events",
};
export function auditTarget(body) {
  const coll = AUDIT_COLL[body?.action];
  if (!coll || body.dry) return null;
  let id = "";
  if (coll === "admin" || coll === "info" || coll === "goals") id = String(body.nt || "");
  else if (body.action === "match-save" || body.action === "event-save") {
    const x = body.action === "match-save" ? body.match : body.event;
    if (!x || typeof x !== "object") return null;
    // Νέο: το κλειδί δίνεται από εδώ, για να ξέρουμε ποιο έγγραφο να φωτογραφίσουμε.
    if (x.id == null || x.id === "") x.id = crypto.randomBytes(6).toString("hex");
    id = String(x.id);
  } else if (coll === "crests") {
    const c = parseCrest(body.crest, false);
    if (c.error) return null;
    id = c.id;
  } else id = String(body.id || "");
  return id ? { coll, id } : null;
}
// Σύντομη περιγραφή για τη λίστα του ιστορικού.
export function auditLabel(action, before, after) {
  const d = after || before || {};
  const sc = (x) => (x && x.home != null ? `${x.home}-${x.away}` : "");
  switch (action) {
    case "score": return `Σκορ ${sc(after)}${after?.final ? " (τελικό)" : ""}${before ? ` · ήταν ${sc(before)}${before.final ? " τελικό" : ""}` : ""}`;
    case "clear": return `Σβήσιμο σκορ ${sc(before)}`;
    case "info-save": return "Πληροφορίες: " + [after?.status && ({ postponed: "Αναβλήθηκε", cancelled: "Ματαιώθηκε", abandoned: "Διακόπηκε" })[after.status],
      ...["time", "tv", "venue"].map((k) => after?.[k])].filter(Boolean).join(", ");
    case "info-clear": return "Σβήσιμο πληροφοριών";
    case "goals-save": return after ? `Σκόρερ: ${(after.home || []).length + (after.away || []).length} γραμμές` : "Σβήσιμο σκόρερ";
    case "match-save": return `${before ? "Αλλαγή" : "Νέος"} αγώνας: ${d.opponent || ""} ${d.date || ""}${d.us != null && d.us !== "" ? ` (${d.us}-${d.them})` : ""}`.trim();
    case "match-delete": return `Διαγραφή αγώνα: ${d.opponent || ""} ${d.date || ""}`.trim();
    case "crest-save": return `Σήμα: ${d.name || ""}`;
    case "crest-delete": return `Διαγραφή σήματος: ${d.name || ""}`;
    case "event-save": return `${before ? "Αλλαγή" : "Νέα"} διοργάνωση: ${d.title || ""}`;
    case "event-delete": return `${after?.hidden ? "Κρύψιμο" : "Διαγραφή"} διοργάνωσης: ${d.title || ""}`;
    default: return action;
  }
}
const strip = (doc) => {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  if (typeof rest.url === "string" && rest.url.startsWith("data:")) rest.url = rest.url.slice(0, 40) + "…";  // όχι εικόνες στο ιστορικό
  return rest;
};
let auditIndexed = false;
async function auditList(db) {
  const docs = await db.collection("audit").find({}).sort({ at: -1 }).limit(80).toArray();
  return docs.map((d) => ({ id: String(d._id), at: d.at, action: d.action, coll: d.coll, target: d.target, label: d.label,
    nt: d.nt || null, section: d.section || null, undone: !!d.undone, canUndo: !d.undone && d.restorable !== false }));
}
async function undo(db, id) {
  const { ObjectId } = await import("mongodb");
  let _id;
  try { _id = new ObjectId(String(id)); } catch { return { status: 400, body: { error: "Άγνωστη αλλαγή." } }; }
  const a = await db.collection("audit").findOne({ _id });
  if (!a) return { status: 404, body: { error: "Η αλλαγή δεν βρέθηκε." } };
  if (a.undone) return { status: 400, body: { error: "Έχει ήδη αναιρεθεί." } };
  if (a.restorable === false) return { status: 400, body: { error: "Αυτή η αλλαγή δεν αναιρείται (εικόνα σήματος)." } };
  const col = db.collection(a.coll);
  if (a.before) await col.replaceOne({ _id: a.target }, { ...a.before, at: new Date() }, { upsert: true });
  else await col.deleteOne({ _id: a.target });
  await db.collection("audit").updateOne({ _id }, { $set: { undone: true, undoneAt: new Date() } });
  return { status: 200, body: { ok: true } };
}
const REPO_API = "https://api.github.com/repos/GabrielChatzi/PAOK-calendar/actions/workflows/update.yml";
async function runUpdate() {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return { status: 503, body: { error: "Λείπει το GITHUB_DISPATCH_TOKEN στη Vercel (fine-grained token με Actions: read & write για το PAOK-calendar)." } };
  const r = await fetch(REPO_API + "/dispatches", { method: "POST", headers: { Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json", "User-Agent": "paokalendar" }, body: JSON.stringify({ ref: "main" }) });
  if (r.status === 204) return { status: 200, body: { ok: true } };
  return { status: 502, body: { error: `Το GitHub απάντησε ${r.status}.` } };
}
async function runStatus() {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  const r = await fetch(REPO_API + "/runs?per_page=3", { headers: { Accept: "application/vnd.github+json", "User-Agent": "paokalendar",
    ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  if (!r.ok) return { status: 502, body: { error: `Το GitHub απάντησε ${r.status}.` } };
  const d = await r.json();
  return { status: 200, body: { ok: true, canRun: !!token, runs: (d.workflow_runs || []).map((x) => ({ at: x.created_at, status: x.status,
    conclusion: x.conclusion, event: x.event, url: x.html_url })) } };
}

export default async function handler(req, res) {
  if (!configured() || req.method !== "POST") return handle(req, res);
  const body = await readBody(req);
  if (!passwordOk(body.password)) return handle(req, res);
  const db = await getDb();
  if (body.action === "audit") return send(res, 200, { ok: true, items: await auditList(db) });
  if (body.action === "undo") { const u = await undo(db, body.id); return send(res, u.status, u.body); }
  if (body.action === "run-update") { const u = await runUpdate(); return send(res, u.status, u.body); }
  if (body.action === "run-status") { const u = await runStatus().catch((e) => ({ status: 502, body: { error: e.message } })); return send(res, u.status, u.body); }
  const target = auditTarget(body);
  if (!target) return handle(req, res);
  const col = db.collection(target.coll);
  const before = await col.findOne({ _id: target.id }).catch(() => null);
  await handle(req, res);
  if (res.statusCode !== 200) return;
  // Η απάντηση έχει φύγει: το ιστορικό γράφεται μετά, χωρίς να καθυστερεί τη φόρμα.
  waitUntil((async () => {
    const after = await col.findOne({ _id: target.id }).catch(() => null);
    const audit = db.collection("audit");
    if (!auditIndexed) { await audit.createIndex({ at: 1 }, { expireAfterSeconds: 60 * 86400 }).catch(() => {}); auditIndexed = true; }
    const b = strip(before), a = strip(after);
    await audit.insertOne({ at: new Date(), action: body.action, coll: target.coll, target: target.id, label: auditLabel(body.action, b, a),
      nt: /^[0-9a-f]{10}$/.test(target.id) ? target.id : null, section: (a || b || {}).section || null,
      before: before && target.coll === "crests" && String(before.url || "").startsWith("data:") ? null : before,
      restorable: !(target.coll === "crests" && before && String(before.url || "").startsWith("data:")) });
  })().catch((e) => console.error("audit", e)));
}

async function handle(req, res) {
  if (!configured()) return send(res, 503, { error: "Η βάση δεν έχει ρυθμιστεί." });
  const col = (await getDb()).collection("admin");

  if (req.method === "GET" && req.query?.social) {
    // Social: ποια post/Reel σημείωσε ο διαχειριστής ότι ανέβηκαν (σελίδα /social/, week.mjs, social_remind.py).
    const since = new Date(Date.now() - 21 * 86400 * 1000);
    const done = (await (await getDb()).collection("socialdone").find({ at: { $gte: since } }).sort({ at: 1 }).toArray())
      .map(({ _id, ...rest }) => ({ id: _id, ...rest }));
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ done });
  }
  if (req.method === "GET") {
    const since = new Date(Date.now() - KEEP_DAYS * 86400 * 1000);
    const entries = await col.find({ at: { $gte: since } }, { projection: { _id: 0, history: 0 } }).toArray();
    // Τελικά που έστειλε το live.py (api/push.js), για αγώνες χωρίς ακόμα επίσημο σκορ.
    const live = await (await getDb()).collection("livefinals").find({ at: { $gte: since } }, { projection: { _id: 0 } }).toArray();
    const custom = (await (await getDb()).collection("custom").find({}).sort({ date: 1, time: 1 }).toArray()).map(customToMatch);
    // Πληροφορίες για αγώνες που δεν έχουν γίνει ακόμα (ή μόλις έγιναν).
    const day = new Date(Date.now() - 2 * 86400 * 1000).toISOString().slice(0, 10);
    // Η αναβολή/ματαίωση μένει και αφού περάσει η μέρα (ως 120 μέρες), για να μη φαίνεται ως αγώνας χωρίς σκορ.
    const old = new Date(Date.now() - 120 * 86400 * 1000).toISOString().slice(0, 10);
    const info = await (await getDb()).collection("info").find({ $or: [{ date: { $gte: day } },
      { status: { $in: ["postponed", "cancelled", "abandoned"] }, date: { $gte: old } }] }, { projection: { _id: 0 } }).toArray();
    const crests = await (await getDb()).collection("crests").find({}, { projection: { _id: 0, sport: 1, name: 1, url: 1 } }).toArray();
    // Ατομικά αθλήματα: διοργανώσεις της φόρμας, αλλαγές και κρυψίματα αυτόματων (events.py).
    const events = (await (await getDb()).collection("events").find({}).sort({ start: 1 }).toArray())
      .map(({ _id, at, ...rest }) => ({ id: _id, ...rest }));
    // Σκόρερ (όλων των αγώνων: λίγα και μικρά, χρειάζονται και για τους πίνακες σκόρερ των τμημάτων).
    const goals = (await (await getDb()).collection("goals").find({}).toArray())
      .map(({ _id, at, ...rest }) => ({ nt: _id, ...rest }));
    res.setHeader("Cache-Control", "public, s-maxage=15");
    return res.status(200).json({ entries, live, custom, info, crests, events, goals });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Μόνο GET ή POST." });

  const body = await readBody(req);
  if (!process.env.ADMIN_PASSWORD) return send(res, 503, { error: "Λείπει το ADMIN_PASSWORD στη Vercel." });
  if (!passwordOk(body.password)) {
    await new Promise((r) => setTimeout(r, 1000));  // αργή απάντηση σε λάθος κωδικό
    return send(res, 401, { error: "Λάθος κωδικός." });
  }
  if (body.action === "check") return send(res, 200, { ok: true });

  if (body.action === "stats") return send(res, 200, await stats(await getDb()));
  if (body.action === "tx") return send(res, 200, await txOverview(await getDb()));
  // Δοκιμαστικό email (Resend) στο info@paokalendar.gr, για να φανεί αν δουλεύει η αποστολή.
  if (body.action === "tx-mailtest") {
    if (!mailConfigured()) return send(res, 503, { error: "Δεν υπάρχει RESEND_API_KEY στο Vercel." });
    const ok = await sendMail("info@paokalendar.gr", "Δοκιμή email από το PAOKalendar", "Αν το βλέπεις, τα email των μεταβιβάσεων δουλεύουν.", { link: "https://paokalendar.gr/metavivaseis/" });
    return send(res, ok ? 200 : 502, ok ? { ok: true, text: "Στάλθηκε στο info@paokalendar.gr." } : { error: "Η Resend δεν το δέχτηκε. Δες τα Logs στη Vercel." });
  }
  if (body.action === "tx-act") {
    try {
      return send(res, 200, await adminOp(String(body.op || ""), body));
    } catch (e) {
      if (e?.status) return send(res, e.status, { error: e.message });
      throw e;
    }
  }
  if (body.action === "tx-user") {
    const r = await txUser(await getDb(), body.nick);
    return r ? send(res, 200, r) : send(res, 404, { error: `Δεν υπάρχει χρήστης @${body.nick}.` });
  }
  if (body.action === "tx-merge") {
    const r = await txMerge(await getDb(), body.from, body.to);
    return send(res, r.status, r);
  }
  if (body.action === "tx-code") {
    const nick = String(body.nick || "").trim().replace(/^@/, "").slice(0, 20);
    const users = (await getDb()).collection("tx_users");
    const u = nick ? await users.findOne({ nickLower: nick.toLocaleLowerCase("el"), demo: { $ne: true } }) : null;
    if (!u) return send(res, 404, { error: `Δεν υπάρχει χρήστης @${nick}.` });
    const code = await newLoginCode({ users }, u._id, LOGIN_FOR_ADMIN);
    return send(res, 200, { nick: u.nick, code, hours: LOGIN_FOR_ADMIN / 3600000 });
  }

  if (body.action === "match-save") {
    const c = parseCustom(body.match);
    if (c.error) return send(res, 400, { error: c.error });
    const { id, ...fields } = c;
    await (await getDb()).collection("custom").updateOne({ _id: id }, { $set: { ...fields, at: new Date() } }, { upsert: true });
    return send(res, 200, { ok: true, match: customToMatch({ _id: id, ...fields }) });
  }
  if (body.action === "crest-save" || body.action === "crest-delete") {
    const c = parseCrest(body.crest, body.action === "crest-save");
    if (c.error) return send(res, 400, { error: c.error });
    if (body.action === "crest-save" && !c.url.startsWith("data:") && !(await looksLikeImage(c.url))) {
      return send(res, 400, { error: "Η διεύθυνση δεν είναι εικόνα (π.χ. σύνδεσμος ανάρτησης). Κράτα πατημένο το σήμα και διάλεξε «Αντιγραφή διεύθυνσης εικόνας», ή ανέβασε φωτογραφία/στιγμιότυπο." });
    }
    const col = (await getDb()).collection("crests");
    if (body.action === "crest-delete") await col.deleteOne({ _id: c.id });
    else await col.updateOne({ _id: c.id }, { $set: { sport: c.sport, name: c.name, url: c.url, at: new Date() } }, { upsert: true });
    return send(res, 200, { ok: true, crest: { sport: c.sport, name: c.name, url: c.url } });
  }
  if (body.action === "event-save") {
    const e = parseCompetition(body.event);
    if (e.error) return send(res, 400, { error: e.error });
    const { id, ...fields } = e;
    // source: «admin» για νέα διοργάνωση της φόρμας· μια αυτόματη (auto: true) μένει «acpaok» με τις αλλαγές.
    const set = { ...fields, hidden: false, at: new Date() };
    if (!body.event.auto) set.source = "admin";
    await (await getDb()).collection("events").updateOne({ _id: id }, { $set: set }, { upsert: true });
    return send(res, 200, { ok: true, event: { id, ...fields, source: set.source || "acpaok", edited: true } });
  }
  if (body.action === "event-delete") {
    // Δική της: σβήνεται. Αυτόματη (από την ΑΣ ΠΑΟΚ): κρύβεται, αλλιώς θα ξαναερχόταν με την επόμενη ενημέρωση.
    const id = String(body.id || "");
    if (!/^[0-9a-f]{12}$/.test(id)) return send(res, 400, { error: "Άγνωστη διοργάνωση." });
    const col = (await getDb()).collection("events");
    if (body.auto) await col.updateOne({ _id: id }, { $set: { hidden: true, at: new Date() } }, { upsert: true });
    else await col.deleteOne({ _id: id });
    return send(res, 200, { ok: true });
  }
  if (body.action === "social-done") {
    // {id, done, grid, title, day, time}: σημείωση ότι ανέβηκε (ή αναίρεση) ένα post / Reel / story του πλάνου.
    const id = String(body.id || "");
    if (!/^[a-zA-Z0-9:._-]{3,80}$/.test(id)) return send(res, 400, { error: "Άγνωστο post." });
    const col = (await getDb()).collection("socialdone");
    if (body.done === false) await col.deleteOne({ _id: id });
    else await col.updateOne({ _id: id }, { $set: { at: new Date(), grid: ["⬛", "⬜"].includes(body.grid) ? body.grid : "",
      title: String(body.title || "").slice(0, 80), day: String(body.day || "").slice(0, 10), time: String(body.time || "").slice(0, 5) } }, { upsert: true });
    return send(res, 200, { ok: true });
  }
  if (body.action === "match-delete") {
    const id = String(body.id || "");
    if (!/^[0-9a-f]{12}$/.test(id)) return send(res, 400, { error: "Άγνωστος αγώνας." });
    await (await getDb()).collection("custom").deleteOne({ _id: id });
    return send(res, 200, { ok: true });
  }

  const nt = String(body.nt || "");
  if (!/^[0-9a-f]{10}$/.test(nt)) return send(res, 400, { error: "Άγνωστος αγώνας." });

  if (body.action === "info-clear") {
    await (await getDb()).collection("info").deleteOne({ _id: nt });
    return send(res, 200, { ok: true });
  }
  if (body.action === "info-save") {
    const i = parseInfo(body);
    if (i.error) return send(res, 400, { error: i.error });
    let m;
    try { m = await findMatch(nt, await getDb()); } catch (e) { return send(res, 502, { error: e.message }); }
    if (!m) return send(res, 404, { error: "Ο αγώνας δεν βρέθηκε στο πρόγραμμα." });
    // date: η μέρα του αγώνα (ώρα Ελλάδας), για να σταματήσει να επιστρέφεται όταν περάσει.
    const info = { nt, section: m.section, date: String(m.start).slice(0, 10), ...i, at: new Date() };
    await (await getDb()).collection("info").updateOne({ _id: nt }, { $set: info }, { upsert: true });
    return send(res, 200, { ok: true, info });
  }

  if (body.action === "goals-save") {
    let m;
    try { m = await findMatch(nt, await getDb()); } catch (e) { return send(res, 502, { error: e.message }); }
    if (!m) return send(res, 404, { error: "Ο αγώνας δεν βρέθηκε στο πρόγραμμα." });
    const g = parseGoals(body, m.section);
    if (g.error) return send(res, 400, { error: g.error });
    const gcol = (await getDb()).collection("goals");
    if (!g.home.length && !g.away.length) {
      await gcol.deleteOne({ _id: nt });
      return send(res, 200, { ok: true, goals: null });
    }
    const doc = { section: m.section, uid: m.uid, home: g.home, away: g.away, points: g.points, at: new Date() };
    await gcol.updateOne({ _id: nt }, { $set: doc }, { upsert: true });
    const { at, ...rest } = doc;
    return send(res, 200, { ok: true, goals: { nt, ...rest } });
  }
  if (body.action === "clear") {
    await col.deleteOne({ _id: nt });
    return send(res, 200, { ok: true });
  }
  if (body.action !== "score") return send(res, 400, { error: "Άγνωστη ενέργεια." });

  const ev = parseEvent(body);
  if (ev.error) return send(res, 400, { error: ev.error });
  const { home, away } = ev;
  let m;
  try { m = await findMatch(nt, await getDb()); } catch (e) { return send(res, 502, { error: e.message }); }
  if (!m) return send(res, 404, { error: "Ο αγώνας δεν βρέθηκε στο πρόγραμμα." });

  const prior = await col.findOne({ _id: nt }, { projection: { home: 1, away: 1, final: 1 } });
  const msg = message(m, ev);
  // Διόρθωση τελικού που στάλθηκε ήδη: νέο κλειδί, ώστε να φτάσει ξανά σε όλους.
  if (ev.final && prior?.final && (prior.home !== home || prior.away !== away)) {
    msg.once = `${nt}-result-${home}-${away}`;
    msg.payload.title = msg.payload.title.replace("Τελικό:", "Διόρθωση τελικού:");
  }
  // Προεπισκόπηση: ό,τι θα σταλεί, χωρίς αποθήκευση ή αποστολή.
  if (body.dry) return send(res, 200, { ok: true, preview: { title: msg.payload.title, body: msg.payload.body } });

  const entry = { nt, section: m.section, home, away, final: ev.final, note: ev.note, event: ev.event, set: ev.set || null,
    label: msg.label, at: new Date() };
  await col.updateOne({ _id: nt }, {
    $set: entry,
    $push: { history: { $each: [{ home, away, final: entry.final, event: ev.event, title: body.silent ? null : msg.payload.title, at: entry.at }], $slice: -30 } },
  }, { upsert: true });
  // Γκολ ή καλάθι με όνομα: μπαίνει και στους σκόρερ του αγώνα (που διορθώνονται μετά από τη φόρμα «Σκόρερ»).
  if (ev.event === "goal" && ev.scorer) {
    const points = pointsSport(m.section);
    const g = points ? { name: ev.scorer, n: ev.points || 1 } : { name: ev.scorer, ...(ev.minute ? { min: ev.minute.replace(/'$/, "") } : {}) };
    await (await getDb()).collection("goals").updateOne({ _id: nt },
      { $push: { [ev.side]: g }, $set: { section: m.section, uid: m.uid, points, at: new Date() } }, { upsert: true });
  }
  // Μόνο ενημέρωση: το σκορ φαίνεται στη σελίδα, χωρίς ειδοποίηση.
  if (body.silent) return send(res, 200, { ok: true, entry, push: null });
  const r = await deliver(msg.topics, msg.payload, { once: msg.once });
  return send(res, 200, { ok: true, entry, push: r });
}
