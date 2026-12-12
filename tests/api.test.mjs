// Έλεγχοι για τις functions της Vercel (τρέχουν στο tests.yml):  node --test tests/
// Οι πηγές αντικαθίστανται με ψεύτικες απαντήσεις, στη μορφή που είδαμε σε πραγματικούς αγώνες.
import assert from "node:assert/strict";
import { test } from "node:test";

process.env.MONGODB_URI = process.env.MONGODB_URI || "";
const live = (await import("../api/live.js")).default;
const data = (await import("../api/data.js")).default;
const lib = await import("../api/_lib.js");
const admin = await import("../api/admin.js");

// Ψεύτικο fetch: η πρώτη διεύθυνση που ταιριάζει δίνει την απάντηση.
function mockFetch(routes) {
  globalThis.fetch = async (url) => {
    const hit = routes.find(([re]) => re.test(String(url)));
    if (!hit) throw new Error(`χωρίς απάντηση για ${url}`);
    const body = typeof hit[1] === "string" ? hit[1] : JSON.stringify(hit[1]);
    return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body),
      arrayBuffer: async () => Buffer.from(body) };
  };
}
function call(handler, query) {
  return new Promise((resolve) => {
    handler({ query }, {
      setHeader() {}, status(c) { this.c = c; return this; },
      json(o) { resolve({ status: this.c, body: o }); }, send(o) { resolve({ status: this.c, body: String(o) }); },
    });
  });
}
const KOE_Q = { src: "koe", cat: "ASM", gara: "65", tur: "A01", gru: "1", a: "1", b: "2" };
const koeRoutes = (status, q, r1, r2) => [
  [/\/token$/, { token: "t", expiresInSec: 900 }],
  [/schedulereferee/, { Schedule: [{ OraTurCode: "A01", OraTeamCodeA: "1", OraTeamCodeB: "2", OraStatus: status, OraResA: r1, OraResB: r2 }] }],
  [/resultsDBlikeJSON/, { r1, r2, q }],
];

test("ΚΟΕ: time-out στην 4η (st=2) δεν είναι τέλος όσο το πρόγραμμα λέει «σε εξέλιξη»", async () => {
  const q = [{ r1: "2", r2: "4", st: "2" }, { r1: "3", r2: "2", st: "2" }, { r1: "5", r2: "2", st: "2" }, { r1: "1", r2: "1", st: "2" }, { st: "0" }];
  mockFetch(koeRoutes(1, q, 11, 9));
  const { body } = await call(live, KOE_Q);
  assert.equal(body.state, "in");
  assert.equal(body.quarter, 4);
  assert.equal(body.done, 3);
});

test("ΚΟΕ: τέλος μόνο με OraStatus 2", async () => {
  const q = [1, 2, 3, 4].map(() => ({ r1: "3", r2: "2", st: "2" })).concat([{ st: "0" }]);
  mockFetch(koeRoutes(2, q, 12, 8));
  const { body } = await call(live, { ...KOE_Q, b: "2" });
  assert.equal(body.state, "post");
  assert.deepEqual([body.home, body.away], [12, 8]);
});

test("Data Project: σετ, πόντοι και τρέχον σετ, με αλλαγή γηπεδούχου", async () => {
  mockFetch([
    [/negotiate/, { ConnectionToken: "x" }], [/\/connect\?/, "{}"], [/\/start\?/, "{}"], [/\/abort\?/, "{}"],
    [/\/send\?/, { R: [{ ChampionshipMatchID: 752, HomeEmpty: "A.O. KIFISIA", GuestEmpty: "P.A.O.K.", Status: 1,
      WonSetHome: 0, WonSetGuest: 2, Set1Home: 23, Set1Guest: 25, Set2Home: 12, Set2Guest: 25, Set3Home: 9, Set3Guest: 5 }] }],
  ]);
  const { body } = await call(live, { src: "dp", fed: "eope", id: "752", side: "h" });
  assert.deepEqual([body.state, body.home, body.away, body.quarter, body.clock], ["in", 2, 0, 3, "5-9"]);
});

test("Data Project: χρυσό σετ στο τελικό", async () => {
  mockFetch([
    [/negotiate/, { ConnectionToken: "x" }], [/\/connect\?/, "{}"], [/\/start\?/, "{}"], [/\/abort\?/, "{}"],
    [/\/send\?/, { R: [{ ChampionshipMatchID: 9, HomeEmpty: "P.A.O.K.", GuestEmpty: "X", Status: 2, WonSetHome: 3, WonSetGuest: 1,
      Set1Home: 25, Set1Guest: 20, Set2Home: 25, Set2Guest: 20, Set3Home: 20, Set3Guest: 25, Set4Home: 25, Set4Guest: 22,
      GoldenSetPlayed: true, GoldenSetHome: 13, GoldenSetGuest: 15 }] }],
  ]);
  const { body } = await call(live, { src: "dp", fed: "eope", id: "9", side: "h" });
  assert.deepEqual(body.golden, { home: 13, away: 15 });
  assert.equal(body.note, "χρυσό σετ 13–15");
});

test("ΚΟΕ: αναβολή από το πρόγραμμα (MatReason)", async () => {
  mockFetch([
    [/\/token$/, { token: "t", expiresInSec: 900 }],
    [/schedulereferee/, { Schedule: [{ OraTurCode: "A01", OraTeamCodeA: "1", OraTeamCodeB: "3", OraStatus: 0, MatReason: "P", MatReasonDescr: "Αναβολή" }] }],
    [/resultsDBlikeJSON/, { r1: "", r2: "", q: [] }],
  ]);
  const { body } = await call(live, { ...KOE_Q, b: "3" });
  assert.deepEqual([body.state, body.off], ["pre", "Αναβολή"]);
});

