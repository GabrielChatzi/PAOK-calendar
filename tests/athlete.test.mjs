import test from "node:test";
import assert from "node:assert/strict";
import { page, summary } from "../api/athlete.js";

const p = { id: "f-x", name: "Χ <b>", sport: "Ποδόσφαιρο", no: "9", tot: { apps: 2, g: 3, gold: 1 },
  m: [{ nt: "0123456789", day: "2026-12-01", home: true, opp: "Άρης", score: "2-0", comp: "Super League", s: { g: 2 } }], medals: [] };

test("σύνοψη αθλητή", () => {
  assert.equal(summary(p), "2 αγώνες · 3 γκολ · 🥇×1");
});

test("σελίδα αθλητή: τίτλος, canonical, escaping", () => {
  const html = page(p);
  assert.match(html, /<link rel="canonical" href="https:\/\/paokalendar.gr\/athlites\/f-x">/);
  assert.match(html, /Χ &lt;b&gt; – ΠΑΟΚ Ποδόσφαιρο/);
  assert.ok(!html.includes("<b>"));
  assert.match(html, /href="\/#\/m\/0123456789">ΠΑΟΚ – Άρης 2-0/);
});
