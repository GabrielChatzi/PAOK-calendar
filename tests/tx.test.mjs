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

// Μικρή βάση στη μνήμη: όσα χρειάζεται το adminReceived (ισότητα, $in, $set, $unset).
function memDb(rows) {
  const hit = (d, q) => Object.entries(q).every(([k, v]) => (v && v.$in ? v.$in.includes(d[k]) : v === null ? d[k] == null : d[k] === v));
  const col = (list = []) => {
    const upd = (d, u) => { Object.assign(d, u.$set || {}); for (const k of Object.keys(u.$unset || {})) delete d[k]; };
    const cur = (r) => ({ sort: () => cur(r), limit: () => cur(r), toArray: async () => r.map((d) => ({ ...d })) });
    return {
      list,
      find: (q) => cur(list.filter((d) => hit(d, q))),
      findOne: async (q) => { const d = list.find((x) => hit(x, q)); return d ? { ...d } : null; },
      updateOne: async (q, u) => { const d = list.find((x) => hit(x, q)); if (d) upd(d, u); return { modifiedCount: d ? 1 : 0 }; },
      findOneAndUpdate: async (q, u) => { const d = list.find((x) => hit(x, q)); if (d) upd(d, u); return d ? { ...d } : null; },
    };
  };
  return { users: col(rows.users), offers: col(rows.offers), claims: col(rows.claims), push: col(), flags: col() };
}
const seatDb = (offer, claims) => memDb({
  users: [{ _id: "own", nick: "owner" }, { _id: "g", nick: "giorgos" }, { _id: "n", nick: "next" }],
  offers: [{ _id: "o1", matchId: "m1", ownerId: "own", gate: "4", gateKey: "4", ...offer }], claims,
});
const G = { _id: "g", nick: "giorgos" };

test("«Το έχει στο Wallet»: ελεύθερη ή αποσυρμένη θέση κλείνει ως παραδομένη", async () => {
  for (const status of ["open", "withdrawn"]) {
    const c = seatDb({ status }, [{ _id: "g:m1", userId: "g", matchId: "m1", status: "timedout" }]);
    await tx.adminReceived(c, await c.offers.findOne({ _id: "o1" }), G);
    assert.equal(c.offers.list[0].status, "received");
    assert.equal(c.offers.list[0].recipientId, "g");
    assert.equal(c.claims.list[0].status, "done");
    assert.equal(c.claims.list[0].offerId, "o1");
  }
});

test("«Το έχει στο Wallet»: όποιος την είχε πάρει στο μεταξύ μπαίνει πρώτος, και ο ΑΦΜ του σβήνεται", async () => {
  const c = seatDb({ status: "assigned", step: "transfer", afm: "123456783", recipientId: "n", claimId: "n:m1" }, [
    { _id: "g:m1", userId: "g", matchId: "m1", status: "timedout" },
    { _id: "n:m1", userId: "n", matchId: "m1", status: "assigned", offerId: "o1" },
  ]);
  const text = await tx.adminReceived(c, await c.offers.findOne({ _id: "o1" }), G);
  assert.match(text, /@next μπήκε πρώτος/);
  const [o] = c.offers.list, [g, n] = c.claims.list;
  assert.deepEqual([o.status, o.recipientId, o.claimId, o.afm, o.step], ["received", "g", "g:m1", undefined, undefined]);
  assert.equal(g.status, "done");
  assert.deepEqual([n.status, n.rescued, n.offerId], ["waiting", true, undefined]);
});

test("«Το έχει στο Wallet»: όχι σε όποιον έχει άλλη θέση, στον κάτοχο ή αν η θέση άλλαξε χέρια", async () => {
  const claim = { _id: "g:m1", userId: "g", matchId: "m1", status: "timedout" };
  let c = seatDb({ status: "open" }, [{ ...claim, status: "done", offerId: "o9" }]);
  await assert.rejects(tx.adminReceived(c, c.offers.list[0], G), /άλλη θέση/);
  await assert.rejects(tx.adminReceived(c, c.offers.list[0], { _id: "own", nick: "owner" }), /κάτοχος/);
  c = seatDb({ status: "assigned", recipientId: "n", claimId: "n:m1" }, [claim]);
  await assert.rejects(tx.adminReceived(c, { ...c.offers.list[0], claimId: "x:m1" }, G), /στο μεταξύ/);
  assert.equal(c.claims.list[0].status, "timedout");
  await assert.rejects(tx.adminReceived(c, { ...c.offers.list[0], status: "expired" }, G), /παραδομένη/);
});
