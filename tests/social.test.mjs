// Οι κανόνες του πλάνου social (social/week.mjs), χωρίς εικόνες.
import test from "node:test";
import assert from "node:assert/strict";
import { blockKey, cleanTeam, panorama, plan, row, savedCrests, weekGrid } from "../social/week.mjs";

const NAMES = { teams: { "football:Ολυμπιακός": { name: "Ολυμπιακός", logo: "olympiakos.png" } }, venues: {}, tv: { "ΣΚΑΪ / SPORT FM TV 1": "ΣΚΑΪ" } };
const M = (section, start, home, away, extra = {}) => ({
  section, start, home, away, paokHome: home === "ΠΑΟΚ", timeKnown: true, venue: "", tv: "", score: "",
  competition: "League", homeLogo: "", awayLogo: "", ...extra,
});
const find = (p, what, day) => p.items.find((i) => i.what === what && i.day === day);

test("Μπλοκ: η Δευτέρα πάει με το Σαββατοκύριακο, Τρίτη ως Παρασκευή μεσοβδόμαδο", () => {
  assert.deepEqual(blockKey("2026-11-07"), { key: "2026-11-07", kind: "weekend" });
  assert.deepEqual(blockKey("2026-11-09"), { key: "2026-11-07", kind: "weekend" });
  assert.deepEqual(blockKey("2026-11-10"), { key: "2026-11-10", kind: "midweek" });
  assert.deepEqual(blockKey("2026-11-13"), { key: "2026-11-10", kind: "midweek" });
});

test("Από 01.12.2026: Σαββατοκύριακο Παρασκευή–Δευτέρα (η αγωνιστική), εβδομάδα Τρίτη–Πέμπτη", () => {
  assert.deepEqual(blockKey("2026-12-04"), { key: "2026-12-04", kind: "weekend" });
  assert.deepEqual(blockKey("2026-12-05"), { key: "2026-12-04", kind: "weekend" });
  assert.deepEqual(blockKey("2026-12-07"), { key: "2026-12-04", kind: "weekend" });
  assert.deepEqual(blockKey("2026-12-10"), { key: "2026-12-08", kind: "midweek" });
  // Αγωνιστική από Παρασκευή: πρόγραμμα Παρασκευή 09:00 (ή Πέμπτη βράδυ μετά τα αποτελέσματα της εβδομάδας).
  const ms = [
    M("basketball", "2026-12-08T19:00:00+02:00", "ΠΑΟΚ", "Bosna"),
    M("volley", "2026-12-10T18:00:00+02:00", "ΠΑΟΚ", "Άρης"),
    M("football", "2026-12-11T20:00:00+02:00", "ΠΑΟΚ", "Ολυμπιακός"),
    M("basketball", "2026-12-13T13:00:00+02:00", "Ολυμπιακός", "ΠΑΟΚ"),
  ];
  const p = plan(ms, "2026-12-08", { names: NAMES });
  const sched = p.items.find((i) => i.what === "schedule" && i.block === "2026-12-11");
  const res = p.items.find((i) => i.what === "results" && i.block === "2026-12-08");
  assert.equal(`${res.day} ${res.time}`, "2026-12-10 21:00");
  assert.equal(`${sched.day} ${sched.time}`, "2026-12-10 21:30");
  assert.equal(sched.lines.length, 2);
  // Χωρίς αγώνα την Παρασκευή: πρόγραμμα Σάββατο 09:00 (ή Παρασκευή βράδυ).
  const p2 = plan([M("basketball", "2026-12-08T19:00:00+02:00", "ΠΑΟΚ", "Bosna"),
    M("football", "2026-12-12T20:00:00+02:00", "ΠΑΟΚ", "Ολυμπιακός")], "2026-12-08", { names: NAMES });
  const s2 = p2.items.find((i) => i.what === "schedule" && i.block === "2026-12-11");
  assert.equal(`${s2.day} ${s2.time}`, "2026-12-12 09:00");
});

