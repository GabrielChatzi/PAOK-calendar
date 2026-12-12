// Σήμα αντιπάλου για τις εικόνες των social, ως data: URL.
//
// Μια πηγή μπορεί να απαντήσει με σελίδα σφάλματος (403/404, Cloudflare) αντί για εικόνα· τότε η εικόνα
// έβγαινε με σπασμένο τετράγωνο (π.χ. Πύργος Futsal, epssalas.gr, 28.11.2026). Γι' αυτό:
// - ελέγχουμε ότι ήρθε πράγματι εικόνα (από τα πρώτα bytes),
// - αν όχι, ξαναδοκιμάζουμε μέσω της υπηρεσίας εικόνων wsrv.nl (όπως το crests.py),
// - κι αν πάλι όχι, πετάμε σφάλμα: η εικόνα βγαίνει χωρίς σήμα και ο week.mjs δεν την κρατά στην cache,
//   ώστε το επόμενο τρέξιμο να ξαναδοκιμάσει.
import fs from "node:fs";
import path from "node:path";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

export function imageType(buf) {
  if (!buf || buf.length < 12) return "";
  if (buf[0] === 0x89 && buf.toString("latin1", 1, 4) === "PNG") return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpeg";
  if (buf.toString("latin1", 0, 4) === "GIF8") return "gif";
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "webp";
  const head = buf.toString("utf8", 0, 400).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return "svg+xml";
  return "";
}

async function get(url) {
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

export async function logo(src, base) {
  if (!src) return "";
  if (/^data:image\//.test(src)) return src;  // φωτογραφία που ανέβασε ο διαχειριστής
  let buf, t = "";
  if (/^https?:/.test(src)) {
    for (const u of [src, `https://wsrv.nl/?url=${encodeURIComponent(src)}`]) {
      try { buf = await get(u); t = imageType(buf); } catch { t = ""; }
      if (t) break;
    }
    if (!t) throw new Error(`σήμα: ${src}`);
  } else {
    buf = fs.readFileSync(path.resolve(base, src));
    t = imageType(buf) || "png";
  }
  return `data:image/${t};base64,${buf.toString("base64")}`;
}
