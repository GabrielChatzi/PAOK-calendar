// Ονόματα με κεφαλαία από τις πηγές («ΑΚ ΚΑΒΑΛΑΣ ΟΙ ΠΑΝΘΗΡΕΣ», «ΡΕΘΥΜΝΟΥ (ΣΟΧΩΡΑΣ)») → πεζά με τόνους για τις
// λεζάντες («ΑΚ Καβάλας οι Πάνθηρες»). Οι τόνοι από το ορθογραφικό λεξικό (dictionary-el, όλες οι μορφές των λέξεων).
// Λέξη που δεν υπάρχει στο λεξικό ή είναι αρκτικόλεξο (ΑΕΚ, ΧΑΝΘ, ΑΜΣ) μένει όπως είναι.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = (w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ς/g, "σ");
let DICT = null;
function dict() {
  if (DICT) return DICT;
  DICT = new Map();
  try {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "dictionary-el", "index.dic");
    for (const line of fs.readFileSync(file, "utf8").split("\n").slice(1)) {
      const w = line.split("/")[0].trim();
      if (!w || !/^\p{Script=Greek}+$/u.test(w)) continue;
      const k = base(w), cur = DICT.get(k);
      // Κύριο όνομα (κεφαλαίο πρώτο) πριν από κοινή λέξη: «Άρης», όχι «άρης».
      if (!cur || (w[0] !== w[0].toLowerCase() && cur[0] === cur[0].toLowerCase())) DICT.set(k, w);
    }
  } catch { /* χωρίς λεξικό: τα ονόματα μένουν όπως είναι */ }
  return DICT;
}
const SMALL = new Set(["ο", "η", "οι", "τα", "του", "της", "των", "και"]);  // άρθρα: πεζά μέσα στο όνομα

// Όπου το λεξικό διαλέγει λάθος μορφή ή δεν έχει τη λέξη (κλειδί: πεζά χωρίς τόνους, σ αντί για ς).
const FIX = { "αλιμου": "Αλίμου", "συκεων": "Συκεών", "παναθλητικοσ": "Παναθλητικός" };

function word(w, first) {
  if (!/^\p{Lu}+$/u.test(w) || !/\p{Script=Greek}/u.test(w)) return w;
  if (!first && SMALL.has(base(w))) return base(w).replace(/σ$/, "ς");
  if (w.length <= 3 || !/[ΑΕΗΙΟΥΩ]/.test(w)) return w;  // ΑΕΚ, ΡΕΑ, ΧΑΝΘ: αρκτικόλεξα
  const hit = FIX[base(w)] || dict().get(base(w));
  if (!hit) return w;
  return hit[0].toUpperCase() + hit.slice(1);
}

// Μόνο κείμενα χωρίς πεζά (όλα κεφαλαία): «Αστέρας Τρίπολης» ή «AIRDOME SKG» δεν αλλάζουν.
export function nice(s) {
  if (!s || /\p{Ll}/u.test(s) || !/\p{Script=Greek}/u.test(s)) return s || "";
  let first = true;
  s = s.replace(/ΘΕΣΣ?\/ΝΙΚΗΣ?/g, (x) => x.endsWith("Σ") ? "ΘΕΣΣΑΛΟΝΙΚΗΣ" : "ΘΕΣΣΑΛΟΝΙΚΗ");
  return s.replace(/\p{L}+/gu, (w, i) => { const out = word(w, first); first = false; return out; });
}