test("Αποτελέσματα το ίδιο βράδυ ως τις 21:00 (αλλιώς 08:30), πρόγραμμα το πρωί μετά από αυτά", () => {
  const ms = [
    M("basketball", "2026-11-07T17:30:00+02:00", "ΠΑΟΚ", "Vikos Falcons"),
    M("football", "2026-11-08T21:00:00+02:00", "Ολυμπιακός", "ΠΑΟΚ"),
    M("volley", "2026-11-09T19:30:00+02:00", "Καλαμάτα", "ΠΑΟΚ"),
    M("basketball", "2026-11-10T19:00:00+02:00", "Balkan", "ΠΑΟΚ"),
    M("volley", "2026-11-13T18:30:00+02:00", "ΠΑΟΚ", "Άρης"),
  ];
  const p = plan(ms, "2026-11-06", { names: NAMES });
  // Σαββατοκύριακο (Σάββατο–Δευτέρα): πρόγραμμα Σάββατο 09:00.
  const sched = find(p, "schedule", "2026-11-07");
  assert.equal(sched.time, "09:00");
  assert.deepEqual(sched.cards.map((c) => c.file), ["2026-11-07_2026-11-09"]);  // 3 αγώνες: μία κάρτα
  assert.match(sched.caption, /3 αγώνες σε 3 αθλήματα, από Σάββατο ως Δευτέρα, με το Ολυμπιακός–ΠΑΟΚ την Κυριακή στις 21:00/);
  // Το βόλεϊ της Δευτέρας (19:30) τελειώνει μετά τις 21:00: αποτελέσματα Τρίτη 08:30, πρόγραμμα εβδομάδας 09:00.
  assert.equal(find(p, "results", "2026-11-10").time, "08:30");
  const mid = find(p, "schedule", "2026-11-10");
  assert.equal(mid.time, "09:00");
  assert.deepEqual(mid.cards.map((c) => c.file), ["2026-11-10_2026-11-13"]);  // 2 αγώνες: μία κάρτα
  assert.deepEqual(mid.cards[0].sections.map((x) => `${x.day} ${x.date}`), ["Τρίτη 10.11", "Παρασκευή 13.11"]);
  // Κάθε post έχει μόνο ένα είδος καρτών.
  for (const it of p.items.filter((i) => i.type === "post")) {
    assert.equal(new Set(it.cards.map((c) => c.kind)).size <= 1, true, it.title);
  }
  // Stories: πρωί κάθε μέρας αγώνα και αποτελέσματα μετά τον τελευταίο.
  assert.equal(find(p, "today", "2026-11-08").time, "09:00");
  assert.equal(find(p, "dayResults", "2026-11-08").time, "23:30");
  assert.equal(find(p, "dayResults", "2026-11-08").cards.length, 0);  // δεν έχει ακόμα σκορ
  // Το Reel δεν το βάζει πια το plan() (βλ. addPairs).
  assert.equal(p.items.some((i) => i.type === "reel"), false);
});

test("Αποτελέσματα εβδομάδας Παρασκευή βράδυ: το Σαββατοκύριακο ανεβαίνει 30' μετά, όχι Σάββατο πρωί", () => {
  const ms = [
    M("handball", "2026-11-27T18:00:00+02:00", "ΠΑΟΚ", "Ramhat Hashron"),   // τελειώνει ~19:35
    M("volley", "2026-11-28T19:00:00+02:00", "ΠΑΟΚ", "Ολυμπιακός"),
  ];
  const p = plan(ms, "2026-11-26", { names: NAMES });
  assert.equal(`${find(p, "results", "2026-11-27").time}`, "20:30");
  assert.equal(`${find(p, "schedule", "2026-11-27").time}`, "21:00");
});

test("Αποτελέσματα: μόνο όσοι αγώνες έχουν σκορ, και αναφέρονται όσοι λείπουν", () => {
  const ms = [
    M("basketball", "2026-10-31T17:30:00+02:00", "Ηρακλής", "ΠΑΟΚ", { score: "53-63" }),
    M("volley", "2026-10-31T18:00:00+02:00", "ΠΑΟΚ", "Κηφισιά", { score: "3-1" }),
    M("futsal", "2026-11-01T18:00:00+02:00", "ΠΑΟΚ", "Κορυδαλλός"),
  ];
  // Ο τελευταίος αγώνας τελειώνει πριν από τις 21:00: αποτελέσματα το ίδιο βράδυ.
  const r = find(plan(ms, "2026-11-02", { names: NAMES }), "results", "2026-11-01");
  assert.equal(r.time, "20:30");
  assert.deepEqual(r.cards.map((c) => c.file), ["2026-10-31"]);
  assert.deepEqual(r.missing, ["ΠΑΟΚ – Κορυδαλλός"]);
  assert.match(r.caption, /2 νίκες σε 2 αγώνες/);
});

test("Γραμμή εικόνας: όνομα, σήμα, κανάλι, σκορ από την πλευρά του ΠΑΟΚ", () => {
  const r = row(M("football", "2026-11-08T21:00:00+02:00", "Ολυμπιακός", "ΠΑΟΚ",
    { score: "1-2", tv: "ΣΚΑΪ / SPORT FM TV 1", competition: "Super League" }), NAMES);
  assert.equal(r.opponent, "Ολυμπιακός");
  assert.match(r.logo, /social\/logos\/olympiakos\.png$/);
  assert.deepEqual([r.tv, r.time, r.home, r.us, r.them, r.competition], ["ΣΚΑΪ", "21:00", false, 2, 1, undefined]);
  assert.equal(row(M("basketball", "2026-11-10T19:00:00+02:00", "Balkan", "ΠΑΟΚ", { competition: "EuroCup" }), NAMES).competition, "EuroCup");
});

