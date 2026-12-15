// Εικονίδια αθλημάτων για τις εικόνες (μονόχρωμα, currentColor, viewBox 48×48): τα emoji δεν βγαίνουν σωστά
// στις εικόνες και δεν ταιριάζουν στο ασπρόμαυρο σχέδιο. `node social/icons.mjs` βγάζει δείγμα.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const S = 'fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"';
const svg = (body) => `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;

export const ICONS = {
  // Μπάλα με το πεντάγωνο στη μέση και τις ραφές προς τα έξω.
  football: svg(`<g ${S}><circle cx="24" cy="24" r="20"/><path d="M24 15l8.5 6.2-3.2 10h-10.6l-3.2-10z" fill="currentColor"/>` +
    `<path d="M24 15V4.5M32.5 21.2l9.7-3.1M29.3 31.2l6 8.2M18.7 31.2l-6 8.2M15.5 21.2l-9.7-3.1"/></g>`),
  // Μπασκέτα: οι δύο ευθείες και οι δύο καμπύλες.
  basketball: svg(`<g ${S}><circle cx="24" cy="24" r="20"/><path d="M4 24h40M24 4v40"/>` +
    `<path d="M10.5 9.5c5.5 6.5 5.5 22.5 0 29M37.5 9.5c-5.5 6.5-5.5 22.5 0 29"/></g>`),
  // Βόλεϊ: τα τρία κυρτά φύλλα που ξεκινούν από το κέντρο.
  volley: svg(`<g ${S}><circle cx="24" cy="24" r="20"/><path d="M24 24c0-9-5-16-13-17M24 24c7.8-4.5 16-3.5 19.6 1.5M24 24c-7.8 4.5-11 12.5-8.6 19"/>` +
    `<path d="M24 4.5c4 4.5 5.5 11 3.6 17M43.6 29.5c-5.5 1.5-12 .5-16.5-3.5M8 36c1.5-5.5 6-10 12-12"/></g>`),
  // Χάντμπολ: χέρι που κρατά την μπάλα.
  handball: svg(`<g ${S}><circle cx="32" cy="10.5" r="7.5"/><path d="M26.5 8.5c3.5 1.5 7.5 1.5 11 0"/>` +
    `<path d="M16 44V35l-3.2-6.4c-.9-1.8 1.3-3.4 2.7-2L18 29V19a2 2 0 0 1 4 0v9-11a2 2 0 0 1 4 0v11-9a2 2 0 0 1 4 0v10-6a2 2 0 0 1 4 0v12c0 6.5-3.8 10-9.5 10z"/></g>`),
  // Πόλο: μπάλα πάνω στο νερό.
  waterpolo: svg(`<g ${S}><circle cx="24" cy="18" r="12"/><path d="M12.5 15c7 3 16 3 23 0M18 7.5c3 6 3 15 0 21M30 7.5c-3 6-3 15 0 21"/>` +
    `<path d="M4 37c3.3-3 6.7-3 10 0s6.7 3 10 0 6.7-3 10 0 6.7 3 10 0M4 44c3.3-3 6.7-3 10 0s6.7 3 10 0 6.7-3 10 0 6.7 3 10 0"/></g>`),
  // Σάλας: μικρό τέρμα και η μπάλα μπροστά.
  futsal: svg(`<g ${S}><path d="M5 40V10h38v30"/><path d="M5 18h38M5 26h38M14 10v30M24 10v30M34 10v30" stroke-width="1.4" opacity=".55"/></g>` +
    `<path fill="currentColor" fill-rule="evenodd" d="M24 26a9 9 0 1 1 0 18a9 9 0 1 1 0-18zM24 30.5l3.8 2.8-1.5 4.5h-4.6l-1.5-4.5z"/>`),
};
export const icon = (sport) => ICONS[sport] || "";

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const out = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "out", "icons.html");
  const names = { football: "ΠΟΔΟΣΦΑΙΡΟ", basketball: "ΜΠΑΣΚΕΤ", volley: "ΒΟΛΕΪ", handball: "ΧΑΝΤΜΠΟΛ", waterpolo: "ΠΟΛΟ", futsal: "ΣΑΛΑΣ" };
  const row = (fg, bg) => `<div style="display:flex;gap:56px;padding:48px 60px;background:${bg};color:${fg}">` +
    Object.entries(ICONS).map(([k, v]) => `<div style="text-align:center;width:120px"><div style="width:110px;height:110px;margin:auto">${v}</div>` +
      `<div style="font:700 18px sans-serif;letter-spacing:3px;margin-top:14px">${names[k]}</div></div>`).join("") + "</div>";
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `<!doctype html><meta charset=utf-8><body style="margin:0">${row("#fff", "#0b0b0b")}${row("#0b0b0b", "#f3f2ee")}</body>`);
  console.log(out);
}