test("Genius: στην αρχή της 3ης, done = 2 (όχι «Τέλος 3ης»)", async () => {
  const widget = `var html = ${JSON.stringify('<li class="spls_lsmatch "><a href="http://www.fibalivestats.com/webcast/ESAKE/9/"><span class="spls_matchstatus">Live</span><span class="teamname">IRA</span><span class="teamname">PBC</span></a></li>')};\n`;
  mockFetch([
    [/widget/, widget],
    [/data\/9\/data\.json/, { period: 3, clock: "09:50", tm: { 1: { name: "Iraklis BC", score: 31, fouls: 1 }, 2: { name: "PAOK BC", score: 36, fouls: 3 } },
      pbp: [{ actionType: "period", subType: "end", period: 2, s1: "31", s2: "36" }] }],
  ]);
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Athens" });
  const { body } = await call(live, { src: "gs", key: "K", day: today, side: "a" });
  assert.equal(body.state, "in");
  assert.equal(body.done, 2);
  assert.deepEqual(body.fouls, [1, 3]);  // ομαδικά φάουλ της περιόδου, γηπεδούχος πρώτος
});

test("Genius: στατιστικά παικτών και ομάδας (box), χωρίς όσους δεν αγωνίστηκαν", async () => {
  const widget = `var html = ${JSON.stringify('<li class="spls_lsmatch "><a href="http://www.fibalivestats.com/webcast/ESAKE/9/"><span class="spls_matchstatus">Final</span><span class="spls_datefield">8 Nov 2026</span><span class="teamname">PBC</span><span class="teamname">ARI</span></a></li>')};\n`;
  const pl = (o) => ({ firstName: "Nikos", familyName: "Papas", shirtNumber: 7, starter: 1, sMinutes: "25:13", sPoints: 18,
    sTwoPointersMade: 3, sTwoPointersAttempted: 6, sThreePointersMade: 3, sThreePointersAttempted: 5, sFreeThrowsMade: 3,
    sFreeThrowsAttempted: 4, sReboundsTotal: 5, sAssists: 4, sSteals: 1, sTurnovers: 2, sBlocks: 0, sFoulsPersonal: 3, ...o });
  mockFetch([
    [/widget/, widget],
    [/data\/9\/data\.json/, { period: 4, tm: {
      1: { name: "PAOK BC", score: 80, tot_sPoints: 80, tot_sTwoPointersMade: 20, tot_sTwoPointersAttempted: 40,
        pl: { 1: pl(), 2: pl({ familyName: "Bench", starter: 0, sMinutes: "0:00", sPoints: 0 }) } },
      2: { name: "Aris", score: 70, pl: { 1: pl({ familyName: "Other", sPoints: 9 }) } } },
      pbp: [{ actionType: "game", subType: "end", period: 4, s1: "80", s2: "70" }] }],
  ]);
  const { body } = await call(live, { src: "gs", key: "K", day: "2026-11-08", side: "h" });
  assert.equal(body.state, "post");
  assert.deepEqual(body.box.home.players.map((p) => [p.name, p.no, p.starter, p.min, p.pts, p.m3]), [["N. Papas", "7", true, "25:13", 18, 3]]);
  assert.equal(body.box.home.tot.pts, 80);       // από τα tot_s… της ομάδας
  assert.equal(body.box.home.tot.m2, 20);
  assert.equal(body.box.away.tot.pts, 9);        // χωρίς tot_s…: άθροισμα των παικτών
});

test("EHF: ημίχρονο από το σκορ ημιχρόνου, τέλος από isFinished", async () => {
  mockFetch([[/GetMatchDetails/, { matchDetails: { details: { isFinished: true, scoreDetails: "(14:16)" },
    statistics: { state: 2, homeStatistics: { totalGoals: 23 }, guestStatistics: { totalGoals: 33 } } } }]]);
  const { body } = await call(live, { src: "ehf", id: "202712020702020" });
  assert.equal(body.state, "post");
  assert.deepEqual(body.quarters, [{ home: 14, away: 16 }, { home: 9, away: 17 }]);
});

test("ΕΟΚ: ποτέ «τελικό» από το livescore (το «stopped» είναι και διάλειμμα)", async () => {
  const page = '<div class="competition-name text-center">ALLWYN WOMEN&#039;S BASKETBALL LEAGUE 1</div>' +
    '<div id="match-card-5" class="match-card"><div class="match-card-score-first-column"> <span>ΠΑΟΚ</span></div>' +
    '<div class="match-card-score-first-column"> <span>ΑΘΗΝΑΙΚΟΣ</span></div></div>';
  mockFetch([[/get-matches-info/, { data: [{ match_id: 5, livescore_state: "stopped", has_livescore_started: false,
    home_team_result: 70, visiting_team_result: 60, current_period: "Π4", minute: "00", second: "00" }] }], [/livescores\?date=/, page]]);
  const { body } = await call(live, { src: "eok", day: "2026-11-07", side: "h", comp: "WOMEN" });
  assert.equal(body.state, "in");
  assert.deepEqual([body.home, body.away], [70, 60]);
});

const EA_Q = { src: "ea", code: "EACLUB27", cat: "ASF", gara: "2", tur: "001", gru: "3", a: "URA", b: "PAOK" };
const eaRoutes = (status, periods) => [
  [/site\/token$/, { data: { token: "t" } }],
  [/get\/schedule\//, { Schedule: [{ OraCatCode: "ASF", OraGaraCode: "2", OraTurCode: "001", OraTeamCodeA: "URA",
    OraTeamCodeB: "PAOK", OraResA: 0, OraResB: 0, OraStatus: status, OraPeriods: null }] }],
  [/get\/results\/ASF\/2\/001\/3\/URA\/PAOK\?live=1/, { Results: [{ ResTeamCodeA: "URA", ResTeamCodeB: "PAOK",
    ResTeamA: periods.reduce((t, p) => t + (p[0] ?? 0), 0), ResTeamB: periods.reduce((t, p) => t + (p[1] ?? 0), 0),
    Periods: [0, 1, 2, 3, 4].map((i) => ({ PerNumber: i + 1, PerResA: periods[i]?.[0] ?? null, PerResB: periods[i]?.[1] ?? null,
      PerStatus: periods[i]?.[2] ?? null, PerGameTime: periods[i]?.[3] ?? "" })) }] }],
];