test("Καθάρισμα ονομάτων", () => {
  assert.equal(cleanTeam("Α.Ο.Καλαμάτα 80 Affidea"), "Καλαμάτα 80");
  assert.equal(cleanTeam("ΟΔΥΣΣΕΑΣ ΜΟΣΧΑΤΟΥ WFC"), "ΟΔΥΣΣΕΑΣ ΜΟΣΧΑΤΟΥ");
  assert.equal(cleanTeam("Γ.Α.Σ ΚΑΜΑΤΕΡΟΥ"), "ΚΑΜΑΤΕΡΟΥ");
  assert.equal(cleanTeam("ΣΑΛΑΜΙΝΑ ΓΣ"), "ΣΑΛΑΜΙΝΑ");
  assert.equal(cleanTeam("Balkan"), "Balkan");
});

test("Ακαδημίες: πρόγραμμα Σάββατο 09:00, αποτελέσματα όπως τα κανονικά, δικές τους κάρτες", async () => {
  const { academyPlan, academyLabels } = await import("../social/week.mjs");
  const names = { ...NAMES, labels: academyLabels([
    { key: "football-u19", sport: "Ποδόσφαιρο", name: "Κ19", academy: true },
    { key: "football-b", sport: "Ποδόσφαιρο", name: "ΠΑΟΚ Β", academy: true },
    { key: "basketball-u18", sport: "Μπάσκετ", name: "Έφηβοι", academy: true }]) };
  const ms = [
    M("basketball-u18", "2026-11-21T11:00:00+02:00", "ΠΑΟΚ", "Ηρακλής"),
    M("football-u19", "2026-11-21T13:00:00+02:00", "Άρης", "ΠΑΟΚ"),
    M("football-b", "2026-11-23T15:00:00+02:00", "ΠΑΟΚ", "Νίκη Βόλου"),
    M("basketball-u18", "2026-11-25T18:00:00+02:00", "ΠΑΟΚ", "Μακεδονικός"),  // μεσοβδόμαδο: όχι
  ];
  const items = academyPlan(ms, "2026-11-19", { names });
  const s = items.find((i) => i.what === "academySchedule");
  assert.equal(s.day, "2026-11-21"); assert.equal(s.time, "09:00");
  // Μία κάρτα ανά άθλημα (ποδόσφαιρο πρώτα), με τις μέρες από κάτω.
  assert.deepEqual(s.cards.map((c) => c.file), ["akadimies-2026-11-21-football", "akadimies-2026-11-21-basketball"]);
  assert.equal(s.cards[0].kick, "ΥΠΟΔΟΜΕΣ · ΠΡΟΓΡΑΜΜΑ");
  assert.equal(s.cards[0].academy, true);
  assert.deepEqual([s.cards[0].day, s.cards[0].date], ["Ποδόσφαιρο", "21–23.11"]);
  assert.deepEqual(s.cards[0].sections.map((x) => [x.day, x.date, x.matches.map((r) => r.section)]),
    [["Σάββατο", "21.11", ["Κ19"]], ["Δευτέρα", "23.11", ["Β' Ομάδα"]]]);
  assert.deepEqual([s.cards[1].day, s.cards[1].date], ["Μπάσκετ", "21.11"]);
  assert.equal(s.until, "2026-11-23T15:00:00+02:00");
  assert.equal(s.lines.length, 3);
  assert.equal(s.lines[0], "Ποδόσφαιρο Κ19: Άρης – ΠΑΟΚ, Σάβ 21.11 13:00");
  assert.match(s.caption, /3 αγώνες σε 2 αθλήματα/);
  const r = items.find((i) => i.what === "academyResults");
  // Ο τελευταίος αγώνας (Δευτέρα 15:00) τελειώνει πριν από τις 21:00: αποτελέσματα το ίδιο βράδυ.
  assert.equal(`${r.day} ${r.time}`, "2026-11-23 17:30"); assert.equal(r.missing.length, 3);
});

