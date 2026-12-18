#!/usr/bin/env python3
"""Ατομικά αθλήματα της ΑΣ ΠΑΟΚ: διοργανώσεις (όχι αγώνες «ΠΑΟΚ – αντίπαλος»).

Στίβος, κολύμβηση, πάλη, πυγμαχία, άρση βαρών, τζούντο κ.ά. δεν έχουν αντίπαλο ούτε σταθερή πηγή
προγράμματος: έχουν διοργανώσεις (πανελλήνιο, μίτινγκ, κύπελλο…) μιας ή περισσότερων ημερών, με
αποτελέσματα σε θέσεις και μετάλλια. Γι' αυτό ζουν χωριστά από τους αγώνες: δικό τους αρχείο
(docs/events.json), δικά τους ημερολόγια (docs/<άθλημα>-events.ics, docs/all-events.ics) και δική τους
σελίδα (#/atomika). Δεν μπαίνουν στο matches.json, άρα ούτε στην αρχική, στα συνδυαστικά ημερολόγια ή στο
live. Στα social μπαίνουν από το social/week.mjs (κάρτες «ΑΤΟΜΙΚΑ», βλ. addEvents), που διαβάζει το events.json.

Από πού έρχονται:
  1. ΑΣ ΠΑΟΚ (acpaok.gr): οι αναρτήσεις κάθε ατομικού αθλήματος (κατηγορίες του WordPress). Όταν μια
     ανάρτηση γράφει ημερομηνίες διοργάνωσης («19 έως 22 Νοεμβρίου», «28-29/11»), γίνεται διοργάνωση με
     τίτλο της ανάρτησης· οι επόμενες αναρτήσεις για τις ίδιες μέρες (π.χ. τα αποτελέσματα) μπαίνουν στην
     ίδια διοργάνωση. Από το κείμενό τους βγαίνουν τα μετάλλια («🥇🥇🥈 Όνομα», medals_from_text):
     αυτά φαίνονται στη σελίδα, όχι τα άρθρα (τα άρθρα μόνο ο διαχειριστής, για έλεγχο). Λέξεις όπως ΑμεΑ ή παραολυμπιακός βάζουν την ένδειξη «ΑμεΑ».
  2. Ο διαχειριστής (φόρμα «Νέα διοργάνωση», api/admin.js, συλλογή «events»): νέες διοργανώσεις, αλλαγές
     στις αυτόματες (ίδιο id) και κρύψιμο όσων δεν είναι διοργανώσεις (hidden). Μετρά πάνω από όλα.
  3. Ομοσπονδίες (ΣΕΓΑΣ, ΕΟΑΒ): οι ανακοινώσεις με προκηρύξεις και ημερομηνίες δεν διαβάζονται (είναι PDF),
     αλλά κάθε νέα στέλνει ειδοποίηση στον διαχειριστή και φαίνεται στη σελίδα με κουμπί «Πρόσθεσε».

Οι αυτόματες διοργανώσεις κρατιούνται και όταν η ανάρτηση φύγει από τις τελευταίες 50 (από το
προηγούμενο events.json), ώστε να μένουν στα αποτελέσματα.

    python3 events.py          κανονικά (PUSH=1 για ειδοποιήσεις στον διαχειριστή)
    DRY=1 python3 events.py    μόνο εμφάνιση, χωρίς αποθήκευση ή ειδοποίηση
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
import sys
from pathlib import Path

from build_calendars import (ADMIN_URL, ATHENS, OUT_DIR, VTIMEZONE, clean, fetch, fold, greek_month, ics_escape, plain,
                             write_if_changed)

API = "https://acpaok.gr/wp-json/wp/v2/"
DATA_PATH = OUT_DIR / "events.json"
DRY = os.environ.get("DRY") == "1"

# Τα κλειδιά είναι και ονόματα αρχείων (<κλειδί>-events.ics): μην τα αλλάξεις.
# cats: οι κατηγορίες του acpaok.gr (ειδήσεις και ακαδημία του αθλήματος).
SPORTS = {
    "athletics": {"emoji": "🏃", "name": "Στίβος", "cats": [86, 103]},
    "swimming": {"emoji": "🏊", "name": "Κολύμβηση", "cats": [58, 99]},
    "finswimming": {"emoji": "🤿", "name": "Τεχνική Κολύμβηση", "cats": [85, 109]},
    "weightlifting": {"emoji": "🏋️", "name": "Άρση Βαρών", "cats": [64]},
    "wrestling": {"emoji": "🤼", "name": "Πάλη", "cats": [63, 102]},
    "boxing": {"emoji": "🥊", "name": "Πυγμαχία", "cats": [88, 108]},
    "judo": {"emoji": "🥋", "name": "Τζούντο", "cats": [67, 105]},
    "taekwondo": {"emoji": "🥋", "name": "Ταεκβοντό", "cats": [70, 107]},
    "kickboxing": {"emoji": "🥊", "name": "Kick Boxing", "cats": [72]},
    "sambo": {"emoji": "🤼", "name": "Σάμπο", "cats": [69]},
    "cycling": {"emoji": "🚴", "name": "Ποδηλασία", "cats": [66, 104]},
    "chess": {"emoji": "♟️", "name": "Σκάκι", "cats": [87, 106]},
}
CAT_SPORT = {c: k for k, v in SPORTS.items() for c in v["cats"]}

# Ομοσπονδίες με WordPress: ανακοινώσεις που μοιάζουν με πρόγραμμα ή προκήρυξη → ειδοποίηση στον διαχειριστή.
FEDERATIONS = [
    {"key": "segas", "name": "ΣΕΓΑΣ", "sport": "athletics",
     "url": "https://www.segas.gr/wp-json/wp/v2/posts?per_page=20&_fields=id,date,title,link"},
    {"key": "eoav", "name": "ΕΟΑΒ", "sport": "weightlifting",
     "url": "https://weightlifting.gr/wp-json/wp/v2/posts?per_page=20&_fields=id,date,title,link"},
]
FED_KINDS = re.compile(r"ΠΡΟΚΗΡΥΞ|ΗΜΕΡΟΜΗΝΙ|ΑΓΩΝΙΣΤΙΚ[ΟΗ] (ΠΡΟΓΡΑΜΜΑ|ΣΧΕΔΙΑΣΜ|ΚΑΛΕΝΤΑΡ)|ΠΡΟΓΡΑΜΜΑ ΑΓΩΝ|ΚΑΛΕΝΤΑΡΙ|ΩΡΟΛΟΓΙΟ")
FED_KEEP = 12  # πόσες ανακοινώσεις κρατάμε ανά ομοσπονδία για τη σελίδα

PARA_RE = re.compile(r"ΑΜΕΑ|ΑΜΕ\.Α|ΠΑΡΑΟΛΥΜΠ|ΠΑΡΑΛΥΜΠ|\bPARA\b|PARALYMP|ΑΝΑΠΗΡ|ΜΠΟΤΣΙΑ|BOCCIA|ΑΜΑΞΙΔΙ")

# ---------------------------------------------------------------- μετάλλια από το κείμενο

# Οι αναρτήσεις γράφουν τα μετάλλια με λέξεις («Δύο χρυσά και ένα ασημένιο μετάλλιο κατέκτησε ο …»).
# Από εκεί βγαίνουν γραμμές «🥇🥇🥈 Όνομα» για τη σελίδα, αντί για τη λίστα με τα άρθρα. Ό,τι γράψει
# ο διαχειριστής στα «Αποτελέσματα» μετρά πάνω από αυτά.
# Αλλάζει όταν αλλάζει ο τρόπος ανάγνωσης: τα μετάλλια της προηγούμενης έκδοσης δεν κρατιούνται.
MEDALS_VERSION = 2
_NUM = {"ΕΝΑ": 1, "ΕΝΑΝ": 1, "ΜΙΑ": 1, "ΔΥΟ": 2, "ΤΡΙΑ": 3, "ΤΡΕΙΣ": 3, "ΤΕΣΣΕΡΑ": 4, "ΤΕΣΣΕΡΙΣ": 4, "ΠΕΝΤΕ": 5,
        "ΕΞΙ": 6, "ΕΠΤΑ": 7, "ΟΚΤΩ": 8}
# Το χρώμα μετρά ως μετάλλιο μόνο σε ουδέτερο («χρυσό», «δύο ασημένια») ή πριν από «μετάλλιο»,
# όχι ως επίθετο («η χρυσή πρωταθλήτρια»).
_MEDAL = re.compile(r"(?:\b(\d{1,2}|" + "|".join(_NUM) + r")\s+)?(?:(?:ΑΚΟΜΗ|ΑΚΟΜΑ)\s+)?\b(ΧΡΥΣ|ΑΣΗΜΕΝΙ|ΧΑΛΚΙΝ)"
                    r"(?:(?:Ο|Α)\b|[Α-Ω]*\s+ΜΕΤΑΛΛ)")
# Γραμμή-επικεφαλίδα λίστας («Χρυσά μετάλλια», «Χάλκινο:», «5η θέση»): οι επόμενες γραμμές είναι ονόματα.
_HEADER = re.compile(r"^\W*(?:(ΧΡΥΣ|ΑΣΗΜΕΝΙ|ΧΑΛΚΙΝ)[Α-Ω]*(?:\s+ΜΕΤΑΛΛ[Α-Ω]*)?|(\d+)Η\s+ΘΕΣΗ)\W*$")
_EMOJI_KIND = {"🥇": "g", "🥈": "s", "🥉": "b"}
_PLACE = re.compile(r"\b(1Η|2Η|3Η|ΠΡΩΤΗ|ΔΕΥΤΕΡΗ|ΤΡΙΤΗ)\s+ΘΕΣΗ")
_PLACE_KIND = {"1Η": "g", "ΠΡΩΤΗ": "g", "2Η": "s", "ΔΕΥΤΕΡΗ": "s", "3Η": "b", "ΤΡΙΤΗ": "b"}
_KIND = {"ΧΡΥΣ": "g", "ΑΣΗΜΕΝΙ": "s", "ΧΑΛΚΙΝ": "b"}
# Μελλοντικά / στόχοι («με στόχο τα μετάλλια», «θα διεκδικήσει»): όχι αποτέλεσμα.
_FUTURE = re.compile(r"\bΣΤΟΧ|ΔΙΕΚΔΙΚ|\bΘΑ\b|ΕΛΠΙΔ")
_WORD = r"[Α-ΩΆΈΉΊΌΎΏΪΫ][α-ωάέήίόύώϊϋΐΰς]+"
_NAME = re.compile(rf"(?<![\w.])((?:{_WORD}|[Α-Ω]\.)(?:[ -](?:{_WORD}|[Α-Ω]\.)){{1,2}})(?![\w])")
# Λέξεις με κεφαλαίο που δεν είναι ονόματα αθλητών (ως plain).
_NOT_NAME = set("""ΠΑΝΕΛΛΗΝΙΟ ΠΑΝΕΛΛΗΝΙΟΥ ΠΑΝΕΥΡΩΠΑΪΚΟ ΠΑΝΕΥΡΩΠΑΙΚΟ ΠΑΓΚΟΣΜΙΟ ΠΡΩΤΑΘΛΗΜΑ ΠΡΩΤΑΘΛΗΜΑΤΟΣ ΚΥΠΕΛΛΟ
ΚΥΠΕΛΛΟΥ ΕΛΛΑΔΟΣ ΕΛΛΑΔΑΣ ΕΛΛΑΔΑ ΝΕΩΝ ΝΕΟΙ ΝΕΕΣ ΑΝΔΡΩΝ ΓΥΝΑΙΚΩΝ ΑΝΔΡΕΣ ΓΥΝΑΙΚΕΣ ΕΦΗΒΩΝ ΝΕΑΝΙΔΩΝ ΠΑΙΔΩΝ ΚΟΡΑΣΙΔΩΝ
ΠΑΜΠΑΙΔΩΝ ΠΑΓΚΟΡΑΣΙΔΩΝ ΚΑΤΗΓΟΡΙΑ ΚΑΤΗΓΟΡΙΑΣ ΘΕΣΣΑΛΟΝΙΚΗ ΘΕΣΣΑΛΟΝΙΚΗΣ ΑΘΗΝΑ ΑΘΗΝΑΣ ΛΑΡΙΣΑ ΛΑΡΙΣΑΣ ΣΤΙΒΟΣ ΣΤΙΒΟΥ
ΚΟΛΥΜΒΗΣΗ ΚΟΛΥΜΒΗΣΗΣ ΑΡΣΗ ΑΡΣΗΣ ΒΑΡΩΝ ΠΑΛΗ ΠΑΛΗΣ ΠΥΓΜΑΧΙΑ ΠΥΓΜΑΧΙΑΣ ΤΖΟΥΝΤΟ ΤΑΕΚΒΟΝΤΟ ΠΟΔΗΛΑΣΙΑ ΣΚΑΚΙ ΣΑΜΠΟ
ΔΥΟ ΤΡΙΑ ΤΕΣΣΕΡΑ ΠΕΝΤΕ ΕΝΑ ΜΙΑ ΧΡΥΣΟ ΧΡΥΣΑ ΑΣΗΜΕΝΙΟ ΑΣΗΜΕΝΙΑ ΧΑΛΚΙΝΟ ΧΑΛΚΙΝΑ ΜΕΤΑΛΛΙΟ ΜΕΤΑΛΛΙΑ ΣΥΓΧΑΡΗΤΗΡΙΑ
ΟΛΥΜΠΙΑΚΟ ΟΛΥΜΠΙΑΚΟΙ ΑΓΩΝΕΣ ΔΙΕΘΝΕΣ ΔΙΕΘΝΟΥΣ ΤΟΥΡΝΟΥΑ ΜΙΤΙΝΓΚ ΣΥΛΛΟΓΟΣ ΣΥΛΛΟΓΟΥ ΑΘΛΗΤΙΚΟΣ ΑΘΛΗΤΗΣ ΑΘΛΗΤΡΙΑ
ΠΡΟΠΟΝΗΤΗΣ ΠΡΟΠΟΝΗΤΡΙΑ ΕΥΡΩΠΗΣ ΚΟΣΜΟΥ ΒΑΛΚΑΝΙΚΟ ΒΑΛΚΑΝΙΚΟΥ ΒΟΡΕΙΑΣ ΜΑΚΕΔΟΝΙΑΣ ΜΑΚΕΔΟΝΙΑ ΚΕΝΤΡΙΚΗΣ""".split())


_NOT_NAME_STEM = ("ΟΜΟΣΠΟΝΔ", "ΕΛΛΗΝΙΚ", "ΣΥΛΛΟΓ", "ΕΝΩΣ", "ΔΙΚΕΦΑΛ", "ΠΡΩΤΑΘΛ", "ΤΟΥΡΝΟΥ", "ΔΙΕΘΝ", "ΠΑΝΕΛΛ",
                  "ΠΑΓΚΟΣΜ", "ΠΑΝΕΥΡ", "ΚΥΠΕΛ", "ΑΓΩΝ", "ΜΙΚΤ", "ΠΟΛΕΜΙΚ", "ΤΕΧΝ", "ΑΘΛΗΤ", "ΠΡΟΠΟΝΗΤ", "ΚΑΤΗΓΟΡ",
                  "ΠΡΩΤΑΘΛΗΤ", "ΠΡΩΤΑΘΛΗΤΡ", "ΣΩΜΑΤΕΙ", "ΜΙΤΙΝΓΚ", "ΓΥΜΝΑΣΤ", "ΣΤΑΔΙ", "ΚΛΕΙΣΤ", "ΑΝΟΙΧΤ")


def _not_name(word: str) -> bool:
    w = plain(word)
    return w in _NOT_NAME or w in _MONTHS or w.startswith(_NOT_NAME_STEM)


def _medals(clause: str) -> dict:
    got = {"g": 0, "s": 0, "b": 0}
    up = plain(clause)
    for m in _MEDAL.finditer(up):
        n = m.group(1)
        got[_KIND[m.group(2)]] += int(n) if n and n.isdigit() else _NUM.get(n or "", 1)
    return got


_MONTHS = set("""ΙΑΝΟΥΑΡΙΟΣ ΙΑΝΟΥΑΡΙΟΥ ΦΕΒΡΟΥΑΡΙΟΣ ΦΕΒΡΟΥΑΡΙΟΥ ΜΑΡΤΙΟΣ ΜΑΡΤΙΟΥ ΑΠΡΙΛΙΟΣ ΑΠΡΙΛΙΟΥ ΜΑΙΟΣ ΜΑΙΟΥ ΙΟΥΝΙΟΣ
ΙΟΥΝΙΟΥ ΙΟΥΛΙΟΣ ΙΟΥΛΙΟΥ ΑΥΓΟΥΣΤΟΣ ΑΥΓΟΥΣΤΟΥ ΣΕΠΤΕΜΒΡΙΟΣ ΣΕΠΤΕΜΒΡΙΟΥ ΟΚΤΩΒΡΙΟΣ ΟΚΤΩΒΡΙΟΥ ΝΟΕΜΒΡΙΟΣ ΝΟΕΜΒΡΙΟΥ
ΔΕΚΕΜΒΡΙΟΣ ΔΕΚΕΜΒΡΙΟΥ ΔΕΥΤΕΡΑ ΤΡΙΤΗ ΤΕΤΑΡΤΗ ΠΕΜΠΤΗ ΠΑΡΑΣΚΕΥΗ ΣΑΒΒΑΤΟ ΚΥΡΙΑΚΗ""".split())


def _nominative(name: str, before: str) -> str:
    """«για τον Λευτέρη Τσάκωνα» → «Λευτέρης Τσάκωνας», «του Βλαδίμηρου Ποπόβ» → «Βλαδίμηρος Ποπόβ»
    (μόνο αρσενικά, μετά από «τον»/«του»). Το -ου γίνεται -ος στο μικρό όνομα και στα -πουλου· τα άλλα
    επώνυμα σε -ου (Ιωάννου) μένουν."""
    if not re.search(r"\b(?:τον|του|στον|Τον|Του)\s*$", before):
        return name
    ends = {"η": "ης", "ή": "ής", "α": "ας", "ά": "άς", "ο": "ος", "ό": "ός"}
    out = []
    for i, w in enumerate(name.split(" ")):
        if len(w) > 3 and w.endswith(("ου", "ού")) and (i == 0 or plain(w).endswith("ΠΟΥΛΟΥ")):
            w = w[:-2] + ("ος" if w.endswith("ου") else "ός")
        elif len(w) > 2 and w[-1] in ends:
            w = w[:-1] + ends[w[-1]]
        out.append(w)
    return " ".join(out)


def _names_at(clause: str) -> list[str]:
    # Ό,τι είναι σε εισαγωγικά ή παρενθέσεις (ονόματα διοργανώσεων, κατηγορίες) δεν είναι όνομα αθλητή.
    clause = re.sub(r"«[^»]*»|\([^)]*\)|\"[^\"]*\"", lambda m: " " * len(m.group(0)), clause)
    out = []
    for m in _NAME.finditer(clause):
        words = re.split(r"[ -]", m.group(1))
        if any(_not_name(w) for w in words):
            continue
        out.append(_nominative(m.group(1), clause[:m.start()]))
    return out


def medals_from_text(text: str) -> tuple[list[dict], list[str]]:
    """(αθλητές με μετάλλια, ομαδικές θέσεις) από το κείμενο μιας ανάρτησης."""
    athletes: dict[str, dict] = {}
    team: list[str] = []
    last: list[str] = []  # τα ονόματα της προηγούμενης πρότασης («Ο ίδιος…», πρόταση χωρίς όνομα)

    def give(name, got, record, up):
        a = athletes.setdefault(name, {"name": name, "g": 0, "s": 0, "b": 0, "note": ""})
        for k in "gsb":
            a[k] += got[k]
        if record and not a["note"]:
            a["note"] = "πανελλήνιο ρεκόρ" if "ΠΑΝΕΛΛΗΝΙΟ ΡΕΚΟΡ" in up else "ρεκόρ"

    # Λίστες: «Χρυσά μετάλλια» και από κάτω ένα όνομα ανά γραμμή («Χαρίτου Πηνελόπη (-57kg, U16)»).
    sentences: list[str] = []
    header = None  # "g"/"s"/"b", "" για θέση χωρίς μετάλλιο (π.χ. 5η), None εκτός λίστας
    for line in text.split("\n"):
        line = line.strip()
        if not line:
            continue
        up = plain(line)
        h = _HEADER.match(up)
        if h or line[:1] in _EMOJI_KIND and len(line) <= 3:
            header = _KIND[h.group(1)] if h and h.group(1) else \
                ({1: "g", 2: "s", 3: "b"}.get(int(h.group(2)), "") if h else _EMOJI_KIND[line[:1]])
            continue
        if header is not None and len(line.split()) <= 10 and not line.endswith((".", "!")):
            if line[:1] in _EMOJI_KIND:
                line = line[1:].strip()
            name = re.sub(r"\s*\(.*$", "", line).strip(" -–:")
            detail = (re.search(r"\(([^)]*)\)", line) or [None, ""])[1]
            if header and _NAME.fullmatch(name) and not any(_not_name(w) for w in re.split(r"[ -]", name)):
                a = athletes.setdefault(name, {"name": name, "g": 0, "s": 0, "b": 0, "note": detail})
                a[header] += 1
            continue
        header = None
        sentences += re.split(r"(?<!\b[Α-Ω]\.)(?<=[.!;])\s+", line)
    # Τέλος πρότασης, όχι αρχικό ονόματος («Μαρία Κ. στα -52»).
    for sentence in sentences:
        up = plain(sentence)
        if _FUTURE.search(up):
            last = _names_at(sentence) or last
            continue
        clauses = []
        for clause in re.split(r",|;|:|\s+ενώ\s+|\s+–\s+", sentence):
            got = _medals(clause)
            place = _PLACE.search(plain(clause))
            names = _names_at(clause)
            if place and not any(got.values()):
                if names:
                    got[_PLACE_KIND[place.group(1)]] += 1
                elif re.search(r"ΟΜΑΔΙΚ|ΒΑΘΜ|ΚΑΤΗΓΟΡΙΑ", up):
                    cat = re.search(r"κατηγορία (?:των |της |του )?((?:[Α-ΩΆ-Ώ][^\s,.!]+\s?){1,3})", sentence)
                    pts = re.search(r"(\d+)\s+βαθμ", sentence)
                    line = "🏆 " + {"g": "1η", "s": "2η", "b": "3η"}[_PLACE_KIND[place.group(1)]] + " θέση" + \
                        (", κατηγορία " + cat.group(1).strip() if cat else " ομαδικά") + (f" ({pts.group(1)} βαθμοί)" if pts else "")
                    if line not in team:
                        team.append(line)
                    continue
            clauses.append((names, got, "ΡΕΚΟΡ" in plain(clause)))
        with_medals = [c for c in clauses if any(c[1].values())]
        every = [n for c in clauses for n in c[0]]
        if not with_medals:
            last = every or last
            continue
        record = "ΡΕΚΟΡ" in up
        kinds = [k for k in "gsb" if with_medals[0][1][k]]
        if len(with_medals) == 1 and len(kinds) == 1 and len(every) > 1:
            # «Χρυσό μετάλλιο κατέκτησαν οι Α, Β και Γ» / «Ασημένιο: Δ, Ε»: ένα το καθένα.
            for name in every:
                give(name, {k: int(k == kinds[0]) for k in "gsb"}, False, up)
            last = every
            continue
        pending: list[str] = []
        for names, got, rec in clauses:
            if not any(got.values()):
                pending += names
                continue
            who = names or pending or (every if len(with_medals) == 1 else []) or last
            for name in who[:1]:
                give(name, got, rec or (record and len(with_medals) == 1), up)
            if who:
                last = who[:1]
            pending = []
    return list(athletes.values()), team


def html_lines(html_text: str) -> str:
    """Το κείμενο με τις αλλαγές γραμμής του HTML (παράγραφοι, <br>, λίστες), για τις λίστες μεταλλίων."""
    t = re.sub(r"(?i)<br\s*/?>|</(?:p|li|h\d|div|tr)>", "\n", html_text or "")
    return "\n".join(clean(x) for x in t.split("\n"))


def merge_medals(old: list[dict], new: list[dict]) -> list[dict]:
    """Ίδιος αθλητής σε δύο αναρτήσεις (π.χ. απολογισμός): κρατάμε τα περισσότερα, όχι το άθροισμα."""
    by = {plain(a["name"]): dict(a) for a in old}
    for a in new:
        b = by.get(plain(a["name"]))
        if not b:
            by[plain(a["name"])] = dict(a)
            continue
        for k in "gsb":
            b[k] = max(b[k], a[k])
        b["note"] = b.get("note") or a.get("note", "")
    return sorted(by.values(), key=lambda a: (-a["g"], -a["s"], -a["b"], plain(a["name"])))


def results_text(medals: list[dict], team: list[str]) -> str:
    lines = list(team)
    for a in medals:
        if a["g"] + a["s"] + a["b"]:
            lines.append("🥇" * a["g"] + "🥈" * a["s"] + "🥉" * a["b"] + " " + a["name"] + (f" ({a['note']})" if a.get("note") else ""))
    return "\n".join(lines)


# ---------------------------------------------------------------- ημερομηνίες στο κείμενο

_WD = r"(?:(?:ΔΕΥΤΕΡΑ|ΤΡΙΤΗ|ΤΕΤΑΡΤΗ|ΠΕΜΠΤΗ|ΠΑΡΑΣΚΕΥΗ|ΣΑΒΒΑΤΟ|ΚΥΡΙΑΚΗ)\s+)?"
_SEP = r"\s*(?:-|–|—|ΕΩΣ|ΜΕΧΡΙ|ΚΑΙ|ΩΣ|&)(?:\s+(?:ΚΑΙ|ΤΗΝ|ΤΗ|ΤΟ|ΤΙΣ))*\s*" + _WD
_MON = r"([Α-Ω]{4,})"
_YEAR = r"(?:\s+(20\d\d))?"
DATE_PATTERNS = [
    # 28 Νοεμβρίου έως 1 Δεκεμβρίου (2026)
    ("mm", re.compile(r"\b(\d{1,2})\s+" + _MON + _SEP + r"(\d{1,2})\s+" + _MON + _YEAR)),
    # 19 έως 22 Νοεμβρίου · Σάββατο 28 και Κυριακή 29 Νοεμβρίου
    ("dm", re.compile(r"\b(\d{1,2})" + _SEP + r"(\d{1,2})\s+" + _MON + _YEAR)),
    # 28/11 - 1/12 · 28/11 έως 1/12
    ("nn", re.compile(r"\b(\d{1,2})/(\d{1,2})" + _SEP + r"(\d{1,2})/(\d{1,2})(?:/(20\d\d|\d\d))?\b")),
    # 28-29/11
    ("nd", re.compile(r"\b(\d{1,2})\s*(?:-|–|&|ΚΑΙ)\s*(\d{1,2})/(\d{1,2})(?:/(20\d\d|\d\d))?\b")),
    # Σάββατο 28 Νοεμβρίου (2026)
    ("m", re.compile(r"\b(\d{1,2})\s+" + _MON + _YEAR)),
    # 28/11 (/2026)
    ("n", re.compile(r"\b(\d{1,2})/(\d{1,2})(?:/(20\d\d|\d\d))?\b")),
]
MAX_SPAN = 16  # ημέρες· πιο μεγάλο «διάστημα» μάλλον δεν είναι μία διοργάνωση


def _month(word: str) -> int | None:
    """Μήνας μόνο από ολόκληρη λέξη μήνα (όχι π.χ. «ΜΑΡΤΥΡΙΑ»)."""
    m = greek_month(word)
    if not m:
        return None
    full = ["ΙΑΝΟΥΑΡΙ", "ΦΕΒΡΟΥΑΡΙ", "ΜΑΡΤΙ", "ΑΠΡΙΛΙ", "ΜΑΙ", "ΙΟΥΝΙ", "ΙΟΥΛΙ", "ΑΥΓΟΥΣΤ", "ΣΕΠΤΕΜΒΡΙ", "ΟΚΤΩΒΡΙ",
            "ΝΟΕΜΒΡΙ", "ΔΕΚΕΜΒΡΙ"][m - 1]
    w = plain(word)
    return m if w.startswith(full) and len(w) <= len(full) + 3 else None


def _year(y: str | None, month: int, day: int, ref: dt.date) -> int:
    if y:
        return int(y) + (2000 if len(y) == 2 else 0)
    best = None
    for year in (ref.year - 1, ref.year, ref.year + 1):
        try:
            d = dt.date(year, month, day)
        except ValueError:
            continue
        if best is None or abs((d - ref).days) < abs((best - ref).days):
            best = d
    return best.year if best else ref.year


def _range(kind: str, g: tuple, ref: dt.date) -> tuple[dt.date, dt.date] | None:
    try:
        if kind == "mm":
            d1, m1, d2, m2, y = int(g[0]), _month(g[1]), int(g[2]), _month(g[3]), g[4]
            if not m1 or not m2:
                return None
        elif kind == "dm":
            d1, d2, m2, y = int(g[0]), int(g[1]), _month(g[2]), g[3]
            if not m2:
                return None
            m1 = m2 if d1 <= d2 else (m2 - 2) % 12 + 1  # «30 έως 2 Δεκεμβρίου»: από τον προηγούμενο μήνα
        elif kind == "nn":
            d1, m1, d2, m2, y = int(g[0]), int(g[1]), int(g[2]), int(g[3]), g[4]
        elif kind == "nd":
            d1, d2, m2, y = int(g[0]), int(g[1]), int(g[2]), g[3]
            m1 = m2
        elif kind == "m":
            d1, m1, y = int(g[0]), _month(g[1]), g[2]
            if not m1:
                return None
            d2, m2 = d1, m1
        else:  # "n"
            d1, m1, y = int(g[0]), int(g[1]), g[2]
            d2, m2 = d1, m1
        if not (1 <= m1 <= 12 and 1 <= m2 <= 12):
            return None
        y2 = _year(y, m2, d2, ref)
        end = dt.date(y2, m2, d2)
        start = dt.date(y2 - (1 if m1 > m2 else 0), m1, d1)
    except ValueError:
        return None
    if not 0 <= (end - start).days <= MAX_SPAN:
        return None
    return start, end


def find_dates(text: str, ref: dt.date, before: int = 10, after: int = 200) -> tuple[dt.date, dt.date] | None:
    """Το πρώτο διάστημα ημερομηνιών στο κείμενο που πέφτει κοντά στη μέρα της ανάρτησης (ως `before` ημέρες
    πριν και `after` μετά)· αν δεν υπάρχει διάστημα, η πρώτη απλή ημερομηνία. Το διάστημα προηγείται γιατί
    μια μεμονωμένη μέρα συχνά είναι η αναχώρηση ή η κλήρωση («από την Τετάρτη (18/11)… από τις 19 έως τις 22
    Νοεμβρίου»). Στο ίδιο σημείο του κειμένου τα μεγαλύτερα μοτίβα μετρούν πριν από τα μικρότερα."""
    t = plain(text)
    found = []  # (θέση, -μήκος, διάστημα)
    taken: list[tuple[int, int]] = []
    for kind, rx in DATE_PATTERNS:
        for m in rx.finditer(t):
            if any(a <= m.start() < b or a < m.end() <= b for a, b in taken):
                continue  # μέρος ενός μεγαλύτερου μοτίβου που ήδη βρέθηκε
            r = _range(kind, m.groups(), ref)
            if not r:
                continue
            taken.append((m.start(), m.end()))
            if -before <= (r[1] - ref).days and (r[0] - ref).days <= after:
                found.append((m.start(), r))
    found.sort(key=lambda x: (x[1][0] == x[1][1], x[0]))  # διαστήματα πρώτα, μετά με τη σειρά του κειμένου
    return found[0][1] if found else None


# ---------------------------------------------------------------- διοργανώσεις από την ΑΣ ΠΑΟΚ

def event_id(sport: str, start: dt.date, end: dt.date) -> str:
    return hashlib.sha1(f"{sport}|{start}|{end}".encode()).hexdigest()[:12]


def tidy_title(title: str, sport: str) -> str:
    t = clean(title).strip()
    t = re.sub(r"^\s*" + re.escape(SPORTS[sport]["name"]) + r"\s*[:–-]\s*", "", t, flags=re.I)
    return re.sub(r"\s*!+\s*$", "", t).strip() or SPORTS[sport]["name"]


def post_sport(post: dict) -> str | None:
    for c in post.get("categories") or []:
        if c in CAT_SPORT:
            return CAT_SPORT[c]
    return None


def is_para(text: str) -> bool:
    return bool(PARA_RE.search(plain(text)))


def events_from_posts(posts: list[dict]) -> list[dict]:
    """Διοργανώσεις από τις αναρτήσεις της ΑΣ ΠΑΟΚ, από την παλαιότερη στη νεότερη: η πρώτη ανάρτηση για
    μια διοργάνωση δίνει τον τίτλο, οι επόμενες (ίδιο άθλημα, ημερομηνίες μέσα στη διοργάνωση ή λίγο μετά)
    μπαίνουν στα «Νέα» της."""
    out: dict[str, dict] = {}
    for post in sorted(posts, key=lambda p: p.get("date", "")):
        sport = post_sport(post)
        if not sport:
            continue
        posted = dt.date.fromisoformat(post["date"][:10])
        title = clean((post.get("title") or {}).get("rendered", ""))
        body = clean((post.get("content") or {}).get("rendered", ""))
        link = {"title": title, "url": post.get("link", ""), "date": post["date"][:10]}
        dates = find_dates(title + " . " + body, posted)
        # Η ανάρτηση ανήκει σε διοργάνωση που υπάρχει ήδη (π.χ. αποτελέσματα, χωρίς ημερομηνίες ή με τις ίδιες);
        host = None
        for e in out.values():
            if e["sport"] != sport:
                continue
            s, en = dt.date.fromisoformat(e["start"]), dt.date.fromisoformat(e["end"])
            if dates and dates[0] <= en and dates[1] >= s:
                host = e
            elif not dates and s <= posted <= en + dt.timedelta(days=3):
                host = e
        medals, team = medals_from_text(html_lines((post.get("content") or {}).get("rendered", "")))
        if host:
            if link["url"] not in {p["url"] for p in host["posts"]}:
                host["posts"].append(link)
            host["para"] = host["para"] or is_para(title + " " + body)
            host["medals"] = merge_medals(host["medals"], medals)
            host["team"] = host["team"] + [t for t in team if t not in host["team"]]
            host["results"] = results_text(host["medals"], host["team"])
            continue
        if not dates:
            continue
        eid = event_id(sport, *dates)
        out[eid] = {
            "id": eid, "sport": sport, "title": tidy_title(title, sport), "start": dates[0].isoformat(),
            "end": dates[1].isoformat(), "time": "", "venue": "", "athletes": "", "results": "",
            "para": is_para(title + " " + body), "url": link["url"], "posts": [link], "source": "acpaok",
            "medals": medals, "team": team, "results": results_text(medals, team), "medalsV": MEDALS_VERSION,
        }
    return list(out.values())


def acpaok_posts() -> list[dict]:
    cats = ",".join(str(c) for c in CAT_SPORT)
    return json.loads(fetch(f"{API}posts?categories={cats}&per_page=50&_fields=id,date,title,content,link,categories"))


# ---------------------------------------------------------------- ο διαχειριστής

MANUAL_EVENTS = Path(__file__).resolve().parent / "events_manual.json"


def manual_events() -> list[dict]:
    """Διοργανώσεις που γράφτηκαν στο repo (events_manual.json), π.χ. από αναρτήσεις του @acpaok_amea που δεν
    είναι στο acpaok.gr. Μετρούν όπως της φόρμας· η φόρμα (ίδιο id) μετρά πάνω από αυτές."""
    if not MANUAL_EVENTS.exists():
        return []
    return [e for e in json.loads(MANUAL_EVENTS.read_text(encoding="utf-8")) if isinstance(e, dict) and e.get("id")]


def admin_events() -> list[dict]:
    """Οι διοργανώσεις της φόρμας (και οι αλλαγές/κρυψίματα των αυτόματων), από το api/admin."""
    got = json.loads(fetch(ADMIN_URL))
    return [e for e in got.get("events", []) if isinstance(e, dict) and e.get("id")]


FIELDS = ("sport", "title", "start", "end", "time", "venue", "athletes", "results", "para", "url")


def merge(auto: list[dict], previous: list[dict], admin: list[dict]) -> list[dict]:
    """Αυτόματες (νέες + όσες υπήρχαν ήδη) και του διαχειριστή. Ό,τι γράφει ο διαχειριστής μετρά πάνω από όλα·
    hidden: η αυτόματη διοργάνωση δεν φαίνεται."""
    by: dict[str, dict] = {}
    for e in previous:
        if e.get("source") == "acpaok":
            e = dict(e)
            if e.get("medalsV") != MEDALS_VERSION:  # μετάλλια παλιάς ανάγνωσης: έξω, όχι λάθος στη σελίδα
                e.update(medals=[], team=[], results="", medalsV=MEDALS_VERSION)
            by[e["id"]] = e
    for e in auto:
        old = by.get(e["id"])
        if old:  # κρατά τις αναρτήσεις που έφυγαν από τις τελευταίες 50
            urls = {p["url"] for p in e["posts"]}
            e = {**e, "posts": [p for p in old.get("posts", []) if p["url"] not in urls] + e["posts"]}
            e["posts"].sort(key=lambda p: p.get("date", ""))
            e["title"] = old.get("title") or e["title"]  # ο τίτλος της πρώτης ανάρτησης
            e["para"] = e["para"] or old.get("para", False)
            # Τα μετάλλια αναρτήσεων που έφυγαν από τις τελευταίες 50 μένουν.
            kept = old.get("medals", []) if old.get("medalsV") == MEDALS_VERSION else []
            e["medals"] = merge_medals(kept, e.get("medals", []))
            kept_team = old.get("team", []) if old.get("medalsV") == MEDALS_VERSION else []
            e["team"] = kept_team + [t for t in e.get("team", []) if t not in kept_team]
            e["results"] = results_text(e["medals"], e["team"])
        by[e["id"]] = e
    for a in admin:
        base = by.get(a["id"], {"id": a["id"], "posts": [], "source": "admin"})
        if a.get("hidden"):
            by.pop(a["id"], None)
            continue
        # Κενά «Αποτελέσματα» στη φόρμα δεν σβήνουν τα μετάλλια που βγήκαν από τις αναρτήσεις.
        merged = {**base, **{k: a[k] for k in FIELDS if k in a and a[k] is not None
                             and not (k == "results" and not str(a[k]).strip() and base.get("results"))}}
        merged["edited"] = True
        by[a["id"]] = merged
    out = [e for e in by.values() if e.get("sport") in SPORTS and e.get("start")]
    for e in out:
        e["end"] = max(e.get("end") or e["start"], e["start"])
    out.sort(key=lambda e: (e["start"], e["end"], e["id"]))
    return out


# ---------------------------------------------------------------- ομοσπονδίες

def federation_notices(previous: dict) -> tuple[list[dict], list[dict]]:
    """(όλες οι πρόσφατες σχετικές ανακοινώσεις, όσες είναι νέες από την προηγούμενη φορά)."""
    old = {n["url"]: n for n in previous.get("notices", [])}
    seen_before = set(previous.get("seenNotices", [])) | set(old)
    notices, new, seen = [], [], set(seen_before)
    for f in FEDERATIONS:
        try:
            posts = json.loads(fetch(f["url"]))
        except Exception as e:
            print(f"  ! {f['name']}: {e}", file=sys.stderr)
            notices += [n for n in old.values() if n["fed"] == f["key"]]
            continue
        mine = []
        for p in posts:
            title = clean((p.get("title") or {}).get("rendered", ""))
            url = p.get("link", "")
            seen.add(url)
            if not FED_KINDS.search(plain(title)):
                continue
            n = {"fed": f["key"], "name": f["name"], "sport": f["sport"], "title": title, "url": url,
                 "date": str(p.get("date", ""))[:10]}
            mine.append(n)
            if url not in seen_before:
                new.append(n)
        # Και όσες είχαμε ήδη (π.χ. έφυγαν από τις τελευταίες 20), μέχρι FED_KEEP συνολικά.
        urls = {n["url"] for n in mine}
        mine += [n for n in old.values() if n["fed"] == f["key"] and n["url"] not in urls]
        mine.sort(key=lambda n: n["date"], reverse=True)
        notices += mine[:FED_KEEP]
    previous["seenNotices"] = sorted(seen)[-400:]
    return notices, new


# ---------------------------------------------------------------- ημερολόγια

def build_ics(name: str, events: list[dict], stamp: str) -> str:
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PAOK-calendar//EL", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
             f"X-WR-CALNAME:{ics_escape(name)}", "X-WR-TIMEZONE:Europe/Athens",
             "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H", *VTIMEZONE]
    for e in events:
        s, en = dt.date.fromisoformat(e["start"]), dt.date.fromisoformat(e["end"])
        sp = SPORTS[e["sport"]]
        summary = f"{sp['emoji']} {e['title']}" + (" (ΑμεΑ)" if e.get("para") else "")
        lines += ["BEGIN:VEVENT", f"UID:event-{e['id']}@paok-calendar", f"DTSTAMP:{stamp}"]
        if e.get("time") and re.fullmatch(r"\d\d:\d\d", e["time"]):
            h, mi = map(int, e["time"].split(":"))
            start = dt.datetime.combine(s, dt.time(h, mi))
            end = max(dt.datetime.combine(en, dt.time(h, mi)), start) + dt.timedelta(hours=3)
            lines += [f"DTSTART;TZID=Europe/Athens:{start:%Y%m%dT%H%M%S}", f"DTEND;TZID=Europe/Athens:{end:%Y%m%dT%H%M%S}"]
        else:  # ολοήμερη, όσες μέρες κρατά (το DTEND είναι η επόμενη μέρα)
            lines += [f"DTSTART;VALUE=DATE:{s:%Y%m%d}", f"DTEND;VALUE=DATE:{en + dt.timedelta(days=1):%Y%m%d}"]
        lines.append(f"SUMMARY:{ics_escape(summary)}")
        if e.get("venue"):
            lines.append(f"LOCATION:{ics_escape(e['venue'])}")
        desc = [f"ΠΑΟΚ {sp['name']}"] + [x for x in (e.get("athletes"), e.get("results")) if x]
        lines.append(f"DESCRIPTION:{ics_escape(chr(10).join(desc))}")
        if e.get("url"):
            lines.append(f"URL:{e['url']}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "\r\n".join(fold(l) for l in lines) + "\r\n"


# ---------------------------------------------------------------- ειδοποιήσεις στον διαχειριστή

def notify_admin(new_events: list[dict], new_notices: list[dict]) -> None:
    if DRY or (not new_events and not new_notices):
        return
    import notify
    import watchdog
    for e in new_events[:5]:
        sp = SPORTS[e["sport"]]
        notify._push([watchdog.TOPIC], f"{sp['emoji']} Νέα διοργάνωση: {sp['name']}", f"{e['title']} ({when(e)})"[:140],
                     f"/#/atomika/e/{e['id']}", tag=f"event-{e['id']}")
    for n in new_notices[:5]:
        notify._push([watchdog.TOPIC], f"{SPORTS[n['sport']]['emoji']} {n['name']}: νέα ανακοίνωση", n["title"][:140],
                     n["url"], tag="fed-" + hashlib.sha1(n["url"].encode()).hexdigest()[:10])


# ---------------------------------------------------------------- ειδοποιήσεις σε όσους ακολουθούν ένα άθλημα
# Θέματα «e:<άθλημα>:<είδος>» (βλ. notify.py): time = νέα διοργάνωση ή αλλαγή ημερομηνιών, pre = το πρωί της
# πρώτης μέρας, result = νέα μετάλλια. Τι στάλθηκε κρατιέται στο events.json («sent»), για να μη στέλνεται
# δεύτερη φορά: {id: {"time": "<έναρξη>-<λήξη>", "pre": "<έναρξη>", "result": "<μετάλλια>"}}.
PRE_HOUR = 9  # η υπενθύμιση της μέρας, από τις 9 το πρωί (ώρα Ελλάδας)
MAX_EVENT_PUSH = 6  # προστασία: αν αλλάξει μορφή η πηγή, όχι δεκάδες ειδοποιήσεις μαζί


def medal_count(e: dict) -> str:
    t = e.get("results") or ""
    g, sv, b = t.count("🥇"), t.count("🥈"), t.count("🥉")
    return " ".join(f"{m}{n}" for m, n in (("🥇", g), ("🥈", sv), ("🥉", b)) if n)


def event_pushes(events: list[dict], sent: dict, now: dt.datetime, known: set[str]) -> list[tuple]:
    """(θέμα, τίτλος, κείμενο, url, tag, id, είδος, τιμή) για ό,τι δεν έχει σταλεί ακόμα.

    known: οι διοργανώσεις που υπήρχαν ήδη στο προηγούμενο τρέξιμο (οι καινούργιες παίρνουν «Νέα»)."""
    today = now.astimezone(ATHENS).date()
    out = []
    for e in events:
        try:
            start, end = dt.date.fromisoformat(e["start"]), dt.date.fromisoformat(e["end"] or e["start"])
        except (KeyError, ValueError):
            continue
        if end < today - dt.timedelta(days=3):
            continue  # παλιά: τίποτα (π.χ. μετάλλια που προστέθηκαν εκ των υστέρων σε διοργάνωση μηνών)
        sp = SPORTS.get(e["sport"], {"emoji": "", "name": e["sport"]})
        mine = sent.get(e["id"], {})
        url = f"/#/atomika/e/{e['id']}"
        span = f"{e['start']}-{e['end']}"
        title_where = e["title"] + (f", {e['venue']}" if e.get("venue") else "")
        if end >= today and mine.get("time") != span:
            if e["id"] not in known:
                out.append((f"e:{e['sport']}:time", f"{sp['emoji']} Νέα διοργάνωση: {sp['name']}",
                            f"{title_where} ({when(e)})", url, f"ev-{e['id']}", e["id"], "time", span))
            elif mine.get("time"):
                out.append((f"e:{e['sport']}:time", f"{sp['emoji']} Αλλαγή ημερομηνιών: {sp['name']}",
                            f"{e['title']}: τώρα {when(e)}", url, f"ev-{e['id']}", e["id"], "time", span))
            else:  # υπήρχε πριν από τις ειδοποιήσεις: μόνο σημείωση, χωρίς αποστολή
                mine["time"] = span
                sent[e["id"]] = mine
        if start == today and now.astimezone(ATHENS).hour >= PRE_HOUR and mine.get("pre") != e["start"]:
            out.append((f"e:{e['sport']}:pre", f"{sp['emoji']} Σήμερα: {sp['name']}",
                        title_where + (f". {e['athletes']}" if e.get("athletes") else ""), url, f"ev-{e['id']}", e["id"], "pre", e["start"]))
        medals = medal_count(e)
        if medals and mine.get("result") != medals and start <= today:
            out.append((f"e:{e['sport']}:result", f"{sp['emoji']} {medals} · {sp['name']}",
                        e["title"][:120], url, f"ev-{e['id']}-r", e["id"], "result", medals))
    return out


def notify_followers(events: list[dict], sent: dict, known: set[str], now: dt.datetime | None = None) -> dict:
    """Στέλνει τις ειδοποιήσεις των ατομικών και επιστρέφει το ενημερωμένο «sent»."""
    now = now or dt.datetime.now(dt.timezone.utc)
    pushes = event_pushes(events, sent, now, known)
    if len(pushes) > MAX_EVENT_PUSH:
        print(f"  ! ατομικά: {len(pushes)} ειδοποιήσεις μαζί, στέλνονται οι {MAX_EVENT_PUSH} πρώτες", file=sys.stderr)
    import notify
    for topic, title, body, url, tag, eid, kind, value in pushes[:MAX_EVENT_PUSH]:
        notify._push([topic], title, body, url, tag=tag, quiet=kind == "result")
        sent.setdefault(eid, {})[kind] = value
    for topic, title, body, url, tag, eid, kind, value in pushes[MAX_EVENT_PUSH:]:
        sent.setdefault(eid, {})[kind] = value  # οι υπόλοιπες σημειώνονται, για να μη σταλούν αργότερα όλες μαζί
    ids = {e["id"] for e in events}
    return {k: v for k, v in sent.items() if k in ids}


def when(e: dict) -> str:
    s, en = dt.date.fromisoformat(e["start"]), dt.date.fromisoformat(e["end"])
    if s == en:
        return f"{s.day}/{s.month}"
    return f"{s.day}-{en.day}/{en.month}" if s.month == en.month else f"{s.day}/{s.month}-{en.day}/{en.month}"


def main() -> int:
    previous = json.loads(DATA_PATH.read_text(encoding="utf-8")) if DATA_PATH.exists() else {}
    first_run = not previous
    ok = True
    try:
        auto = events_from_posts(acpaok_posts())
        print(f"ΑΣ ΠΑΟΚ: {len(auto)} διοργανώσεις από τις αναρτήσεις")
    except Exception as e:
        ok = False
        auto = []
        print(f"! ΑΣ ΠΑΟΚ (ατομικά): {e}", file=sys.stderr)
    try:
        admin = admin_events()
    except Exception as e:
        admin = [{"id": x["id"], **{k: x[k] for k in FIELDS if k in x}} for x in previous.get("events", [])
                 if x.get("source") == "admin"]  # μένουν οι προηγούμενες της φόρμας
        print(f"  ! καταχωρίσεις διαχειριστή (ατομικά): {e}", file=sys.stderr)
    events = merge(auto, previous.get("events", []), manual_events() + admin)
    notices, new_notices = federation_notices(previous)
    old_ids = {e["id"] for e in previous.get("events", [])} | set(previous.get("hiddenSeen", []))
    today = dt.datetime.now(ATHENS).date()
    new_events = [e for e in events if e["id"] not in old_ids and e.get("source") == "acpaok"
                  and dt.date.fromisoformat(e["end"]) >= today]
    for e in events:
        print(f"  {e['start']}–{e['end']} {SPORTS[e['sport']]['name']}: {e['title']}{' (ΑμεΑ)' if e.get('para') else ''}")
    for n in new_notices:
        print(f"  νέα ανακοίνωση {n['name']}: {n['title']}")
    if DRY:
        return 0 if ok else 1
    data = {
        "sports": [{"key": k, "emoji": v["emoji"], "name": v["name"]} for k, v in SPORTS.items()],
        "events": events,
        "notices": notices,
        "seenNotices": previous.get("seenNotices", []),
        # Αυτόματες που έκρυψε ο διαχειριστής: να μη στέλνουν ξανά «Νέα διοργάνωση».
        "hiddenSeen": sorted(set(previous.get("hiddenSeen", [])) | {a["id"] for a in admin if a.get("hidden")}),
        "sent": previous.get("sent", {}),
    }
    if not first_run:
        known = {e["id"] for e in previous.get("events", [])}
        if "sent" not in previous:
            # Πρώτη φορά με ειδοποιήσεις για όλους: ό,τι υπάρχει ήδη μετράει ως γνωστό (όχι «Νέα» για όλα).
            data["sent"] = {e["id"]: {"time": f"{e['start']}-{e['end']}", "result": medal_count(e)} for e in events}
        data["sent"] = notify_followers(events, data["sent"], known)
    write_if_changed(DATA_PATH, json.dumps(data, ensure_ascii=False, indent=1) + "\n",
                     ignore=lambda s: json.dumps(json.loads(s), sort_keys=True))
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    write_if_changed(OUT_DIR / "all-events.ics", build_ics("ΠΑΟΚ – Ατομικά αθλήματα", events, stamp))
    for key, sp in SPORTS.items():
        write_if_changed(OUT_DIR / f"{key}-events.ics",
                         build_ics(f"ΠΑΟΚ {sp['name']}", [e for e in events if e["sport"] == key], stamp))
    if not first_run:  # την πρώτη φορά όλα είναι «νέα»: καμία ειδοποίηση
        notify_admin(new_events, new_notices)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