test("European Aquatics: σε εξέλιξη από τις περιόδους, ακόμα κι αν το πρόγραμμα λέει «0»", async () => {
  mockFetch(eaRoutes(0, [[7, 3, 2], [2, 1, 1, "04:12"]]));
  const { body } = await call(live, EA_Q);
  assert.deepEqual([body.state, body.home, body.away, body.quarter, body.done, body.clock], ["in", 9, 4, 2, 1, "04:12"]);
  assert.deepEqual(body.quarters[0], { home: 7, away: 3 });
});

test("European Aquatics: πριν την έναρξη και τελικό από το πρόγραμμα", async () => {
  mockFetch(eaRoutes(0, []));
  assert.equal((await call(live, EA_Q)).body.state, "pre");
  mockFetch(eaRoutes(2, [[7, 3, 2], [7, 4, 2], [5, 3, 2], [6, 5, 2]]));
  const { body } = await call(live, EA_Q);
  assert.deepEqual([body.state, body.home, body.away, body.done], ["post", 25, 15, 4]);
});

test("Διαχειριστής: το τελικό με το ίδιο κλειδί με το αυτόματο, το σκορ με το ίδιο κλειδί με τα γκολ", () => {
  const m = { nt: "abcdef0123", section: "futsal", home: "ΠΑΟΚ", away: "Κορυδαλλός", live: null, competition: "Futsal" };
  const fin = admin.message(m, { home: 7, away: 3, final: true, note: "" });
  assert.equal(fin.once, "abcdef0123-result");
  assert.equal(fin.payload.title, "🥅 Τελικό: ΠΑΟΚ 7–3 Κορυδαλλός");
  assert.ok(fin.topics.includes("m:abcdef0123:result") && fin.topics.includes("s:futsal:live"));
  const now = admin.message(m, { home: 1, away: 0, final: false, note: "" });
  assert.equal(now.once, admin.scoreKey("abcdef0123", 1, 0));
  assert.ok(now.topics.includes("s:futsal:pre"));  // χωρίς live: και σε όσους θέλουν την υπενθύμιση
  assert.ok(!admin.message({ ...m, live: { src: "espn" } }, { home: 1, away: 0 }).topics.includes("s:futsal:pre"));
});

test("Διαχειριστής: γεγονότα με τους τίτλους και τα κλειδιά του live.py", () => {
  const m = { nt: "abcdef0123", section: "football-women", home: "ΟΔΥΣΣΕΑΣ", away: "ΠΑΟΚ", paokHome: false,
    live: null, competition: "Α' Εθνική Γυναικών" };
  const ev = (body) => admin.message(m, admin.parseEvent(body));
  const goal = ev({ event: "goal", side: "away", home: 0, away: 1, minute: "23", scorer: "Παπαδοπούλου" });
  assert.equal(goal.payload.title, "⚽ ΓΚΟΛ ΤΟΥ ΠΑΟΚ! ΟΔΥΣΣΕΑΣ 0–1 ΠΑΟΚ");
  assert.equal(goal.payload.body, "23' Παπαδοπούλου");
  assert.equal(goal.once, "abcdef0123-s0-1");
  assert.equal(goal.payload.tag, undefined);
  const theirs = ev({ event: "goal", side: "home", home: 1, away: 1 });
  assert.equal(theirs.payload.title, "⚽ Γκολ: ΟΔΥΣΣΕΑΣ 1–1 ΠΑΟΚ");
  assert.equal(theirs.payload.body, "Α' Εθνική Γυναικών");
  const half = ev({ event: "half", home: 1, away: 1 });
  assert.equal(half.payload.title, "⚽ Ημίχρονο: ΟΔΥΣΣΕΑΣ 1–1 ΠΑΟΚ");
  assert.equal(half.once, "abcdef0123-ht");
  const second = ev({ event: "second", home: 0, away: 2 });
  assert.equal(second.payload.title, "⚽ Ξεκίνησε το 2ο ημίχρονο: ΟΔΥΣΣΕΑΣ 0–2 ΠΑΟΚ");
  assert.equal(second.once, "abcdef0123-h2");
  assert.equal(ev({ event: "start", home: 0, away: 0 }).payload.title, "⚽ Ξεκίνησε: ΟΔΥΣΣΕΑΣ – ΠΑΟΚ");
  assert.equal(ev({ event: "disallowed", side: "away", home: 1, away: 1 }).once, "abcdef0123-x1-1");
  assert.ok(admin.parseEvent({ event: "goal", home: 1, away: 0 }).error);  // χωρίς ομάδα
  const wp = { ...m, section: "waterpolo-women", home: "ΠΑΟΚ", away: "ΝΟ ΛΑΡΙΣΗΣ", paokHome: true, live: { src: "koe" } };
  const p = (n, h, a) => admin.message(wp, admin.parseEvent({ event: "period", period: n, home: h, away: a }));
  assert.equal(p(2, 7, 4).payload.title, "🤽 Ημίχρονο: ΠΑΟΚ 7–4 ΝΟ ΛΑΡΙΣΗΣ");
  assert.equal(p(2, 7, 4).once, "abcdef0123-ht");
  assert.equal(p(3, 9, 6).payload.title, "🤽 Τέλος 3ης περιόδου: ΠΑΟΚ 9–6 ΝΟ ΛΑΡΙΣΗΣ");
  assert.equal(p(4, 9, 9).payload.title, "🤽 Ισοπαλία, πάμε στα πέναλτι: ΠΑΟΚ 9–9 ΝΟ ΛΑΡΙΣΗΣ");
  assert.deepEqual(p(3, 9, 6).topics, ["s:waterpolo-women:live", "m:abcdef0123:live"]);
  const vb = { ...wp, section: "volley-women" };
  const set = admin.message(vb, admin.parseEvent({ event: "period", period: 2, home: 2, away: 0, set: { home: 25, away: 21 } }));
  assert.equal(set.payload.title, "🏐 Τέλος 2ου σετ (25–21): ΠΑΟΚ 2–0 ΝΟ ΛΑΡΙΣΗΣ");
  assert.equal(set.once, "abcdef0123-set2");
  // Χωρίς event (παλιά μορφή): όπως πριν.
  assert.equal(admin.message(m, admin.parseEvent({ home: 2, away: 1, final: true })).payload.title, "⚽ Τελικό: ΟΔΥΣΣΕΑΣ 2–1 ΠΑΟΚ");
});