test("Ακαδημίες: χωριστά stories «Σήμερα» και «Αποτελέσματα ημέρας», κάθε μέρα με αγώνα", async () => {
  const { academyStories, academyLabels } = await import("../social/week.mjs");
  const names = { ...NAMES, labels: academyLabels([
    { key: "football-u19", sport: "Ποδόσφαιρο", name: "Κ19", academy: true },
    { key: "basketball-u18", sport: "Μπάσκετ", name: "Έφηβοι", academy: true }]) };
  const ms = [
    M("basketball-u18", "2026-11-21T11:00:00+02:00", "ΠΑΟΚ", "Ηρακλής", { score: "80-70" }),
    M("football-u19", "2026-11-21T13:00:00+02:00", "Άρης", "ΠΑΟΚ"),
    M("basketball-u18", "2026-11-25T18:00:00+02:00", "ΠΑΟΚ", "Μακεδονικός"),  // και μεσοβδόμαδα
  ];
  const items = academyStories(ms, "2026-11-19", { names, mainDays: new Set(["2026-11-21"]) });
  const get = (what, day) => items.find((i) => i.what === what && i.day === day);
  const t = get("academyToday", "2026-11-21");
  assert.equal(t.type, "story"); assert.equal(t.time, "09:10");   // 10' μετά το «Σήμερα παίζει»
  assert.deepEqual(t.cards.map((c) => [c.day, c.date, c.story, c.kick]),
    [["Ποδόσφαιρο", "21.11", true, "ΥΠΟΔΟΜΕΣ · ΠΡΟΓΡΑΜΜΑ"], ["Μπάσκετ", "21.11", true, "ΥΠΟΔΟΜΕΣ · ΠΡΟΓΡΑΜΜΑ"]]);
  const r = get("academyDayResults", "2026-11-21");
  assert.equal(r.time, "15:30");   // ο τελευταίος (13:00 + 115') + 20', στη μισή ώρα
  assert.deepEqual(r.cards.map((c) => c.day), ["Μπάσκετ"]);   // μόνο όσα έχουν σκορ
  assert.deepEqual(r.missing, ["Άρης – ΠΑΟΚ"]);
  assert.equal(get("academyToday", "2026-11-25").time, "09:00");   // χωρίς κανονικό αγώνα: ίδια ώρα
  assert.notEqual(t.cards[0].file, "akadimies-2026-11-21-football");   // όχι ίδιο αρχείο με το post
});

test("Ακαδημίες: τα stories τους μέσα στα κανονικά", async () => {
  const { mergeStories } = await import("../social/week.mjs");
  const items = [
    { type: "story", what: "today", day: "2026-11-21", time: "09:00", cards: ["a"] },
    { type: "story", what: "dayResults", day: "2026-11-21", time: "15:00", cards: ["b"], missing: [] },
  ];
  const out = mergeStories(items, [
    { type: "story", what: "academyToday", academy: true, day: "2026-11-21", time: "09:10", cards: ["x", "y"] },
    { type: "story", what: "academyDayResults", academy: true, day: "2026-11-21", time: "15:30", cards: ["z"], missing: ["Άρης – ΠΑΟΚ"] },
    { type: "story", what: "academyToday", academy: true, day: "2026-11-25", time: "09:00", cards: ["w"] },
  ]);
  assert.equal(out.length, 3);
  assert.deepEqual(out[0].cards, ["a", "x", "y"]);
  assert.deepEqual([out[1].cards, out[1].time, out[1].missing], [["b", "z"], "15:30", ["Άρης – ΠΑΟΚ"]]);
  assert.deepEqual([out[2].what, out[2].title, out[2].cards], ["today", "Σήμερα παίζει", ["w"]]);
});

test("Σκακιέρα: ακαδημίες μέσα στο carousel, τα αποτελέσματα πριν από δεύτερο πρόγραμμα στη σειρά", async () => {
  const { gridOrder, mergeAcademy } = await import("../social/week.mjs");
  const items = [
    { type: "post", what: "schedule", block: "2026-11-21", day: "2026-11-20", time: "21:00", first: "2026-11-21T11:00",
      cards: [1], lines: ["a"], until: "2026-11-22T18:00", caption: "x\n\nΏρες" },
    { type: "post", what: "results", block: "2026-11-17", day: "2026-11-21", time: "09:00", ends: "2026-11-20T20:35",
      cards: [2], caption: "y\n\nΌλα τα σκορ" },
  ];
  const acad = [
    { what: "academySchedule", block: "2026-11-21", cards: [3, 4], lines: ["b", "c"], until: "2026-11-23T15:00" },
  ];
  const out = gridOrder(mergeAcademy(items, acad), { day: "2026-11-17", time: "19:00", what: "schedule" });
  const [s, r] = out;
  assert.deepEqual(s.cards, [1, 3, 4]);                    // κανονικό εξώφυλλο, μετά οι ακαδημίες
  assert.equal(s.until, "2026-11-23T15:00");
  assert.match(s.caption, /οι 2 αγώνες των υποδομών/);
  assert.equal(`${r.day} ${r.time} ${r.grid}`, "2026-11-20 21:00 ⬜");   // αποτελέσματα πρώτα
  assert.equal(`${s.day} ${s.time} ${s.grid}`, "2026-11-20 21:30 ⬛");
  assert.equal(s.after, "2026-11-20-2100-results");
});

