#!/usr/bin/env python3
"""Υπενθυμίσεις στον διαχειριστή για τα social: πότε και τι να ανεβάσει.

Διαβάζει το plan.json του κλάδου social (το γράφει το social.yml) και, στην ώρα κάθε post, story
ή Reel, στέλνει ειδοποίηση στο θέμα «s:ops:pre» (το ανοίγει ο διαχειριστής από τη σελίδα
Ειδοποιήσεις → Διαχειριστής → «Υπενθυμίσεις social»). Πατώντας την ανοίγει η σελίδα /social/ με
τις εικόνες και τη λεζάντα για αντιγραφή.

Τα αποτελέσματα ημέρας φεύγουν όταν μπουν όλα τα σκορ (ως 5 ώρες μετά την ώρα του πλάνου).

«Ανέβηκε ✓» (σελίδα /social/, api/admin.js → συλλογή socialdone): για post και Reel, η υπενθύμιση
ξαναέρχεται κάθε ώρα (όχι 00:00–08:00) ώσπου να σημειωθεί ότι ανέβηκε, το πολύ για 2 μέρες.

Αλλαγές μετά την ανάρτηση: τα post προγράμματος (κανονικό και ακαδημιών) έχουν «track» και «lines» (μία
γραμμή ανά αγώνα). Όταν φύγει η υπενθύμιση κρατάμε τις γραμμές· αν ως την έναρξη του τελευταίου αγώνα
(«until») αλλάξει κάποια (ώρα, μέρα, γήπεδο, νέος ή αναβληθείς αγώνας), έρχεται ειδοποίηση «Άλλαξε το
πρόγραμμα» με το τι άλλαξε, για διορθωμένο story ή επεξεργασία του post με τη νέα εικόνα.
Τρέχει κάθε 15 λεπτά από το reminders.yml:  python3 social_remind.py plan.json .state/social.json
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

import notify

TOPIC = "s:ops:pre"
EARLY = dt.timedelta(minutes=5)       # ο έλεγχος τρέχει κάθε 15': να μη φύγει πολύ αργά
LATE = dt.timedelta(minutes=50)       # μετά από τόσο, για post/story χωρίς αναμονή, δεν στέλνεται πια
RESULTS_LATE = dt.timedelta(hours=5)  # τα αποτελέσματα περιμένουν τα σκορ
AFTER_WAIT = dt.timedelta(hours=3)    # πόσο περιμένει ένα post το «after» του
KIND = {"post": "post", "story": "story", "reel": "Reel"}
AGAIN = dt.timedelta(hours=1)         # ξανά, ώσπου να σημειωθεί «Ανέβηκε ✓» (post και Reel)
AGAIN_FOR = dt.timedelta(days=2)
DONE_URL = "https://paokalendar.gr/api/admin?social=1"


def done_ids() -> set[str] | None:
    """Τα «Ανέβηκε ✓» της σελίδας /social/· None αν δεν διαβάστηκαν (τότε μία υπενθύμιση, όπως πριν)."""
    try:
        with urllib.request.urlopen(DONE_URL, timeout=20) as r:
            return {d["id"] for d in json.load(r).get("done", [])}
    except Exception as e:  # noqa: BLE001
        print(f"social done: {e}", file=sys.stderr)
        return None


def item_id(it: dict) -> str:
    return it.get("id") or key(it)


def again(items: list[dict], sent: dict, done: set[str], now: dt.datetime) -> list[tuple[dict, int]]:
    """Post / Reel που πέρασε η ώρα τους, στάλθηκε υπενθύμιση και δεν σημειώθηκε «Ανέβηκε ✓»: (item, φορά)."""
    if not (8 <= now.hour < 24):
        return []
    out = []
    for it in items:
        if it.get("type") not in ("post", "reel") or item_id(it) in done or key(it) not in sent:
            continue
        at = dt.datetime.fromisoformat(f"{it['day']}T{it['time']}").replace(tzinfo=notify.ATHENS)
        last = dt.datetime.fromisoformat(sent.get(f"again:{item_id(it)}", sent[key(it)]))
        if now - at > AGAIN_FOR or now - last < AGAIN - dt.timedelta(minutes=5):
            continue
        out.append((it, int((now - at) / AGAIN)))
    return out
ICON = {"post": "🖼️", "story": "📱", "reel": "🎬"}


def key(it: dict) -> str:
    return f"{it['day']}-{it['time'].replace(':', '')}-{it['what']}"


def ready(it: dict) -> bool:
    # Reel και ενδιάμεσα post με θέμα: χωρίς έτοιμες εικόνες, η υπενθύμιση λέει τι να ανέβει.
    return it["type"] == "reel" or bool(it.get("extra")) or (bool(it.get("images")) and not it.get("missing"))


def message(it: dict) -> tuple[str, str]:
    grid = f" {it['grid']}" if it.get("grid") else ""
    title = f"{ICON.get(it['type'], '📣')} Ώρα για {KIND.get(it['type'], it['type'])}{grid}: {it['title']}"
    n = len(it.get("images") or [])
    parts = []
    if it.get("how"):
        parts.append(it["how"])
    elif n:
        parts.append(f"{n} εικόν{'α' if n == 1 else 'ες'}" + (", λεζάντα έτοιμη" if it.get("caption") else ""))
    if it.get("note"):
        parts.append(it["note"])
    return title, " ".join(p.rstrip(".") + "." for p in parts + ["Πάτα για εικόνες και λεζάντα"])


def due(items: list[dict], sent: dict, now: dt.datetime, done: set[str] | None = None) -> list[dict]:
    out = []
    for it in items:
        if done is not None and item_id(it) in done:
            continue
        at = dt.datetime.fromisoformat(f"{it['day']}T{it['time']}").replace(tzinfo=notify.ATHENS)
        late = RESULTS_LATE if it.get("missing") is not None or it.get("after") else LATE
        # Με τα «Ανέβηκε ✓», το «posted» του πλάνου σημαίνει ότι σημειώθηκε· χωρίς αυτά, ότι πέρασε η ώρα του.
        if (it.get("posted") and done is None) or key(it) in sent or not (at - EARLY <= now <= at + late) or not ready(it):
            continue
        # «after»: για τη σκακιέρα του grid πρώτα ανεβαίνει το άλλο post (π.χ. τα αποτελέσματα, που
        # περιμένουν σκορ)· αν αργήσει πάνω από AFTER_WAIT, δεν περιμένουμε άλλο.
        if it.get("after") and it["after"] not in sent and now < at + AFTER_WAIT:
            continue
        out.append(it)
    return out


def changes(items: list[dict], tracked: dict, now: dt.datetime) -> list[tuple[dict, list[str], list[str]]]:
    """Post προγράμματος που έχουν ήδη ανέβει και των οποίων οι αγώνες άλλαξαν: (item, νέες, παλιές γραμμές)."""
    out = []
    for it in items:
        old = tracked.get(it.get("track") or "")
        if not old or not it.get("lines") or now >= dt.datetime.fromisoformat(old["until"]):
            continue
        new_l, old_l = it["lines"], old["lines"]
        added = [x for x in new_l if x not in old_l]
        gone = [x for x in old_l if x not in new_l]
        if added or gone:
            out.append((it, added, gone))
    return out


def change_message(it: dict, added: list[str], gone: list[str]) -> tuple[str, str]:
    title = "⚠️ Άλλαξε το " + it["title"][0].lower() + it["title"][1:]
    gone = [g for g in gone if g.split(",")[0] not in {a.split(",")[0] for a in added}]
    parts = [f"Τώρα: {x}" for x in added[:3]]
    if not added:
        parts = [f"Βγήκε: {x}" for x in gone[:3]]
    more = len(added) - 3 if added else len(gone) - 3
    if more > 0:
        parts.append(f"και {more} ακόμα")
    return title, ". ".join(parts) + ". Πάτα για τη νέα εικόνα"


def main(plan_path: Path, state_path: Path, now: dt.datetime | None = None) -> int:
    now = now or dt.datetime.now(notify.ATHENS)
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    sent = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {}
    tracked = sent.pop("_tracked", {})
    items = plan.get("items", [])
    # Το story «Αλλαγή προγράμματος» (week.mjs) για κάθε post προγράμματος, αν υπάρχει.
    story = {it["track"]: it for it in items if it.get("what") == "change"}
    noticed = set()
    for it, added, gone in changes(items, tracked, now):
        title, body = change_message(it, added, gone)
        tag = f"social-change-{it['track']}"
        target = story.get(it["track"], it)
        if target is not it:
            sent[key(target)] = now.isoformat(timespec="minutes")   # η ειδοποίηση αλλαγής καλύπτει και το story
            body = body.replace("Πάτα για τη νέα εικόνα", "Πάτα για το story «Αλλαγή προγράμματος»")
        noticed.add(it["track"])
        notify._push([TOPIC], title, body, f"/social/#{key(target)}", tag=tag,
                     once=f"{tag}-{hashlib.sha1('|'.join(it['lines']).encode()).hexdigest()[:10]}")
        tracked[it["track"]]["lines"] = it["lines"]
    done = done_ids()
    if done is not None:
        for it, n in again(items, sent, done, now):
            title, body = message(it)
            title = title.replace("Ώρα για", "Δεν ανέβηκε ακόμα:", 1)
            body = body.replace("Πάτα για εικόνες και λεζάντα", "Πάτα για εικόνες, λεζάντα και «Ανέβηκε ✓»")
            notify._push([TOPIC], title, body, f"/social/#{item_id(it)}", tag=f"social-{key(it)}", once=f"social-{item_id(it)}-again-{n}")
            sent[f"again:{item_id(it)}"] = now.isoformat(timespec="minutes")
    for it in due(items, sent, now, done):
        if it.get("what") == "change" and it.get("track") in noticed:
            continue
        title, body = message(it)
        notify._push([TOPIC], title, body, f"/social/#{key(it)}", tag=f"social-{key(it)}", once=f"social-{key(it)}")
        sent[key(it)] = now.isoformat(timespec="minutes")
        if it.get("track") and it.get("lines") and it.get("until"):
            tracked[it["track"]] = {"lines": it["lines"], "until": it["until"]}
    cutoff = now - dt.timedelta(days=10)
    sent = {k: v for k, v in sent.items() if dt.datetime.fromisoformat(v) > cutoff}
    sent["_tracked"] = {k: v for k, v in tracked.items() if dt.datetime.fromisoformat(v["until"]) > now}
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(sent, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1]), Path(sys.argv[2])))