test("Διαχειριστής: γεγονότα ανά άθλημα και ελεύθερη ειδοποίηση", () => {
  const base = { nt: "abcdef0123", home: "ΠΑΟΚ", away: "ΑΡΗΣ", paokHome: true, live: null, competition: "Comp" };
  const ev = (section, body) => admin.message({ ...base, section }, admin.parseEvent(body));
  const t = (section, body) => ev(section, body).payload.title;
  assert.equal(t("basketball", { event: "goal", side: "home", points: 3, home: 45, away: 40 }), "🏀 ΤΡΙΠΟΝΤΟ ΤΟΥ ΠΑΟΚ! ΠΑΟΚ 45–40 ΑΡΗΣ");
  assert.equal(t("basketball", { event: "goal", side: "away", points: 2, home: 45, away: 42 }), "🏀 Καλάθι: ΠΑΟΚ 45–42 ΑΡΗΣ");
  assert.equal(t("basketball", { event: "goal", side: "home", points: 1, home: 46, away: 42 }), "🏀 ΒΟΛΗ ΤΟΥ ΠΑΟΚ! ΠΑΟΚ 46–42 ΑΡΗΣ");
  assert.equal(t("basketball", { event: "pstart", period: 3, home: 40, away: 38 }), "🏀 Ξεκίνησε η 3η περίοδος: ΠΑΟΚ 40–38 ΑΡΗΣ");
  assert.equal(t("basketball", { event: "pstart", period: 5, home: 80, away: 80 }), "🏀 Ξεκίνησε η παράταση: ΠΑΟΚ 80–80 ΑΡΗΣ");
  const pts = ev("volley-women", { event: "score", home: 1, away: 0, set: { home: 15, away: 12 } });
  assert.equal(pts.payload.title, "🏐 ΠΑΟΚ 1–0 ΑΡΗΣ (15–12 στο 2ο σετ)");
  assert.equal(pts.once, "abcdef0123-s1-0-p2-15-12");
  assert.notEqual(ev("volley-women", { event: "score", home: 1, away: 0, set: { home: 16, away: 12 } }).once, pts.once);
  // Με 3 σετ ο αγώνας τελείωσε: κανένα «4ο σετ».
  assert.equal(t("volley-women", { event: "score", home: 3, away: 0, set: { home: 0, away: 0 } }), "🏐 ΠΑΟΚ 3–0 ΑΡΗΣ");
  assert.equal(t("volley", { event: "pstart", period: 5, home: 2, away: 2 }), "🏐 Ξεκίνησε το τάι-μπρέικ: ΠΑΟΚ 2–2 ΑΡΗΣ");
  const red = ev("football", { event: "red", side: "away", minute: "60", scorer: "Παπαδόπουλος", home: 1, away: 0 });
  assert.equal(red.payload.title, "🟥 Κόκκινη κάρτα (ΑΡΗΣ): ΠΑΟΚ 1–0 ΑΡΗΣ");
  assert.equal(red.payload.body, "60' Παπαδόπουλος");
  assert.equal(t("football", { event: "pens", home: 1, away: 1 }), "⚽ Πάμε στα πέναλτι: ΠΑΟΚ 1–1 ΑΡΗΣ");
  const custom = ev("handball", { event: "custom", title: "Time out ΠΑΟΚ", body: "", home: 10, away: 9 });
  assert.equal(custom.payload.title, "🤾 Time out ΠΑΟΚ");
  assert.equal(custom.payload.body, "Comp");
  assert.equal(custom.once, undefined);
  assert.equal(t("handball", { event: "custom", home: 10, away: 9 }), "🤾 ΠΑΟΚ 10–9 ΑΡΗΣ");
  assert.ok(admin.parseEvent({ event: "pstart", home: 0, away: 0 }).error);
  assert.ok(admin.parseEvent({ event: "red", home: 0, away: 0 }).error);
});

test("Λάθος παράμετροι απορρίπτονται", async () => {
  assert.equal((await call(live, { src: "koe", cat: "../x" })).status, 400);
  assert.equal((await call(live, { src: "nope" })).status, 400);
});

test("api/data: μόνο τα γνωστά αρχεία", async () => {
  mockFetch([[/raw\.githubusercontent\.com/, "{}"]]);
  assert.equal((await call(data, { f: "matches.json" })).status, 200);
  assert.equal((await call(data, { f: "football-women-home.ics" })).status, 200);
  assert.equal((await call(data, { f: "events.json" })).status, 200);
  assert.equal((await call(data, { f: "athletics-events.ics" })).status, 200);
  assert.equal((await call(data, { f: "archive/index.json" })).status, 200);
  assert.equal((await call(data, { f: "trophies.json" })).status, 200);
  assert.equal((await call(data, { f: "archive/2024-25.json" })).status, 200);
  assert.equal((await call(data, { f: "archive/../matches.json" })).status, 404);
  assert.equal((await call(data, { f: "../secret" })).status, 404);
  assert.equal((await call(data, { f: "package.json" })).status, 404);
});

test("subId: 32 δεκαεξαδικοί χαρακτήρες (το «crypto.crypto» έσπασε την εγγραφή συσκευών)", () => {
  assert.match(lib.subId("https://fcm.googleapis.com/fcm/send/x"), /^[0-9a-f]{32}$/);
});