test("Αλλαγή μετά το post: νέος αγώνας μετά την ανάρτηση του προγράμματος βγάζει story", async () => {
  const { changeStories } = await import("../social/week.mjs");
  const ms = [
    M("volley-women", "2026-11-18T18:00:00+02:00", "ΠΑΟΚ", "Μαρκόπουλο", { score: "3-0" }),
    M("handball-women", "2026-11-20T19:00:00+02:00", "Πυλαία", "ΠΑΟΚ"),
  ];
  // Τρίτη: το πρόγραμμα της εβδομάδας ανεβαίνει.
  const tue = plan(ms, "2026-11-17", { names: NAMES }).items;
  const s0 = tue.find((i) => i.what === "schedule" && i.day === "2026-11-17");
  assert.equal(changeStories(tue, [], "2026-11-17T20:00", ms, NAMES).length, 0);
  assert.deepEqual(s0.sentLines, s0.lines);
  // Παρασκευή: μπήκε ο αγώνας του futsal στις 14:00. Το πρόγραμμα της Τρίτης μένει στο πλάνο ως «posted».
  const ms2 = [...ms, M("futsal", "2026-11-20T14:00:00+02:00", "ΠΑΟΚ", "Αθήνα 90")];
  const fri = plan(ms2, "2026-11-20", { names: NAMES }).items;
  const s1 = fri.find((i) => i.what === "schedule" && i.track === s0.track);
  assert.equal(s1.posted, true);
  const [c] = changeStories(fri, tue, "2026-11-20T00:05", ms2, NAMES);
  assert.equal(`${c.type} ${c.day} ${c.time}`, "story 2026-11-20 00:05");
  assert.deepEqual(c.cards.map((x) => [x.kick, x.day, x.matches.map((r) => r.opponent)]),
    [["ΑΛΛΑΓΗ ΠΡΟΓΡΑΜΜΑΤΟΣ", "Παρασκευή", ["Αθήνα 90"]]]);
  assert.match(c.note, /Νέος: Φούτσαλ Ανδρών: ΠΑΟΚ – Αθήνα 90, Παρ 20\.11 14:00/);
  // Στο επόμενο τρέξιμο κρατά την ίδια ώρα (ίδια αλλαγή), και μετά τον τελευταίο αγώνα σταματά.
  const again = plan(ms2, "2026-11-20", { names: NAMES }).items;
  assert.equal(changeStories(again, [...fri, c], "2026-11-20T02:00", ms2, NAMES)[0].time, "00:05");
  assert.equal(changeStories(plan(ms2, "2026-11-20", { names: NAMES }).items, [...fri, c], "2026-11-20T19:30", ms2, NAMES).length, 0);
  // Ώρα που άλλαξε: «Άλλαξε».
  const ms3 = [ms[0], { ...ms[1], start: "2026-11-20T20:30:00+02:00" }];
  const [c3] = changeStories(plan(ms3, "2026-11-19", { names: NAMES }).items, tue, "2026-11-19T10:00", ms3, NAMES);
  assert.match(c3.note, /^Άλλαξε: Χάντμπολ Γυναικών: Πυλαία – ΠΑΟΚ, Παρ 20\.11 20:30/);
});

test("Γήπεδο με το όνομα σε εισαγωγικά", () => {
  const r = row(M("futsal", "2026-11-20T14:00:00+02:00", "ΠΑΟΚ", "Αθήνα 90", { venue: "Κλειστό «Κατσιμήδειο» Τρικάλων" }), NAMES);
  assert.equal(r.venue, "Κατσιμήδειο Τρικάλων");
  assert.equal(row(M("volley", "2026-11-20T14:00:00+02:00", "Άρης", "ΠΑΟΚ", { venue: "Κλειστό Γυμναστήριο Μίκρας" }), NAMES).venue, "Μίκρας");
});

