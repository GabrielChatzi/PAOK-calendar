// Μεταβιβάσεις: τα σημεία που δεν πρέπει να χαλάσουν (χωρίς βάση).
import assert from "node:assert/strict";
import { test } from "node:test";

const tx = await import("../api/tx.js");
const H = 3600e3;
const athens = (s) => new Date(s).getTime(); // με ρητή μετατόπιση ώρας στο κείμενο

test("χρονόμετρο: 3 «ενεργές» ώρες, παγώνει 00:00–08:00 ώρα Ελλάδας", () => {
  const cases = [
    ["2026-11-07T14:00+02:00", 3, "2026-11-07T17:00+02:00"], // μέρα
    ["2026-11-07T23:00+02:00", 3, "2026-11-08T10:00+02:00"], // 1 ώρα πριν τα μεσάνυχτα, 2 μετά τις 08:00
    ["2026-11-07T21:30+02:00", 3, "2026-11-08T08:30+02:00"],
    ["2026-11-08T02:00+02:00", 3, "2026-11-08T11:00+02:00"], // ξεκινά μέσα στη νύχτα
    ["2026-11-07T22:00+02:00", 1, "2026-11-07T23:00+02:00"],
    ["2026-07-10T23:00+03:00", 3, "2026-07-11T10:00+03:00"], // θερινή ώρα
    ["2026-03-28T23:00+02:00", 3, "2026-03-29T10:00+03:00"], // αλλαγή σε θερινή μέσα στη νύχτα
    ["2026-10-24T23:00+03:00", 3, "2026-10-25T10:00+02:00"], // αλλαγή σε χειμερινή μέσα στη νύχτα
  ];
  for (const [from, h, want] of cases) assert.equal(new Date(tx.addActive(athens(from), h * H)).toISOString(), new Date(want).toISOString(), from);
});

test("νύχτα", () => {
  assert.equal(tx.isQuiet(athens("2026-11-08T00:00+02:00")), true);
  assert.equal(tx.isQuiet(athens("2026-11-08T07:59+02:00")), true);
  assert.equal(tx.isQuiet(athens("2026-11-08T08:00+02:00")), false);
  assert.equal(tx.isQuiet(athens("2026-11-07T23:59+02:00")), false);
});

test("θύρα: «Θύρα 4», «θ4», « 4 » είναι η ίδια", () => {
  for (const g of ["Θύρα 4", "θύρα 4", "θ4", "Θ.4", " 4 "]) assert.equal(tx.gateKey(g), "4", g);
  assert.notEqual(tx.gateKey("14"), tx.gateKey("4"));
});

test("ΑΦΜ με ψηφίο ελέγχου", () => {
  assert.equal(tx.validAfm("123456783"), true);
  assert.equal(tx.validAfm("123456789"), false);
  assert.equal(tx.validAfm("000000000"), false);
  assert.equal(tx.validAfm("12345678"), false);
});

test("κωδικός σύνδεσης: 8 χαρακτήρες χωρίς 0/O/1/I/L, δεκτός με παύλα, κενά ή πεζά", async () => {
  let saved;
  const users = { updateOne: async (q, u) => { saved = u.$set; } };
  const code = await tx.newLoginCode({ users }, "u1", 15 * 60e3);
  assert.match(code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.equal(saved.loginTries, 0);
  assert.ok(saved.loginUntil > new Date());
  const plain = code.replace("-", "");
  assert.equal(tx.loginCode(code), plain);
  assert.equal(tx.loginCode(" " + plain.toLowerCase().slice(0, 4) + " " + plain.slice(4).toLowerCase()), plain);
  assert.equal(tx.loginCode("ABC"), "");
  assert.notEqual(saved.loginHash, plain); // στη βάση μόνο το hash
});

test("PIN: 6 ψηφία, όχι ίδια ή διαδοχικά· scrypt με salt", () => {
  assert.equal(tx.pinError("12345"), "Το PIN θέλει ακριβώς 6 ψηφία.");
  assert.ok(tx.pinError("111111"));
  assert.ok(tx.pinError("123456"));
  assert.ok(tx.pinError("987654"));
  assert.equal(tx.pinError("482913"), "");
  const h = tx.pinHash("482913");
  assert.notEqual(h, tx.pinHash("482913")); // άλλο salt κάθε φορά
  assert.ok(tx.pinOk("482913", h));
  assert.ok(!tx.pinOk("482914", h));
  assert.ok(!tx.pinOk("482913", "παλιό"));
});

test("ΑΦΜ: 1 ενεργή ώρα για όποιον δεν έχει ειδοποιήσεις, αντί για το κανονικό βήμα", () => {
  const now = Date.parse("2026-12-09T09:00:00Z"); // 11:00 ώρα Ελλάδας
  const start = "2026-12-13T17:30:00Z";
  const quick = tx.afmDue(now, start, true).getTime(), normal = tx.afmDue(now, start).getTime();
  assert.equal(quick - now, 3600e3);
  assert.ok(normal > quick);
});

test("pickClaim: πρώτα όσοι έχουν ΑΦΜ, με τον διακόπτη και ειδοποιήσεις", async () => {
  const { pickClaim } = await import("../api/tx.js");
  const list = [{ userId: "a" }, { userId: "b", afm: "1" }, { userId: "c", afm: "1" }, { userId: "d" }];
  assert.equal(pickClaim(list).userId, "b");
  assert.equal(pickClaim(list, new Set(["c"])).userId, "c");
  assert.equal(pickClaim(list, new Set(["d"])).userId, "b");
  assert.equal(pickClaim([{ userId: "a" }, { userId: "d" }], new Set(["d"])).userId, "d");
  assert.equal(pickClaim([]), null);
});