test("validSubscription: μόνο υπηρεσίες push", () => {
  const keys = { p256dh: "a", auth: "b" };
  assert.ok(lib.validSubscription({ endpoint: "https://web.push.apple.com/abc", keys }));
  assert.ok(!lib.validSubscription({ endpoint: "https://evil.example.com/abc", keys }));
});

// ---- Στατιστικά παικτών (?box=1), στη μορφή που είδαμε σε πραγματικούς αγώνες (Νοέμβριος 2026)
const { koeBox, dpParse, ehfBox } = await import("../api/live.js");

test("ΚΟΕ: γκολ, πέναλτι και αποβολές από το startlist, με σύνολα", () => {
  const pl = (nn, name, sm, isout = 0) => ({ nn, cognNome: name, s_m: sm, isout });
  const d = { s1_s: [pl("2", "ΠΡΟΣΙΝΙΚΛΗΣ, Π.", ["", "", "3", "1", ""], 1), pl("9", "DELIC, M.", ["2", "1/1", "", "", ""])],
    s2_s: [pl("7", "ΑΛΛΟΣ, Α.", ["3", "0/1", "1", "", ""])] };
  const b = koeBox(d);
  assert.deepEqual(b.box.home.players.map((r) => [r.name, r.goals, r.pen, r.pf, r.mark]),
    [["ΠΡΟΣΙΝΙΚΛΗΣ Π.", 0, "", 3, "(3Φ)"], ["DELIC M.", 2, "1/1", 0, ""]]);
  assert.deepEqual(b.box.home.tot, { goals: 2, pen: "1/1", pf: 3 });
  assert.deepEqual(b.stats[0], { label: "Πέναλτι", home: "1/1", away: "0/1", bar: [1, 0] });
});

test("Data Project: πίνακες DataVolley, γηπεδούχοι πρώτοι, TOTALS και όσοι μπήκαν", () => {
  const row = (cls, f) => `<tr class="${cls}" id="x">` + Object.entries(f).map(([k, v]) => `<td><span id="${k}">${v}</span></td>`).join("") + "</tr>";
  const P = (no, name, set1, pts) => row("rgRow", { PlayerNumber: no, PlayerName: name, Set1: set1, Set2: "", PointsTot: pts,
    ServeAce: "1", ServeErr: "-", SpikeTot: "10", SpikeWin: "5", BlockWin: "-", RecPos: "40%" });
  const T = (pts) => row("Tabellino_Row_Totals", { PlayerNumber: "", PlayerName: "TOTALS", PointsTot: pts, ServeAce: "3", ServeErr: "5",
    SpikeTot: "80", SpikeWin: "36", BlockWin: "6", RecPos: "45%" });
  const html = "<h3>OTHER (Coach: A)</h3><table>" + P("2", "WHITE Monet", "3", "7") + P("6", "GKREKA Sofia", "*", "1") +
    P("8", "BENCH Anna", "", "") + T("40") + "</table><h3>P.A.O.K. (Coach: B)</h3><table>" + P("3", "ANDERSON Akasha", "1", "8") + T("50") + "</table>(Coach: C)";
  const b = dpParse(html, true);  // ο ΠΑΟΚ είναι γηπεδούχος σε εμάς, φιλοξενούμενος στη Data Project
  assert.deepEqual(b.box.home.players.map((r) => [r.name, r.pts, r.starter]), [["ANDERSON Akasha", 8, true]]);
  assert.deepEqual(b.box.away.players.map((r) => [r.name, r.starter]), [["WHITE Monet", true], ["GKREKA Sofia", false]]);
  assert.equal(b.box.away.tot.pts, 40);
  assert.equal(b.stats[0].away, "36/80 · 45%");
});

test("EHF: παίκτες από τα details, στατιστικά ομάδας από τα statistics", () => {
  const pl = (no, first, last, score, o = {}) => ({ shirtNumber: no, isPlayer: true, playingState: "P", person: { firstName: first, lastName: last }, score, ...o });
  const md = { details: {
    homeTeam: { players: [pl("9", "Nikola", "Trivunovic", { goals: 1, shots: 7, twoMinPenaltiesCount: 2, warningsCount: 1 })] },
    guestTeam: { players: [pl("1", "Petros", "Gk", { goalkeeperSaves: 10, goalkeeperRecievedShots: 36 }, { isGoalkeeper: true }),
      pl("5", "X", "Official", {}, { isTeamOfficial: true })] } },
    statistics: { homeStatistics: { totalGoals: 26, totalShots: 46 }, guestStatistics: { totalGoals: 19, totalShots: 45 } } };
  const b = ehfBox(md);
  assert.deepEqual(b.box.home.players.map((r) => [r.name, r.goals, r.sh, r.two, r.mark]), [["N. Trivunovic", 1, "1/7", 2, "🟨"]]);
  assert.deepEqual(b.box.away.players.map((r) => [r.name, r.sv]), [["P. Gk", "10/36"]]);
  assert.equal(b.stats[0].home, "26/46 · 57%");
});

// ---- Ημερολόγιο με όποια τμήματα διαλέξει κανείς (api/cal.js)
const cal = await import("../api/cal.js");
const icsFile = (name, events) => ["BEGIN:VCALENDAR", "VERSION:2.0", `X-WR-CALNAME:${name}`, "X-WR-TIMEZONE:Europe/Athens",
  "BEGIN:VTIMEZONE", "TZID:Europe/Athens", "END:VTIMEZONE",
  ...events.flatMap(([uid, start]) => ["BEGIN:VEVENT", `UID:${uid}@paok-calendar`, `DTSTART;TZID=Europe/Athens:${start}`, "SUMMARY:⚽ ΠΑΟΚ – Χ", "END:VEVENT"]),
  "END:VCALENDAR", ""].join("\r\n");

