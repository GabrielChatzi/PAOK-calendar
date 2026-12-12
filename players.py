#!/usr/bin/env python3
"""Σελίδες αθλητών: όσοι αγωνίστηκαν με τον ΠΑΟΚ (από τα στατιστικά των αγώνων) και οι μεταλλιούχοι των ατομικών.

Δεν κρατάμε ρόστερ με το χέρι: ένας αθλητής υπάρχει όταν εμφανιστεί σε αγώνα ή σε αποτέλεσμα. Για κάθε
τελειωμένο αγώνα των ομαδικών (όχι των ακαδημιών) διαβάζουμε μία φορά τα στατιστικά παικτών της πηγής:
    espn        ποδόσφαιρο (συνθέσεις και στατιστικά του ESPN)
    euroleague  μπάσκετ, EuroCup (Boxscore)
    gs, dp, koe, ea, ehf   μέσω του /api/live της σελίδας (box=1), με τα ίδια ονόματα που δείχνει η σελίδα αγώνα
και αν δεν υπάρχουν, τους σκόρερ του αγώνα (goals.json / φόρμα διαχειριστή). Τα στοιχεία κάθε αγώνα μένουν στο
docs/player_boxes.json (δεν ξαναζητιούνται και μένουν και όταν αλλάξει η σεζόν). Από αυτά βγαίνει το
docs/players.json που διαβάζει η σελίδα (#/a/<id>) και το /athlites/<id> (api/athlete.js, για το Google).

Οι ακαδημίες (και η Β' ομάδα) μένουν έξω: είναι κυρίως ανήλικοι. Για τον ίδιο λόγο, στα ατομικά μένουν έξω
τα μετάλλια σε κατηγορίες παίδων/εφήβων (U12, Παίδων, Κορασίδων…).

Ειδοποιήσεις (θέματα p:<id>:result): μετά από κάθε αγώνα με στατιστικά, σε όσους ακολουθούν έναν αθλητή,
η γραμμή του (π.χ. «2 γκολ, 1 ασίστ»)· και για κάθε νέο μετάλλιο. Τα γκολ την ώρα του αγώνα (p:<id>:live)
τα στέλνει το live.py.

Διορθώσεις με το χέρι στο players_manual.json: «merge» (ίδιος άνθρωπος με δύο ονόματα), «names»
(όνομα που θα φαίνεται), «hide» (να μη φαίνεται).
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

import notify

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "docs"
MATCHES = DOCS / "matches.json"
EVENTS = DOCS / "events.json"
OLD_BOXES = DOCS / "player_boxes.json"   # παλιά μορφή (ένα αρχείο)· μεταφέρεται στο docs/players/
STORE = DOCS / "players"                  # boxes/<σεζόν>.json (στοιχεία αγώνων), p/<id>.json (σελίδα αθλητή), state.json
ARCHIVE = DOCS / "archive"                # οι παλιές σεζόν (archive.py)
OUT = DOCS / "players.json"               # ο κατάλογος (χωρίς τους αγώνες κάθε αθλητή)
SITEMAP = DOCS / "athletes-sitemap.xml"
MANUAL = ROOT / "players_manual.json"
SITE = notify.SITE
# Κοινό User-Agent browser, όπως στο live.py: το ESPN απορρίπτει (403) όσα αναφέρουν το όνομα της σελίδας.
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
STORE_VERSION = 3  # αλλάζει όταν μια διόρθωση πρέπει να ξαναδοκιμάσει αμέσως τους αγώνες χωρίς στατιστικά
MAX_FETCH = 400    # κλήσεις σε πηγές ανά εκτέλεση: οι παλιές σεζόν συμπληρώνονται σε λίγες εκτελέσεις
OLD_TRIES = 2      # αγώνας παλιάς σεζόν χωρίς στατιστικά: δύο προσπάθειες και μετά μόνο οι σκόρερ
PAOK = re.compile(r"P\.?\s?A\.?\s?O\.?\s?K|Π\.?Α\.?Ο\.?Κ", re.I)

# Άθλημα (πεδίο «sport» του τμήματος) → πρόθεμα στο id του αθλητή. Σταθερό: τα id είναι διευθύνσεις και θέματα ειδοποιήσεων.
SPORT_CODE = {"Ποδόσφαιρο": "f", "Μπάσκετ": "b", "Βόλεϊ": "v", "Πόλο": "w", "Χάντμπολ": "h", "Ποδόσφαιρο Σάλας": "fs"}
API_SOURCES = ("gs", "dp", "koe", "ea", "ehf")
SETTLE = dt.timedelta(hours=3)       # από την έναρξη, ώστε τα στατιστικά να είναι τελικά
MAX_TRIES = 4                         # αγώνας χωρίς στατιστικά: ξαναδοκιμάζουμε λίγες φορές, μετά μένουν οι σκόρερ
RETRY_AFTER = dt.timedelta(hours=10)
FRESH = dt.timedelta(hours=36)        # ειδοποιήσεις μόνο για αγώνες/μετάλλια αυτού του διαστήματος
MAX_PUSHES = 40
# Κατηγορίες ανηλίκων στα αποτελέσματα των ατομικών (μένουν έξω).
MINOR = re.compile(r"\bU\s?-?(?:[5-9]|1[0-7])\b|\bΚ\s?-?(?:[5-9]|1[0-7])\b|παίδ|παιδ|κορασ|παγκορασ|παμπαίδ|εφήβ|εφηβ|νεανίδ|μίνι|mini|"
                   r"juniors?\s*[βb]|cadet|αναπτυξιακ", re.I)
MEDAL = re.compile(r"[🥇🥈🥉]")

GREEK = {"α": "a", "β": "v", "γ": "g", "δ": "d", "ε": "e", "ζ": "z", "η": "i", "θ": "th", "ι": "i", "κ": "k", "λ": "l",
         "μ": "m", "ν": "n", "ξ": "x", "ο": "o", "π": "p", "ρ": "r", "σ": "s", "ς": "s", "τ": "t", "υ": "y", "φ": "f",
         "χ": "ch", "ψ": "ps", "ω": "o"}


def strip_marks(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))


def norm(name: str) -> str:
    """Για σύγκριση ονομάτων, όπως το norm() της σελίδας (χωρίς τόνους, πεζά, ς→σ), και χωρίς τελείες."""
    s = strip_marks(str(name or "")).lower().replace("ς", "σ").replace(".", " ")
    return re.sub(r"\s+", " ", s).strip()


def slug(name: str) -> str:
    s = strip_marks(str(name or "")).lower()
    for a, b in (("ου", "ou"), ("ευ", "ev"), ("αυ", "av"), ("ντ", "nt"), ("μπ", "b")):
        s = s.replace(a, b)
    s = "".join(GREEK.get(c, c) for c in s)
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s[:50].strip("-")


def athlete_id(code: str, name: str) -> str:
    return f"{code}-{slug(name)}" if slug(name) else ""


def load_manual() -> dict:
    try:
        d = json.loads(MANUAL.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    return {"merge": d.get("merge") or {}, "names": d.get("names") or {}, "hide": set(d.get("hide") or [])}


def canonical(pid: str, manual: dict) -> str:
    seen = set()
    while pid in manual["merge"] and pid not in seen:
        seen.add(pid)
        pid = manual["merge"][pid]
    return pid


def get_json(url: str, headers: dict | None = None) -> dict | None:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json", **(headers or {})})
    with urllib.request.urlopen(req, timeout=40) as r:
        body = r.read().decode("utf-8-sig").strip()
    return json.loads(body) if body else None


# ---------------------------------------------------------------- στατιστικά ανά πηγή
# Κάθε γραμμή παίκτη: {"name", "no", "st" (ξεκίνησε), "s": {κλειδί: αριθμός}}. Κλειδιά:
#   g γκολ, a ασίστ, y/r κάρτες, pts πόντοι, reb ριμπάουντ, ast ασίστ (μπάσκετ), ace άσοι, blk μπλοκ.

def num(x) -> float:
    try:
        v = float(str(x).strip())
        return int(v) if v.is_integer() else v
    except (TypeError, ValueError):
        return 0


def espn_rows(live: dict, paok_home: bool) -> list[dict] | None:
    d = get_json(f"https://site.api.espn.com/apis/site/v2/sports/soccer/{live['league']}/summary?event={live['id']}")
    if not d:
        return None
    for t in d.get("rosters") or []:
        team = (t.get("team") or {}).get("displayName", "")
        if not (PAOK.search(team) or (not any(PAOK.search((x.get("team") or {}).get("displayName", ""))
                                              for x in d.get("rosters") or []) and (t.get("homeAway") == "home") == paok_home)):
            continue
        goals, assists, known = espn_scorers(d, str((t.get("team") or {}).get("id", "")))
        rows = []
        for p in t.get("roster") or []:
            sub = p.get("subbedIn")
            played = p.get("starter") or sub is True or (isinstance(sub, dict) and sub.get("didSub"))
            name = (p.get("athlete") or {}).get("displayName", "")
            if not played or not name:
                continue
            st = {x.get("name"): x.get("value") for x in p.get("stats") or []}
            s = {k: num(st.get(f)) for k, f in (("g", "totalGoals"), ("a", "goalAssists"), ("y", "yellowCards"), ("r", "redCards"))}
            if known:  # τα γκολ/ασίστ του αγώνα (keyEvents) αντί για τα στατιστικά της σύνθεσης, που συχνά λείπουν
                s["g"], s["a"] = goals.get(name, 0), max(assists.get(name, 0), s["a"])
            rows.append({"name": name, "no": str(p.get("jersey") or ""), "st": bool(p.get("starter")),
                         "s": {k: v for k, v in s.items() if v}})
        return rows or None
    return None


def espn_scorers(d: dict, team_id: str) -> tuple[dict, dict, bool]:
    """Σκόρερ και ασίστ της ομάδας από τα keyEvents του ESPN (χωρίς αυτογκόλ). known=False αν το ESPN δεν
    δίνει γεγονότα για τον αγώνα (τότε μένουν τα στατιστικά της σύνθεσης)."""
    goals: dict[str, int] = {}
    assists: dict[str, int] = {}
    events = d.get("keyEvents") or []
    for e in events:
        if not e.get("scoringPlay") or str((e.get("team") or {}).get("id", "")) != team_id:
            continue
        kind = str((e.get("type") or {}).get("type", "")) + " " + str((e.get("type") or {}).get("text", ""))
        if "own" in kind.lower():
            continue
        who = [((p.get("athlete") or {}).get("displayName") or "") for p in e.get("participants") or []]
        if who and who[0]:
            goals[who[0]] = goals.get(who[0], 0) + 1
        if len(who) > 1 and who[1]:
            assists[who[1]] = assists.get(who[1], 0) + 1
    return goals, assists, bool(events)


def el_name(s: str) -> str:
    """«ΕΠΩΝΥΜΟ, ΟΝΟΜΑ» → «Ο. Επώνυμο», όπως το elName() της σελίδας."""
    cap = lambda w: re.sub(r"(^|[\s'-])(\S)", lambda m: m.group(1) + m.group(2).upper(), w.lower())
    p = str(s or "").split(",")
    if len(p) > 1:
        first = p[1].strip()
        return ((first[0].upper() + ". ") if first else "") + cap(p[0].strip())
    return cap(p[0].strip())


def euroleague_rows(live: dict, paok_home: bool) -> list[dict] | None:
    q = urllib.parse.urlencode({"gamecode": live["code"], "seasoncode": live["season"]})
    d = get_json(f"https://live.euroleague.net/api/Boxscore?{q}") or {}
    stats = d.get("Stats") or []
    if len(stats) < 2:
        return None
    t = next((x for x in stats if PAOK.search(str(x.get("Team") or ""))), stats[0 if paok_home else 1])
    rows = []
    for p in t.get("PlayersStats") or []:
        mins = str(p.get("Minutes") or "").strip()
        if not mins or re.search(r"DNP", mins, re.I) or re.fullmatch(r"0?0:00", mins):
            continue
        rows.append({"name": el_name(p.get("Player")), "no": str(p.get("Dorsal") or "").strip(), "st": bool(num(p.get("IsStarter"))),
                     "s": {"pts": num(p.get("Points")), "reb": num(p.get("TotalRebounds")), "ast": num(p.get("Assistances"))}})
    return rows or None


def api_rows(live: dict, paok_home: bool) -> list[dict] | None:
    q = {"box": "1", **{k: live[k] for k in ("src", "code", "cat", "gara", "tur", "gru", "a", "b", "fed", "id", "day", "side", "key", "comp")
                       if live.get(k) is not None}}
    d = get_json(SITE + "api/live?" + urllib.parse.urlencode(q)) or {}
    if d.get("state") != "post" and live["src"] != "eok":
        return None
    box = d.get("box") if live["src"] == "gs" else (d.get("detail") or {}).get("box")
    team = (box or {}).get("home" if paok_home else "away") or {}
    rows = []
    for p in team.get("players") or []:
        if not p.get("name"):
            continue
        src = live["src"]
        if src == "gs":
            s = {"pts": num(p.get("pts")), "reb": num(p.get("reb")), "ast": num(p.get("ast"))}
        elif src == "dp":
            s = {"pts": num(p.get("pts")), "ace": num(p.get("ace")), "blk": num(p.get("blk"))}
        else:  # πόλο, χάντμπολ
            s = {"g": num(p.get("goals"))}
        rows.append({"name": p["name"], "no": str(p.get("no") or ""), "st": bool(p.get("starter")),
                     "s": {k: v for k, v in s.items() if v}})
    return rows or None


def clean_name(name) -> str:
    """Χωρίς λεπτά, (πέν.) κ.λπ. που μένουν καμιά φορά στο όνομα από τη Wikipedia («Pelkas 40'»)."""
    s = re.sub(r"\s*\((?:pen|πεν|p|o\.?g|αυτ)[^)]*\)", "", str(name or ""), flags=re.I)
    s = re.sub(r"(?:\s+\d{1,3}(?:\+\d{1,2})?['΄’]?)+\s*$", "", s)
    return re.sub(r"\s+", " ", s).strip(" ,.;")


def goals_rows(m: dict) -> list[dict] | None:
    """Μόνο οι σκόρερ (χωρίς αυτογκόλ), όταν η πηγή δεν δίνει στατιστικά παικτών."""
    g = m.get("goals") or {}
    by: dict[str, dict] = {}
    for x in g.get("home" if m.get("paokHome") else "away") or []:
        name = clean_name(x.get("name"))
        if x.get("og") or not name:
            continue
        r = by.setdefault(name, {"name": name, "no": "", "st": False, "s": {}})
        key = "pts" if g.get("points") else "g"
        r["s"][key] = r["s"].get(key, 0) + (x.get("n") or 1)
    return list(by.values()) or None


def fetch_rows(m: dict) -> tuple[list[dict] | None, str]:
    src = m.get("stats") or m.get("live") or {}
    kind = src.get("src")
    paok_home = bool(m.get("paokHome"))
    try:
        if kind == "espn":
            return espn_rows(src, paok_home), kind
        if kind == "euroleague":
            return euroleague_rows(src, paok_home), kind
        if kind in API_SOURCES:
            return api_rows(src, paok_home), kind
    except Exception as e:  # μια πηγή που δεν απαντά δεν σταματά τις άλλες
        print(f"  ! {m['home']} – {m['away']} ({kind}): {e}", file=sys.stderr)
        return None, kind or ""
    return None, kind or ""


# ---------------------------------------------------------------- αγώνες

def season_of(day: str) -> str:
    d = dt.date.fromisoformat(day[:10])
    y = d.year if d.month >= 7 else d.year - 1
    return f"{y}-{(y + 1) % 100:02d}"


def match_meta(m: dict, sec: dict) -> dict:
    opp = m["away"] if m.get("paokHome") else m["home"]
    return {"sec": m["section"], "nt": m.get("nt", ""), "day": m["start"][:10], "start": m["start"], "home": bool(m.get("paokHome")),
            "opp": opp, "score": m.get("score", ""), "comp": m.get("competition", ""), "sport": sec.get("sport", ""),
            "season": season_of(m["start"])}


def pointer_from_uid(uid: str) -> dict | None:
    """Οι αγώνες του αρχείου σεζόν δεν κρατούν τα στοιχεία της πηγής· όπου το uid τα έχει, τα ξαναφτιάχνουμε."""
    if r := re.fullmatch(r"football(?:-women)?-espn-(\d+)", uid):
        return {"src": "espn", "league": "all", "id": r.group(1)}
    if r := re.fullmatch(r"basketball-eurocup-([A-Z]\d{4})_(\d+)", uid):
        return {"src": "euroleague", "season": r.group(1), "code": int(r.group(2))}
    if r := re.fullmatch(r"handball(?:-women)?-ehf-(\d+)", uid):
        return {"src": "ehf", "id": r.group(1)}
    return None


def archive_matches(current: set[str]) -> list[dict]:
    """Οι αγώνες όλων των παλιών σεζόν (docs/archive), όσοι δεν είναι και στο matches.json, από τους νεότερους."""
    out = []
    for f in sorted(ARCHIVE.glob("[12][0-9][0-9][0-9]-[0-9][0-9].json"), reverse=True):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for key, sec in (d.get("sections") or {}).items():
            for m in sec.get("matches") or []:
                if m.get("uid") in current or not m.get("score") or not m.get("start"):
                    continue
                m = {**m, "section": m.get("section") or key, "_old": True}
                if not (m.get("stats") or m.get("live")) and (ptr := pointer_from_uid(m["uid"])):
                    m["stats"] = ptr
                out.append(m)
    out.sort(key=lambda m: m["start"], reverse=True)
    return out


def update_boxes(matches: list[dict], sections: dict, boxes: dict, now: dt.datetime, budget: list[int] | None = None) -> list[str]:
    """Νέα στατιστικά για τους τελειωμένους αγώνες. Επιστρέφει τα uid που ήρθαν τώρα (για ειδοποιήσεις).
    budget: [πόσες κλήσεις σε πηγές μένουν σε αυτή την εκτέλεση]."""
    budget = budget if budget is not None else [MAX_FETCH]
    fresh = []
    for m in matches:
        sec = sections.get(m.get("section"))
        if not sec or sec.get("academy") or sec.get("second") or sec.get("sport") not in SPORT_CODE or not m.get("score"):
            continue
        try:
            start = dt.datetime.fromisoformat(m["start"])
        except (KeyError, ValueError):
            continue
        if now - start < SETTLE:
            continue
        old = boxes.get(m["uid"]) or {}
        meta = match_meta(m, sec)
        if old.get("rows") and old.get("via") != "goals" and not old.get("redo"):
            old.update(meta)  # π.χ. διορθώθηκε το σκορ ή η διοργάνωση
            continue
        has_source = (m.get("stats") or m.get("live") or {}).get("src") in ("espn", "euroleague", *API_SOURCES)
        tries, at = old.get("tries", 0), old.get("at")
        rows, via = None, ""
        limit = OLD_TRIES if m.get("_old") else MAX_TRIES
        if has_source and tries < limit and budget[0] > 0 and (not at or now - dt.datetime.fromisoformat(at) >= RETRY_AFTER):
            budget[0] -= 1
            rows, via = fetch_rows(m)
            tries += 0 if rows else 1
            at = now.isoformat(timespec="seconds")
            time.sleep(0.3)
        if not rows and old.get("redo"):  # νέα προσπάθεια που δεν πέτυχε: μένουν τα προηγούμενα στοιχεία
            old.update(meta, tries=tries, at=at)
            if tries >= limit:
                old.pop("redo", None)
            continue
        if not rows:
            rows, via = goals_rows(m), "goals"
        if not rows:
            if has_source:
                boxes[m["uid"]] = {**meta, "tries": tries, "at": at}
            else:
                boxes.pop(m["uid"], None)
            continue
        if old.get("rows") == rows and old.get("via") == via:
            old.pop("redo", None)
            continue
        first = not old.get("rows") or (old.get("via") == "goals" and via != "goals")
        old.pop("redo", None)
        boxes[m["uid"]] = {**meta, "via": via, "rows": rows, "tries": tries, "at": at}
        if first and now - start < FRESH:
            fresh.append(m["uid"])
    return fresh


# ---------------------------------------------------------------- ατομικά

def medal_lines(ev: dict) -> list[dict]:
    """«🥇🥉 Όνομα – αγώνισμα» → [{name, medals, what}]. Γραμμές χωρίς μετάλλιο ή για ομάδα (🏆) μένουν έξω."""
    out = []
    if MINOR.search(ev.get("title") or ""):
        return out
    for line in str(ev.get("results") or "").splitlines():
        line = line.strip()
        if not MEDAL.search(line[:12]) or line.startswith("🏆"):
            continue
        medals = "".join(MEDAL.findall(line.split(" ")[0])) or "".join(MEDAL.findall(line[:12]))
        rest = MEDAL.sub("", line).strip(" -–:")
        if MINOR.search(rest):
            continue
        m = re.match(r"^([^–(\-:]+?)\s*([–:(])\s*(.*?)\s*$", rest)
        name, what = (m.group(1), m.group(3)) if m else (rest, "")
        if m and m.group(2) == "(" and what.endswith(")"):
            what = what[:-1].strip()
        name = re.sub(r"\s+", " ", name).strip(" ,.")
        # Όνομα: δύο ως τέσσερις λέξεις χωρίς αριθμούς (αλλιώς είναι περιγραφή, όχι αθλητής).
        if not name or re.search(r"\d", name) or not 2 <= len(name.split()) <= 4 or len(name) > 40:
            continue
        out.append({"name": name, "medals": medals, "what": what.strip()})
    return out


# ---------------------------------------------------------------- σύνθεση

def build(boxes: dict, events: dict, sections: dict, manual: dict) -> dict:
    people: dict[str, dict] = {}

    def person(code: str, name: str, sport: str) -> dict | None:
        pid = canonical(athlete_id(code, name), manual)
        if not pid or pid in manual["hide"]:
            return None
        p = people.setdefault(pid, {"id": pid, "names": {}, "sport": sport, "secs": [], "m": [], "medals": [], "tot": {"apps": 0}})
        p["names"][name] = p["names"].get(name, 0) + 1
        return p

    # Οι σκόρερ της Wikipedia γράφονται μόνο με το επώνυμο («Pelkas»)· όταν στο ίδιο άθλημα, την ίδια ή διπλανή
    # σεζόν, υπάρχει ένας μόνο παίκτης με ολόκληρο όνομα και αυτό το επώνυμο, είναι ο ίδιος άνθρωπος.
    def year(season: str) -> int:
        return int(season[:4])

    # full[(άθλημα, επώνυμο)][ολόκληρο όνομα][έτος] = γκολ (από στατιστικά, όχι από σκόρερ)
    full: dict[tuple, dict] = {}
    for b in boxes.values():
        for r in b.get("rows") or []:
            if len(r["name"].split()) > 1 and not re.fullmatch(r"\w\.?", r["name"].split()[0]) and b.get("via") != "goals":
                ys = full.setdefault((b.get("sport"), norm(r["name"].split()[-1])), {}).setdefault(r["name"], {})
                y = year(b.get("season") or season_of(b["day"]))
                ys[y] = ys.get(y, 0) + (r.get("s") or {}).get("g", 0)

    def full_name(sport: str, name: str, season: str) -> str:
        """«Živković» ή «A. Živković» → «Andrija Zivkovic», όταν στην ίδια ή διπλανή σεζόν ταιριάζει ένας μόνο
        (ή, αν ταιριάζουν πολλοί, ένας μόνο που σκοράρει)."""
        parts = name.split()
        if len(parts) == 1:
            initial = ""
        elif len(parts) == 2 and re.fullmatch(r"\w\.?", parts[0]):
            initial = norm(parts[0])[:1]
        else:
            return name
        y = year(season)
        near = {n: sum(g for x, g in ys.items() if abs(y - x) <= 1) for n, ys in full.get((sport, norm(parts[-1])), {}).items()
                if any(abs(y - x) <= 1 for x in ys) and (not initial or norm(n).startswith(initial))}
        for pool in (near, {n: g for n, g in near.items() if g}):
            if len({norm(n) for n in pool}) == 1:
                return sorted(pool)[0]
        return name

    for uid, b in sorted(boxes.items(), key=lambda kv: kv[1].get("day", "")):
        code = SPORT_CODE.get(b.get("sport", ""))
        if not code or not b.get("rows"):
            continue
        season = b.get("season") or season_of(b["day"])
        for r in b["rows"]:
            name = full_name(b.get("sport"), r["name"], season)
            p = person(code, name, b["sport"])
            if not p:
                continue
            if b["sec"] not in p["secs"]:
                p["secs"].append(b["sec"])
            p["m"].append({"uid": uid, "nt": b["nt"], "sec": b["sec"], "day": b["day"], "season": season, "home": b["home"], "opp": b["opp"],
                           "score": b["score"], "comp": b["comp"], "st": r.get("st", False), "no": r.get("no", ""),
                           "s": r.get("s", {}), "only": b.get("via") == "goals"})
            if b.get("via") != "goals":
                p["tot"]["apps"] += 1
                if r.get("st"):
                    p["tot"]["starts"] = p["tot"].get("starts", 0) + 1
            for k, v in (r.get("s") or {}).items():
                p["tot"][k] = p["tot"].get(k, 0) + v

    sports = {s["key"]: s for s in events.get("sports") or []}
    seen_medal = set()
    for ev in events.get("events") or []:
        if ev.get("hidden") or not ev.get("results"):
            continue
        sp = sports.get(ev.get("sport"), {})
        for x in medal_lines(ev):
            # Η ίδια διοργάνωση από δύο αναρτήσεις (π.χ. μία από τη φόρμα, μία από την ΑΣ ΠΑΟΚ): ίδιος τίτλος ή ίδια μέρα.
            keys = {(ev.get("sport"), norm(x["name"]), x["medals"], norm(ev.get("title"))),
                    (ev.get("sport"), norm(x["name"]), x["medals"], ev.get("start") or "")}
            if keys & seen_medal:
                continue
            seen_medal |= keys
            p = person(ev["sport"], x["name"], sp.get("name", ev.get("sport", "")))
            if not p:
                continue
            p["medals"].append({"ev": ev.get("id", ""), "title": ev.get("title", ""), "day": ev.get("start", ""),
                                "medals": x["medals"], "what": x["what"], "para": bool(ev.get("para"))})
            for c in x["medals"]:
                k = {"🥇": "gold", "🥈": "silver", "🥉": "bronze"}[c]
                p["tot"][k] = p["tot"].get(k, 0) + 1
            if ev.get("para"):
                p["para"] = True
            p["ind"] = ev.get("sport")

    out = []
    for p in people.values():
        name = manual["names"].get(p["id"]) or max(p["names"].items(), key=lambda kv: (kv[1], len(kv[0])))[0]
        p["m"].sort(key=lambda x: x["day"], reverse=True)
        p["medals"].sort(key=lambda x: x["day"], reverse=True)
        nos = [x["no"] for x in p["m"] if x["no"]]
        seasons = sorted({x["season"] for x in p["m"]} | {season_of(x["day"]) for x in p["medals"] if x.get("day")})
        # Σύνολα ανά σεζόν, για τα φίλτρα της σελίδας «Αθλητές» (φέτος, σεζόν, δεκαετία).
        ss: dict[str, dict] = {}
        for x in p["m"]:
            t = ss.setdefault(x["season"], {})
            if not x.get("only"):
                t["apps"] = t.get("apps", 0) + 1
                if x.get("st"):
                    t["starts"] = t.get("starts", 0) + 1
            for k, v in (x.get("s") or {}).items():
                t[k] = t.get(k, 0) + v
        for x in p["medals"]:
            if x.get("day"):
                t = ss.setdefault(season_of(x["day"]), {})
                for c in x["medals"]:
                    k = {"🥇": "gold", "🥈": "silver", "🥉": "bronze"}[c]
                    t[k] = t.get(k, 0) + 1
        entry = {"id": p["id"], "name": name, "alt": sorted(set(p["names"]) - {name}), "sport": p["sport"], "secs": p["secs"],
                 "no": nos[0] if nos else "", "tot": p["tot"], "last": max([x["day"] for x in p["m"] + p["medals"] if x.get("day")] or [""]),
                 "from": seasons[0] if seasons else "", "to": seasons[-1] if seasons else "", "ss": ss, "m": p["m"], "medals": p["medals"]}
        for k in ("para", "ind"):
            if p.get(k):
                entry[k] = p[k]
        out.append(entry)
    out.sort(key=lambda p: (p["sport"], -(p["tot"].get("apps", 0) + p["tot"].get("g", 0) + p["tot"].get("gold", 0)), p["name"]))
    return {"updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "players": out}


# ---------------------------------------------------------------- ειδοποιήσεις

def line_text(s: dict, sport: str) -> str:
    parts = []
    plural = lambda n, one, many: f"{n} {one if n == 1 else many}"
    if s.get("g"):
        parts.append(plural(s["g"], "γκολ", "γκολ"))
    if s.get("a"):
        parts.append(plural(s["a"], "ασίστ", "ασίστ"))
    if s.get("pts"):
        parts.append(plural(s["pts"], "πόντος", "πόντοι"))
    if s.get("reb"):
        parts.append(plural(s["reb"], "ριμπάουντ", "ριμπάουντ"))
    if s.get("ast"):
        parts.append(plural(s["ast"], "ασίστ", "ασίστ"))
    if s.get("ace"):
        parts.append(plural(s["ace"], "άσος", "άσοι"))
    if s.get("blk") and sport == "Βόλεϊ":
        parts.append(plural(s["blk"], "μπλοκ", "μπλοκ"))
    if s.get("r"):
        parts.append("κόκκινη κάρτα")
    return ", ".join(parts)


def pushes(fresh_uids: list[str], boxes: dict, data: dict, events: dict, state: dict, now: dt.datetime) -> None:
    by_uid: dict[str, list[tuple[dict, dict]]] = {}
    for p in data["players"]:
        for x in p["m"]:
            if x["uid"] in fresh_uids:
                by_uid.setdefault(x["uid"], []).append((p, x))
    sent = 0
    for uid in fresh_uids:
        b = boxes[uid]
        emoji = notify.EMOJI.get(b["sec"], "")
        teams = f"ΠΑΟΚ – {b['opp']}" if b["home"] else f"{b['opp']} – ΠΑΟΚ"
        for p, x in by_uid.get(uid, []):
            if sent >= MAX_PUSHES:
                return
            what = line_text(x["s"], p["sport"]) or ("Βασικός" if x["st"] else "Αγωνίστηκε")
            notify._push([f"p:{p['id']}:result"], f"{emoji} {p['name']}", f"{teams} {b['score']}: {what}",
                         f"/#/a/{p['id']}", tag=f"p-{p['id']}-{b['nt']}", quiet=True, once=f"p-{p['id']}-{b['nt']}")
            sent += 1
    # Μετάλλια: όσα δεν έχουμε ξαναδεί (η πρώτη εκτέλεση μόνο τα σημειώνει).
    known = set(state.get("medals") or [])
    first_run = "medals" not in state
    evs = {e.get("id"): e for e in events.get("events") or []}
    for p in data["players"]:
        for md in p["medals"]:
            key = f"{p['id']}|{md['ev']}|{md['what']}|{md['medals']}"
            if key in known:
                continue
            known.add(key)
            ev = evs.get(md["ev"]) or {}
            recent = ev.get("end") or ev.get("start") or ""
            try:
                fresh = now.date() - dt.date.fromisoformat(recent[:10]) <= dt.timedelta(days=3)
            except ValueError:
                fresh = False
            if first_run or not fresh or sent >= MAX_PUSHES:
                continue
            notify._push([f"p:{p['id']}:result"], f"{md['medals']} {p['name']}",
                         " · ".join(x for x in (md["what"], md["title"]) if x), f"/#/a/{p['id']}",
                         tag=f"p-{p['id']}-{md['ev']}", once=f"p-{key}"[:64])
            sent += 1
    state["medals"] = sorted(known)


def sitemap(data: dict) -> str:
    urls = "".join(f"  <url><loc>{SITE}athlites/{p['id']}</loc><lastmod>{p['last'] or data['updated'][:10]}</lastmod></url>\n"
                   for p in data["players"])
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n'


def write_if_changed(path: Path, text: str) -> None:
    """Χωρίς άσκοπες αλλαγές στον κλάδο data: γράφουμε μόνο ό,τι άλλαξε."""
    try:
        if path.read_text(encoding="utf-8") == text:
            return
    except OSError:
        pass
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def dumps(d) -> str:
    return json.dumps(d, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def load_store() -> tuple[dict, dict]:
    """Τα στοιχεία των αγώνων (όλες οι σεζόν) και η κατάσταση. Μεταφέρει και την παλιά μορφή (player_boxes.json)."""
    boxes: dict = {}
    for f in sorted((STORE / "boxes").glob("*.json")):
        try:
            boxes.update(json.loads(f.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            pass
    try:
        state = json.loads((STORE / "state.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        state = {}
    try:
        old = json.loads(OLD_BOXES.read_text(encoding="utf-8"))
        for uid, b in (old.get("boxes") or {}).items():
            boxes.setdefault(uid, b)
        state = {**(old.get("state") or {}), **state}
        state.setdefault("v", old.get("v"))
    except (OSError, ValueError):
        pass
    return boxes, state


def save(boxes: dict, state: dict, data: dict) -> None:
    by_season: dict[str, dict] = {}
    for uid, b in boxes.items():
        by_season.setdefault(b.get("season") or season_of(b["day"]), {})[uid] = b
    for season, part in by_season.items():
        write_if_changed(STORE / "boxes" / f"{season}.json", dumps(part))
    write_if_changed(STORE / "state.json", dumps(state))
    ids = set()
    for p in data["players"]:
        ids.add(p["id"])
        write_if_changed(STORE / "p" / f"{p['id']}.json", dumps(p))
    for f in (STORE / "p").glob("*.json"):  # όσοι συγχωνεύτηκαν ή κρύφτηκαν
        if f.stem not in ids:
            f.unlink()
    index = [{**{k: v for k, v in p.items() if k not in ("m", "medals")},
              **({"evs": sorted({x["ev"] for x in p["medals"]})} if p["medals"] else {})} for p in data["players"]]
    OUT.write_text(json.dumps({"updated": data["updated"], "players": index}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    write_if_changed(SITEMAP, sitemap(data))
    OLD_BOXES.unlink(missing_ok=True)


def main() -> int:
    now = dt.datetime.now(dt.timezone.utc)
    try:
        md = json.loads(MATCHES.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        print(f"! matches.json: {e}", file=sys.stderr)
        return 1
    try:
        events = json.loads(EVENTS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        events = {}
    boxes, state = load_store()
    if state.get("v") != STORE_VERSION:  # π.χ. μετά τη διόρθωση του 403 του ESPN: ξανά από την αρχή όσοι δεν έχουν στατιστικά
        for b in boxes.values():
            if not b.get("rows") or b.get("via") == "goals":
                b.pop("tries", None)
                b.pop("at", None)
        if state.get("v", 0) < 3:  # γκολ από τα keyEvents του ESPN: ξανά όλοι οι αγώνες του ESPN (κρατώντας τα παλιά ώσπου να έρθουν)
            for b in boxes.values():
                if b.get("via") == "espn":
                    b["redo"] = True
                    b.pop("tries", None)
                    b.pop("at", None)
        state["v"] = STORE_VERSION
    sections = {s["key"]: s for s in md.get("sections") or []}
    matches = md.get("matches") or []
    budget = [MAX_FETCH]
    # Πρώτα η τρέχουσα σεζόν (και οι ειδοποιήσεις της), μετά οι παλιές σεζόν με όσες κλήσεις περισσεύουν.
    fresh = update_boxes(matches, sections, boxes, now, budget)
    update_boxes(archive_matches({m["uid"] for m in matches}), sections, boxes, now, budget)
    data = build(boxes, events, sections, load_manual())
    pushes(fresh, boxes, data, events, state, now)
    save(boxes, state, data)
    with_box = sum(1 for b in boxes.values() if b.get("rows") and b.get("via") != "goals")
    print(f"Αθλητές: {len(data['players'])} · αγώνες με στατιστικά: {with_box} · με σκόρερ μόνο: "
          f"{sum(1 for b in boxes.values() if b.get('via') == 'goals')} · κλήσεις: {MAX_FETCH - budget[0]} · νέοι τώρα: {len(fresh)}"
          + (" · μένουν κι άλλοι αγώνες για τις επόμενες εκτελέσεις" if budget[0] <= 0 else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