test("Αλλαγή: όσο το πρόγραμμα περιμένει τα αποτελέσματα («after»), δεν έχει ανέβει", async () => {
  const { changeStories } = await import("../social/week.mjs");
  const items = [
    { type: "post", what: "results", day: "2026-11-20", time: "21:00", missing: ["Πυλαία – ΠΑΟΚ"] },
    { type: "post", what: "schedule", track: "weekend-2026-11-21", day: "2026-11-20", time: "21:30",
      after: "2026-11-20-2100-results", until: "2026-11-23T20:00:00+02:00", lines: ["Β: Ρέθυμνο – ΠΑΟΚ, Γυμναστήριο"] },
  ];
  const prev = structuredClone(items);
  items[1].lines = ["Β: Ρέθυμνο – ΠΑΟΚ, Μελίνα Μερκούρη"];
  assert.equal(changeStories(items, prev, "2026-11-20T23:08").length, 0);
  assert.equal(items[1].sentLines, undefined);
  items[0].missing = [];
  assert.equal(changeStories(items, prev, "2026-11-20T23:20").length, 0);   // ανεβαίνει τώρα, με τις νέες γραμμές
  assert.deepEqual(items[1].sentLines, ["Β: Ρέθυμνο – ΠΑΟΚ, Μελίνα Μερκούρη"]);
});

test("Ενδιάμεσα: Τετάρτη ⬜ / Πέμπτη ⬛ ανάμεσα σε πρόγραμμα και αποτελέσματα, Reel εναλλάξ κάθε εβδομάδα", async () => {
  const { addPairs } = await import("../social/week.mjs");
  const P = (day, time, grid) => ({ type: "post", day, time, grid, what: grid === "⬛" ? "schedule" : "results" });
  // Εβδομάδα 07.12 (μονή: Reel ⬜). Πρόγραμμα Τρίτη, αποτελέσματα Παρασκευή βράδυ.
  const items = [P("2026-12-07", "08:30", "⬜"), P("2026-12-08", "09:00", "⬛"), P("2026-12-11", "20:30", "⬜"), P("2026-12-12", "09:00", "⬛")];
  const out = addPairs(items, null, { today: "2026-12-06", to: "2026-12-12", now: "2026-12-06T10:00", gameDays: new Set(["2026-12-10"]) });
  assert.deepEqual(out.map((e) => `${e.day} ${e.time} ${e.grid} ${e.type}`),
    ["2026-12-09 19:00 ⬜ reel", "2026-12-10 13:00 ⬛ post"]);
  assert.equal(out.find((e) => e.type === "post").title, "Ο μήνας του ΠΑΟΚ");   // πρώτη εβδομάδα του μήνα
  // Η εβδομάδα κλείνει Τετάρτη βράδυ: μετά τα αποτελέσματα, Πέμπτη ⬛ και Παρασκευή ⬜. Εβδομάδα 14.12 (ζυγή: Reel ⬛).
  const early = [P("2026-12-15", "09:00", "⬛"), P("2026-12-16", "21:30", "⬜"), P("2026-12-19", "09:00", "⬛")];
  const o2 = addPairs(early, null, { today: "2026-12-13", to: "2026-12-19", now: "2026-12-13T10:00" });
  assert.deepEqual(o2.map((e) => `${e.day} ${e.grid} ${e.type}`), ["2026-12-17 ⬛ reel", "2026-12-18 ⬜ post"]);
  assert.equal(o2.find((e) => e.type === "post").title, "Φόρμα");   // η σειρά συνεχίζει μετά τον απολογισμό
  // Χωρίς αγώνες μέσα στην εβδομάδα: μετά τα ⬜ αποτελέσματα του Σαββατοκύριακου, Τετάρτη ⬛ και Πέμπτη ⬜.
  const none = [P("2026-12-14", "08:30", "⬜"), P("2026-12-19", "09:00", "⬛")];
  assert.deepEqual(addPairs(none, null, { today: "2026-12-13", to: "2026-12-19", now: "2026-12-13T10:00" })
    .map((e) => `${e.day} ${e.grid}`), ["2026-12-16 ⬛", "2026-12-17 ⬜"]);
  // Εβδομάδα που δεν χωράει ολόκληρη στο πλάνο: αποφασίζεται αργότερα.
  assert.equal(addPairs(items, null, { today: "2026-12-03", to: "2026-12-09", now: "2026-12-03T10:00" })
    .filter((e) => e.week === "2026-12-07").length, 0);
  // Ό,τι αποφασίστηκε μένει, και όσα πέρασε η ώρα τους σημειώνονται ως ανεβασμένα.
  const kept = addPairs([], null, { today: "2026-12-10", to: "2026-12-16", now: "2026-12-10T12:00", prev: out });
  assert.deepEqual(kept.map((e) => `${e.day} ${e.grid} ${e.posted || false}`), ["2026-12-09 ⬜ true", "2026-12-10 ⬛ false"]);
});

