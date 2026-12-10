// Σελίδα αθλητή για το Google και για όποιον μοιραστεί σύνδεσμο: /athlites/<id> (rewrite στο vercel.json).
// Η εφαρμογή είναι μία σελίδα με #/…, που οι μηχανές αναζήτησης δεν τη βλέπουν ως ξεχωριστές σελίδες· εδώ
// φτιάχνουμε κανονική HTML από το players.json (κλάδος data, βλ. players.py), με κουμπί για την εφαρμογή.
const RAW = "https://raw.githubusercontent.com/GabrielChatzi/PAOK-calendar/data/players/p/";
const SITE = "https://paokalendar.gr";
const ID = /^[a-z0-9-]{3,64}$/;

const cache = new Map();

async function player(id) {
  const c = cache.get(id);
  if (c && Date.now() - c.at < 5 * 60 * 1000) return c.p;
  const r = await fetch(`${RAW}${id}.json?t=${Math.floor(Date.now() / 60000)}`, { headers: { "User-Agent": "PAOKalendar (+https://paokalendar.gr)" } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const p = await r.json();
  if (cache.size > 300) cache.clear();
  cache.set(id, { at: Date.now(), p });
  return p;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Σύνοψη σε μία γραμμή (και για την περιγραφή στο Google): «24 αγώνες · 7 γκολ · 3 ασίστ».
export function summary(p) {
  const t = p.tot || {}, out = [];
  if (t.apps) out.push(plural(t.apps, "αγώνας", "αγώνες"));
  if (t.g) out.push(plural(t.g, "γκολ", "γκολ"));
  if (t.a) out.push(plural(t.a, "ασίστ", "ασίστ"));
  if (t.pts) out.push(plural(t.pts, "πόντος", "πόντοι"));
  if (t.reb) out.push(plural(t.reb, "ριμπάουντ", "ριμπάουντ"));
  if (t.ast) out.push(plural(t.ast, "ασίστ", "ασίστ"));
  const medals = [["gold", "🥇"], ["silver", "🥈"], ["bronze", "🥉"]].filter(([k]) => t[k]).map(([k, e]) => `${e}×${t[k]}`);
  if (medals.length) out.push(medals.join(" "));
  return out.join(" · ");
}

export function page(p) {
  const url = `${SITE}/athlites/${p.id}`;
  const sport = p.sport + (p.para ? " (ΑμεΑ)" : "");
  const years = p.from ? (p.from === p.to ? p.from : `${p.from.slice(0, 4)}–${+p.to.slice(0, 4) + 1}`) : "";
  const title = `${p.name} – ΠΑΟΚ ${sport} – PAOKalendar`;
  const sum = summary(p);
  const desc = `${p.name}, ${sport} ΠΑΟΚ${sum ? ": " + sum : ""}. Αγώνες, στατιστικά και μετάλλια στο PAOKalendar.`;
  const rows = (p.m || []).slice(0, 60).map((x) => {
    const teams = x.home ? `ΠΑΟΚ – ${x.opp}` : `${x.opp} – ΠΑΟΚ`;
    const s = Object.entries(x.s || {}).map(([k, v]) => `${v} ${{ g: "γκολ", a: "ασίστ", pts: "π.", reb: "ριμ.", ast: "ασ.", ace: "άσοι", blk: "μπλ.", y: "🟨", r: "🟥" }[k] || k}`).join(", ");
    return `<tr><td>${esc(x.day.split("-").reverse().join("/"))}</td><td><a href="/#/m/${esc(x.nt)}">${esc(teams)} ${esc(x.score)}</a><small>${esc(x.comp)}</small></td><td>${esc(s)}</td></tr>`;
  }).join("");
  const medals = (p.medals || []).map((x) => `<li>${esc(x.medals)} ${esc(x.what || "")}<small>${esc(x.title)} · ${esc((x.day || "").split("-").reverse().join("/"))}</small></li>`).join("");
  const ld = { "@context": "https://schema.org", "@type": "Person", name: p.name, url, memberOf: { "@type": "SportsTeam", name: `ΠΑΟΚ ${p.sport}` } };
  return `<!DOCTYPE html>
<html lang="el"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/icons/apple-touch-icon.png"><link rel="icon" href="/icons/favicon-32.png">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<style>body{font:16px/1.45 system-ui,sans-serif;margin:0;background:#111;color:#f4f4f4}main{max-width:720px;margin:0 auto;padding:20px}
a{color:#fff}h1{font-size:30px;margin:8px 0 2px}p.k{color:#bbb;margin:0 0 14px}.btn{display:inline-block;background:#fff;color:#111;padding:12px 18px;font-weight:700;text-decoration:none;margin:6px 0 18px}
table{width:100%;border-collapse:collapse}td{padding:8px 6px;border-bottom:1px solid #333;vertical-align:top}td small,li small{display:block;color:#999;font-size:13px}ul{padding-left:18px}</style>
</head><body><main><a href="/">PAOKalendar</a>
<h1>${esc(p.no ? "#" + p.no + " " : "")}${esc(p.name)}</h1><p class="k">${esc(sport)} · ΠΑΟΚ${years ? " · " + esc(years) : ""}${sum ? " · " + esc(sum) : ""}</p>
<a class="btn" href="/#/a/${esc(p.id)}">Άνοιξε στο PAOKalendar ›</a>
${medals ? `<h2>Μετάλλια</h2><ul>${medals}</ul>` : ""}${rows ? `<h2>Αγώνες</h2><table><tbody>${rows}</tbody></table>` : ""}
<p class="k"><small>Από τα επίσημα στατιστικά των αγώνων και τις ανακοινώσεις της ΑΣ ΠΑΟΚ. Ανεπίσημη εφαρμογή «από φίλαθλο για φιλάθλους».</small></p>
</main></body></html>`;
}

export default async function handler(req, res) {
  const id = String(req.query?.id || "").toLowerCase();
  if (!ID.test(id)) return res.status(404).send("Δεν βρέθηκε.");
  try {
    const p = await player(id);
    if (!p) {
      res.setHeader("Cache-Control", "public, s-maxage=300");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.status(404).send(`<!DOCTYPE html><meta charset="utf-8"><title>PAOKalendar</title><p>Ο αθλητής δεν βρέθηκε. <a href="/">PAOKalendar</a></p>`);
    }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=600, stale-while-revalidate=3600");
    return res.status(200).send(page(p));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).send("Προσωρινό πρόβλημα. Δοκίμασε ξανά σε λίγο.");
  }
}
