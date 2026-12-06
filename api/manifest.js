// Το manifest της εφαρμογής με κωδικούς στη διεύθυνση έναρξης (start_url): στο iPhone η εφαρμογή στην αρχική
// οθόνη έχει άλλη μνήμη από το Safari, οπότε ό,τι πρέπει να «περάσει» στην εφαρμογή ανοίγει μαζί της.
//   ?import=XXXXXX    κωδικός μεταφοράς ειδοποιήσεων (βλ. docs/index.html, «μεταφορά»)
//   ?tx=XXXX…(16)     κλειδί μίας χρήσης των μεταβιβάσεων: η εφαρμογή μπαίνει μόνη της με το ψευδώνυμο
//   ?app=tx           το manifest των μεταβιβάσεων (/metavivaseis/) αντί για του PAOKalendar
//   ?app=admin        δεύτερο εικονίδιο «PAOK Admin» για τον διαχειριστή (άλλο όνομα, εικονίδιο και διεύθυνση
//                     έναρξης· στο iPhone κάθε εικονίδιο έχει δική του μνήμη, βλ. «Εικονίδιο διαχειριστή»).
// Οι σχετικές διευθύνσεις του αρχικού manifest γίνονται απόλυτες, γιατί αλλιώς θα λύνονταν ως προς το /api/.
export default async function handler(req, res) {
  const code = String(req.query?.import || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  const tx = String(req.query?.tx || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  const app = String(req.query?.app || "");
  const path = app === "tx" ? "/metavivaseis/manifest.webmanifest" : "/manifest.webmanifest";
  const base = `https://${req.headers.host || "paokalendar.gr"}${path}`;
  let manifest;
  try {
    const r = await fetch(base);
    manifest = await r.json();
  } catch {
    return res.status(502).json({ error: "manifest" });
  }
  if (app === "admin") Object.assign(manifest, adminManifest());
  absolutize(manifest, base);
  const start = new URL(manifest.start_url, base);
  if (code.length === 6 && app !== "tx") start.searchParams.set("import", code);
  if (tx.length === 16) start.searchParams.set("tx", tx);
  manifest.start_url = start.pathname + start.search + start.hash;
  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(JSON.stringify(manifest));
}

export function absolutize(m, base) {
  const abs = (u) => { const x = new URL(u, base); return x.pathname + x.search + x.hash; };
  for (const k of ["id", "start_url", "scope"]) if (m[k]) m[k] = abs(m[k]);
  for (const i of m.icons || []) i.src = abs(i.src);
  for (const s of m.shortcuts || []) {
    if (s.url) s.url = abs(s.url);
    for (const i of s.icons || []) i.src = abs(i.src);
  }
  return m;
}

export function adminManifest() {
  return {
    name: "PAOKalendar – Διαχειριστής", short_name: "PAOK Admin", id: "./?app=admin", start_url: "./?app=admin#/admin",
    icons: [
      { src: "icons/icon-admin-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "icons/icon-admin-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
    shortcuts: [],
  };
}