test("Όσα πέρασε η ώρα τους μένουν στο πλάνο για 2 μέρες (π.χ. αποτελέσματα 08:30, ενημέρωση 10:00)", () => {
  const ms = [
    M("football", "2026-11-29T21:00:00+02:00", "ΑΕΚ", "ΠΑΟΚ", { score: "3-2" }),
    M("basketball", "2026-12-01T19:00:00+02:00", "ΠΑΟΚ", "Άρης"),
  ];
  const last = { day: "2026-11-28", time: "09:00", what: "schedule" };
  const g = (today, now) => weekGrid(ms, [], today, now, { names: NAMES, last });
  const res = (p) => p.items.find((i) => i.what === "results" && i.day === "2026-11-30");
  const a = res(g("2026-11-30", "2026-11-30T10:01"));
  assert.ok(a && a.posted && a.cards.length, "μένει με τις εικόνες του μετά τις 08:30");
  assert.ok(res(g("2026-12-02", "2026-12-02T08:00")), "μένει ως τις 08:30 της μεθεπόμενης μέρας");
  assert.equal(res(g("2026-12-02", "2026-12-02T08:31")), undefined, "μετά από 2 μέρες φεύγει");
});

test("ακαδημίες: τα σήματα του διαχειριστή (#/academies/crests) μπαίνουν και στις εικόνες", () => {
  const names = { ...NAMES, sports: { "football-u13": "Ποδόσφαιρο" },
    crests: savedCrests([{ sport: "Ποδόσφαιρο", name: "ΑΚΑΔ. ΠΟΔ. ΝΕΑΠΟΛΗΣ", url: "data:image/png;base64,AAAA" }]) };
  const away = M("football-u13", "2026-12-13T13:30:00+02:00", "ΑΚΑΔ. ΠΟΔ. ΝΕΑΠΟΛΗΣ", "ΠΑΟΚ", { homeLogo: "https://x/y.png" });
  assert.equal(row(away, names).logo, "data:image/png;base64,AAAA");
  // Άλλο άθλημα ή άγνωστη ομάδα: το σήμα της πηγής.
  assert.equal(row({ ...away, home: "ΠΡΩΤΕΑΣ (1)" }, names).logo, "https://x/y.png");
  assert.equal(row({ ...away, section: "football" }, NAMES).logo, "https://x/y.png");
});

test("πανόραμα: 3+ κάρτες → πρώτη κάρτα και λεζάντα ανά μέρα, αλλιώς κάθε αγώνας χωριστά, χωρίς να ξεχωρίζει κανείς", () => {
  const names = { ...NAMES, sports: { "basketball-u16": "Μπάσκετ" }, labels: { "basketball-u16": "Μπάσκετ Παίδες" } };
  const games = [
    M("basketball", "2026-12-19T15:30:00Z", "Μαρούσι", "ΠΑΟΚ"),
    M("football", "2026-12-19T17:30:00Z", "Αστέρας Τρίπολης", "ΠΑΟΚ"),
    M("basketball-u16", "2026-12-20T09:00:00Z", "ΠΑΟΚ", "Άρης"),
  ];
  const big = { type: "post", what: "schedule", block: "2026-12-18", day: "2026-12-18", cards: [{}, {}, {}], games };
  panorama(big, names);
  assert.equal(big.cards.length, 4);
  assert.equal(big.cards[0].kind, "overview");
  assert.deepEqual(big.cards[0].spec.rows.map((r) => r.main), ["2 αγώνες", "1 αγώνας"]);
  assert.match(big.caption, /📅 Σάββατο 19\.12 · 2 αγώνες · ⚽🏀/);
  assert.doesNotMatch(big.caption, /με το/);
  assert.equal(big.games, undefined);
  assert.match(big.cards[1].caption ?? "", /^$|⚪️⚫️/);
  const small = { type: "post", what: "schedule", block: "2026-12-18", day: "2026-12-18", cards: [{}], games };
  panorama(small, names);
  assert.equal(small.cards.length, 1);
  assert.match(small.caption, /🏀 Μπάσκετ Ανδρών: Μαρούσι – ΠΑΟΚ, Σάββατο 17:30/);
  assert.match(small.caption, /👶 Υποδομές:\n🏀 Μπάσκετ Παίδες: ΠΑΟΚ – Άρης, Κυριακή 11:00/);
});

test("Υποδομές: τα αποτελέσματα της εβδομάδας τις έχουν και πριν από το ACADEMY_MIDWEEK_FROM, το πρόγραμμα όχι", async () => {
  const { academyPlan } = await import("../social/week.mjs");
  const ms = [{ section: "basketball-u16", uid: "x", start: "2026-12-16T21:30:00+02:00", timeKnown: true, home: "Μαχητές",
    away: "ΠΑΟΚ", paokHome: false, score: "69-82", venue: "", tv: "", competition: "Παίδων" }];
  const names = { teams: {}, venues: {}, tv: {}, crests: {}, labels: { "basketball-u16": "Μπάσκετ Παίδες" }, sports: { "basketball-u16": "Μπάσκετ" } };
  const items = academyPlan(ms, "2026-12-17", { names });
  assert.deepEqual(items.map((i) => i.what), ["academyResults"]);
  assert.equal(items[0].record.w, 1);
});