test("api/cal: τα τμήματα είναι ίδια με το SECTIONS του build_calendars.py", async () => {
  const fs = await import("node:fs");
  const py = fs.readFileSync(new URL("../build_calendars.py", import.meta.url), "utf8");
  const block = py.slice(py.indexOf("SECTIONS = {"), py.indexOf("\n}\n", py.indexOf("SECTIONS = {")));
  const fromPy = [...block.matchAll(/^    "([a-z-]+)": \{"emoji": "[^"]+", "name": "([^"]+)", "sport": "([^"]+)"/gm)].map((m) => [m[1], m[2], m[3]]);
  assert.deepEqual(cal.SECTIONS, fromPy);
});

test("api/cal: ενώνει τα αρχεία με σειρά ώρας και δικό του όνομα", async () => {
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url).replace(/^.*\/data\//, "").replace(/\?.*$/, ""));
    const f = seen.at(-1);
    const ev = { "football-home.ics": [["a", "20261122T193000"]], "football-away.ics": [["b", "20261129T210000"]],
      "futsal-home.ics": [["c", "20261129T180000"]], "futsal-away.ics": [["d", "20261122T180000"]] }[f] || [];
    return { ok: true, status: 200, text: async () => icsFile("ΠΑΟΚ Ποδόσφαιρο – Εντός έδρας", ev) };
  };
  const r = await call(cal.default, { t: "futsal,football,nope,football" });
  assert.equal(r.status, 200);
  assert.deepEqual(seen, ["football-home.ics", "football-away.ics", "futsal-home.ics", "futsal-away.ics"]);
  assert.deepEqual([...r.body.matchAll(/^UID:(\w)/gm)].map((m) => m[1]), ["d", "a", "c", "b"]);
  assert.match(r.body.replace(/\r\n /g, ""), /^X-WR-CALNAME:ΠΑΟΚ – Ποδόσφαιρο · Ποδόσφαιρο Σάλας\r$/m);
  assert.equal((r.body.match(/BEGIN:VTIMEZONE/g) || []).length, 1);
  assert.match(r.body, /END:VEVENT\r\nEND:VCALENDAR\r\n$/);

  seen.length = 0;
  const h = await call(cal.default, { t: "all", v: "home" });
  assert.equal(seen.length, 13);
  assert.ok(seen.every((f) => f.endsWith("-home.ics")));
  assert.match(h.body.replace(/\r\n /g, ""), /X-WR-CALNAME:ΠΑΟΚ – Όλα τα τμήματα – Εντός έδρας/);
  assert.equal((await call(cal.default, { t: "../x" })).status, 404);
  assert.equal((await call(cal.default, {})).status, 404);
});

test("api/cal: όνομα και γραμμές ως 75 bytes", () => {
  assert.equal(cal.calName(["football", "football-women", "basketball-women"], "away"),
    "ΠΑΟΚ – Ποδόσφαιρο Ανδρών & Γυναικών · Μπάσκετ Γυναικών – Εκτός έδρας");
  // Το Special Team είναι δικό του τμήμα: δεν μπλέκεται με το «Ανδρών & Γυναικών» του μπάσκετ.
  assert.equal(cal.calName(["basketball", "basketball-women", "basketball-amea"], "all"),
    "ΠΑΟΚ – Μπάσκετ Ανδρών & Γυναικών · Μπάσκετ Special Team");
  assert.equal(cal.calName(["football", "football-women", "football-b"], "all"), "ΠΑΟΚ – Ποδόσφαιρο Ανδρών & Γυναικών · ΠΑΟΚ Β");
  const long = cal.fold("X-WR-CALNAME:" + "Ποδόσφαιρο ".repeat(12));
  assert.ok(long.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  assert.equal(long.replace(/\r\n /g, ""), "X-WR-CALNAME:" + "Ποδόσφαιρο ".repeat(12));
});

test("api/admin: αγώνας της φόρμας «Νέος αγώνας»", async () => {
  const a = await import("../api/admin.js");
  assert.equal(a.athensIso("2026-11-21", "12:00"), "2026-11-21T12:00:00+02:00");
  assert.equal(a.athensIso("2027-04-11", "15:00"), "2027-04-11T15:00:00+03:00");
  const c = a.parseCustom({ section: "football-u19", date: "2026-11-21", time: "", paokHome: false, opponent: "ΑΕΚ", us: "2", them: "1" });
  assert.equal(c.error, undefined);
  const m = a.customToMatch({ _id: c.id, ...c });
  assert.deepEqual([m.home, m.away, m.score, m.timeKnown, m.start], ["ΑΕΚ", "ΠΑΟΚ", "1-2", false, "2026-11-21T18:00:00+02:00"]);
  assert.match(m.nt, /^[0-9a-f]{10}$/);
  assert.ok(a.parseCustom({ section: "football-u19", date: "2026-11-21", opponent: "" }).error);
  assert.ok(a.parseCustom({ section: "football-u19", date: "2026-11-21", opponent: "Χ", us: 1 }).error);
  assert.ok(a.parseCustom({ section: "football-u19", date: "2026-11-21", time: "25:00", opponent: "Χ" }).error);
});

test("api/admin: διοργάνωση ατομικού αθλήματος", async () => {
  const a = await import("../api/admin.js");
  const e = a.parseCompetition({ sport: "athletics", title: "  Πανελλήνιο   Κλειστού ", start: "2027-02-13", end: "",
    athletes: "Α\r\n\n  Β ", para: true, url: "https://acpaok.gr/x/" });
  assert.equal(e.error, undefined);
  assert.deepEqual([e.title, e.end, e.athletes, e.para], ["Πανελλήνιο Κλειστού", "2027-02-13", "Α\nΒ", true]);
  assert.match(e.id, /^[0-9a-f]{12}$/);
  assert.equal(a.parseCompetition({ id: "0123456789ab", sport: "judo", title: "Χ", start: "2027-01-01" }).id, "0123456789ab");
  assert.ok(a.parseCompetition({ sport: "golf", title: "Χ", start: "2027-01-01" }).error);
  assert.ok(a.parseCompetition({ sport: "judo", title: "", start: "2027-01-01" }).error);
  assert.ok(a.parseCompetition({ sport: "judo", title: "Χ", start: "2027-01-05", end: "2027-01-04" }).error);
  assert.ok(a.parseCompetition({ sport: "judo", title: "Χ", start: "2027-01-05", url: "javascript:alert(1)" }).error);
});

test("api/admin: σκόρερ από τη φόρμα", async () => {
  const a = await import("../api/admin.js");
  assert.deepEqual(a.parseScorerLines("45+1 Τζόλης πεν\nΚωνσταντέλιας 2\n12' Σβαμπ (αυτ.)\n\nΠέλκας", false), [
    { pen: true, min: "45+1", name: "Τζόλης" }, { n: 2, name: "Κωνσταντέλιας" }, { og: true, min: "12", name: "Σβαμπ" }, { name: "Πέλκας" }]);
  assert.deepEqual(a.parseScorerLines("Μάντζαρης 18", true), [{ n: 18, name: "Μάντζαρης" }]);
  assert.ok(a.parseScorerLines("Μάντζαρης", true).error);
  assert.equal(a.pointsSport("basketball-women-u16"), true);
  assert.equal(a.pointsSport("volley-u18"), true);
  assert.equal(a.pointsSport("handball-u18"), false);
  assert.equal(a.pointsSport("football"), false);
});

test("ατομικά αθλήματα: ίδια αθλήματα στο api/admin και στο events.py", async () => {
  const a = await import("../api/admin.js");
  const { readFileSync } = await import("node:fs");
  const py = readFileSync(new URL("../events.py", import.meta.url), "utf-8");
  const block = py.slice(py.indexOf("SPORTS = {"), py.indexOf("CAT_SPORT"));
  assert.deepEqual([...block.matchAll(/^\s{4}"([a-z]+)":/gm)].map((m) => m[1]), a.EVENT_SPORTS);
});

test("πληροφορίες αγώνα: έλεγχος πεδίων", async () => {
  const a = await import("../api/admin.js");
  assert.deepEqual(a.parseInfo({ tv: " Novasports  Prime ", tvUrl: "", time: "21:30", venue: "" }),
    { tv: "Novasports Prime", tvUrl: "", time: "21:30", venue: "", status: "", reason: "" });
  // Αναβολή: αρκεί μόνη της, με λόγο· άγνωστη κατάσταση αγνοείται (και ο λόγος μαζί).
  assert.deepEqual(a.parseInfo({ status: "postponed", reason: " Λόγω  καιρού " }),
    { tv: "", tvUrl: "", time: "", venue: "", status: "postponed", reason: "Λόγω καιρού" });
  assert.ok(a.parseInfo({ status: "xyz", reason: "κάτι" }).error);
  assert.ok(a.parseInfo({ tv: "", tvUrl: "", time: "", venue: "" }).error);
  assert.ok(a.parseInfo({ tvUrl: "javascript:alert(1)" }).error);
  assert.ok(a.parseInfo({ time: "25:00" }).error);
  assert.equal(a.parseInfo({ tvUrl: "https://youtu.be/abc" }).tvUrl, "https://youtu.be/abc");
});

test("api: μέτρηση εγκαταστάσεων και στατιστικά διαχειριστή", async () => {
  const h = await import("../api/health.js");
  const a = await import("../api/admin.js");
  assert.deepEqual(h.parsePing({ device: "0123456789abcdef0123456789abcdef", platform: "ios" }), { device: "0123456789abcdef0123456789abcdef", platform: "ios" });
  assert.equal(h.parsePing({ device: "x", platform: "ios" }), null);
  assert.equal(h.parsePing({ device: "0123456789abcdef", platform: "toaster" }).platform, "other");
  // Χρήση καρτελών: μόνο γνωστές καρτέλες, θετικοί ακέραιοι ως 999· «Τι ακολουθώ» ως πλήθος.
  const u = h.parsePing({ device: "0123456789abcdef", platform: "ios", usage: { home: 3, program: "2", evil: 5, sports: -1, history: 5000 },
    follow: { set: true, n: 7 } });
  assert.deepEqual(u.usage, { home: 3, program: 2, history: 999 });
  assert.deepEqual(u.follow, { set: true, n: 7 });
  assert.equal(h.parsePing({ device: "0123456789abcdef", platform: "ios", usage: { evil: 1 } }).usage, undefined);
  const us = a.summarizeUsage(
    [{ _id: "2026-11-25", tabs: { home: 4, program: 1 } }, { _id: "2026-11-01", tabs: { home: 10 } }],
    [{ last: "2026-11-25", followSet: true, follows: 4 }, { last: "2026-11-24", followSet: false }, { last: "2026-10-01", followSet: true, follows: 9 }],
    new Date("2026-11-26T10:00:00Z"));
  assert.deepEqual(us.last7, { home: 4, program: 1 });
  assert.deepEqual(us.last30, { home: 14, program: 1 });
  assert.equal(us.active7, 2); assert.equal(us.followSet, 1); assert.equal(us.avgFollows, 4);
  const now = new Date("2026-11-30T12:00:00Z"), d = (n) => new Date(now - n * 86400000);
  const s = a.summarizeDevices([
    { platform: "ios", first: d(2), last: d(1) }, { platform: "ios", first: d(40), last: d(20) },
    { platform: "android", first: d(50), last: d(45) }], now);
  assert.deepEqual([s.total, s.last7.ios, s.last30.ios, s.last30.total, s.new7.total, s.all.android], [3, 1, 2, 2, 1, 1]);
  const p = a.summarizeSubs([
    { endpoint: "https://web.push.apple.com/x", topics: ["s:football:result", "s:football:live", "m:0123456789:result"] },
    { endpoint: "https://fcm.googleapis.com/x", topics: ["s:football:result", "s:basketball:pre"] },
    { endpoint: "https://fcm.googleapis.com/y", topics: [] },
    { endpoint: "https://fcm.googleapis.com/z", topics: ["s:football:result"], gone: true }], h.service);
  assert.deepEqual([p.total, p.gone, p.byService.google, p.byService.apple, p.noTopics, p.matchFollowers], [3, 1, 2, 1, 1, 1]);
  assert.deepEqual(p.sections.football, { devices: 2, pre: 0, time: 0, live: 1, result: 2 });
});

test("api/manifest: δεύτερο εικονίδιο για τον διαχειριστή", async () => {
  const { adminManifest } = await import("../api/manifest.js");
  const m = adminManifest();
  assert.equal(m.short_name, "PAOK Admin");
  assert.equal(m.start_url, "./?app=admin#/admin");
  assert.notEqual(m.id, "./");
});

test("σήμα αντιπάλου: διεύθυνση ή μικρή εικόνα", async () => {
  const a = await import("../api/admin.js");
  const ok = a.parseCrest({ sport: "Βόλεϊ", name: " ΑΟ  Θήρας ", url: "https://epesth.gr/x.gif" });
  assert.equal(ok.id, "Βόλεϊ|ΑΟ Θήρας");
  assert.ok(a.parseCrest({ sport: "Βόλεϊ", name: "Χ", url: "data:image/png;base64,iVBORw0KGgo=" }).id);
  assert.ok(a.parseCrest({ sport: "Βόλεϊ", name: "Χ", url: "javascript:alert(1)" }).error);
  assert.ok(a.parseCrest({ sport: "Βόλεϊ", name: "Χ", url: "data:text/html;base64,AAAA" }).error);
  assert.ok(a.parseCrest({ sport: "Βόλεϊ", name: "Χ", url: "" }).error);
  assert.ok(!a.parseCrest({ sport: "Βόλεϊ", name: "Χ" }, false).error);
});

test("σήμα: σελίδα (π.χ. Facebook) δεν περνά για εικόνα", async () => {
  const a = await import("../api/admin.js");
  const resp = (status, type) => async () => ({ ok: status < 400, status, headers: { get: () => type } });
  assert.equal(await a.looksLikeImage("https://x/y.png", resp(200, "image/png")), true);
  assert.equal(await a.looksLikeImage("https://www.facebook.com/share/1/", resp(200, "text/html; charset=utf-8")), false);
  assert.equal(await a.looksLikeImage("https://blocked/y.png", resp(403, "text/html")), true);
  assert.equal(await a.looksLikeImage("https://down/y.png", async () => { throw new Error("x"); }), true);
});


test("Ιστορικό: στόχος και περιγραφή κάθε αλλαγής του διαχειριστή", () => {
  assert.deepEqual(admin.auditTarget({ action: "score", nt: "0123456789" }), { coll: "admin", id: "0123456789" });
  assert.equal(admin.auditTarget({ action: "score", nt: "0123456789", dry: true }), null);
  assert.equal(admin.auditTarget({ action: "stats" }), null);
  const b = { action: "match-save", match: { section: "football-u19", opponent: "Βόλος" } };
  const t = admin.auditTarget(b);
  assert.equal(t.coll, "custom");
  assert.match(t.id, /^[0-9a-f]{12}$/);
  assert.equal(b.match.id, t.id);  // το νέο κλειδί περνά στη φόρμα, ώστε να βρεθεί μετά
  assert.deepEqual(admin.auditTarget({ action: "crest-delete", crest: { sport: "Πόλο", name: "Ηλυσιακός" } }), { coll: "crests", id: "Πόλο|Ηλυσιακός" });
  assert.equal(admin.auditLabel("score", { home: 1, away: 0 }, { home: 2, away: 0, final: true }), "Σκορ 2-0 (τελικό) · ήταν 1-0");
  assert.equal(admin.auditLabel("match-save", null, { opponent: "Βόλος", date: "2026-12-05", us: 3, them: 1 }), "Νέος αγώνας: Βόλος 2026-12-05 (3-1)");
  assert.equal(admin.auditLabel("event-delete", { title: "Πάλη" }, { title: "Πάλη", hidden: true }), "Κρύψιμο διοργάνωσης: Πάλη");
});

test("Ακαδημίες: το άθλημα βγαίνει σωστά στις ειδοποιήσεις (καλάθι, σετ)", () => {
  const m = { nt: "0123456789", section: "basketball-u18", home: "ΠΑΟΚ", away: "Άρης", competition: "Εφήβων" };
  assert.match(admin.message(m, { event: "goal", side: "home", home: 3, away: 0, points: 3 }).payload.title, /^🏀 ΤΡΙΠΟΝΤΟ ΤΟΥ ΠΑΟΚ/);
  const v = { ...m, section: "volley-women-u18" };
  assert.match(admin.message(v, { event: "period", period: 1, home: 1, away: 0, set: { home: 25, away: 20 } }).payload.title, /\(25–20\)/);
});

test("api/manifest: απόλυτες διευθύνσεις και κλειδί μεταβιβάσεων στη διεύθυνση έναρξης", async () => {
  const { absolutize } = await import("../api/manifest.js");
  const m = absolutize({ id: "./", start_url: "./", scope: "./", icons: [{ src: "icons/a.png" }], shortcuts: [{ url: "./#/x", icons: [{ src: "icons/b.png" }] }] },
    "https://paokalendar.gr/manifest.webmanifest");
  assert.equal(m.start_url, "/"); assert.equal(m.scope, "/"); assert.equal(m.icons[0].src, "/icons/a.png"); assert.equal(m.shortcuts[0].url, "/#/x");
  const t = absolutize({ id: "/metavivaseis/", start_url: "/metavivaseis/", icons: [{ src: "../icons/a.png" }] }, "https://paokalendar.gr/metavivaseis/manifest.webmanifest");
  assert.equal(t.icons[0].src, "/icons/a.png");
});