test("Λεζάντες: ονόματα με κεφαλαία γίνονται πεζά με τόνους, αρκτικόλεξα μένουν", async () => {
  const { nice } = await import("../social/greek.mjs");
  assert.equal(nice("ΑΚ ΚΑΒΑΛΑΣ ΟΙ ΠΑΝΘΗΡΕΣ"), "ΑΚ Καβάλας οι Πάνθηρες");
  assert.equal(nice("ΤΡΑΧΩΝΕΣ ΑΛΙΜΟΥ"), "Τράχωνες Αλίμου");
  assert.equal(nice("ΘΕΣΣ/ΝΙΚΗ Ο ΑΡΗΣ"), "Θεσσαλονίκη ο Άρης");
  assert.equal(nice("ΧΑΝΘ"), "ΧΑΝΘ");
  assert.equal(nice("Αστέρας Τρίπολης"), "Αστέρας Τρίπολης");
  assert.equal(nice("AIRDOME SKG BASKETBALL"), "AIRDOME SKG BASKETBALL");
});

test("Ατομικά: γραμμές αποτελεσμάτων, διπλές διοργανώσεις, κάρτες στο post και στα stories", async () => {
  const { eventRows, liveEvents, addEvents } = await import("../social/week.mjs");
  const ev = { id: "a", sport: "swimming", source: "admin", title: "Πανελλήνιο Χειμερινό Κύπελλο Κολύμβησης 2026-27",
    start: "2026-12-18", end: "2026-12-20", venue: "Ποσειδώνιο",
    results: "📅 Παρασκευή 18.12\n🥇 Δημήτρης Μάρκος – 1500μ. ελεύθερο ανδρών\n6η Μαριλίτα Παπαδάκη – 50μ. πεταλούδα γυναικών\n" +
      "1ος Χρήστος Δημανόπουλος – 50μ. πεταλούδα ανδρών (Β' τελικός)\n🏅 3 μετάλλια συνολικά" };
  const { rows, extra } = eventRows(ev);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { day: "2026-12-18", place: "🥇", name: "Δημήτρης Μάρκος", what: "1500μ. ελεύθερο ανδρών", sub: "" });
  assert.equal(rows[2].sub, "Β' τελικός");
  assert.deepEqual(extra, ["🏅 3 μετάλλια συνολικά"]);
  // Η αυτόματη από το άρθρο, ίδιες μέρες: φεύγει (μένει του διαχειριστή).
  const auto = { id: "b", sport: "swimming", source: "acpaok", title: "Με πολυπληθή αποστολή…", start: "2026-12-18", end: "2026-12-20", results: "" };
  assert.deepEqual(liveEvents([auto, ev], "2026-12-15", "2026-12-25").map((e) => e.id), ["a"]);
  const items = [
    { type: "post", what: "schedule", block: "2026-12-18", day: "2026-12-18", time: "09:00", cards: [], caption: "x\n\nΌλο το πρόγραμμα στο carousel 👉\nΏρες: paokalendar.gr (link στο bio)\n\n#ΠΑΟΚ" },
    { type: "post", what: "results", block: "2026-12-18", day: "2026-12-21", time: "19:30", cards: [], caption: "" },
  ];
  addEvents(items, [auto, ev], { from: "2026-12-17", to: "2026-12-22" });
  assert.equal(items[0].cards.length, 1);
  assert.match(items[0].caption, /🏊 Κολύμβηση: Πανελλήνιο Χειμερινό Κύπελλο Κολύμβησης, Παρ 18 – Κυρ 20\.12, Ποσειδώνιο\n\nΌλο το πρόγραμμα στο carousel 👉\nΏρες: paokalendar\.gr \(link στο bio\)\n\n#ΠΑΟΚ$/);
  // Λίγες γραμμές: τελικοί και Β' τελικοί στην ίδια κάρτα, ο καθένας με τον τίτλο του.
  assert.equal(items[1].cards.length, 1);
  assert.deepEqual(items[1].cards[0].spec.sections.map((x) => x.head), ["Τελικοί", "Β' τελικοί"]);
  assert.match(items[1].caption, /🥇 1, 2 θέσεις σε τελικούς/);
  // Stories: «Σήμερα» κάθε μέρα της διοργάνωσης, «Αποτελέσματα ημέρας» μόνο όπου υπάρχουν γραμμές.
  assert.equal(items.filter((i) => i.what === "today").length, 3);
  assert.deepEqual(items.filter((i) => i.what === "dayResults").map((i) => i.day), ["2026-12-18"]);
});
