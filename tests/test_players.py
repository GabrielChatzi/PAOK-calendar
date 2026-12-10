import datetime as dt
import unittest
from unittest import mock

import players


SECTIONS = {"football": {"key": "football", "sport": "Ποδόσφαιρο"}, "football-u19": {"key": "football-u19", "sport": "Ποδόσφαιρο", "academy": True},
            "basketball": {"key": "basketball", "sport": "Μπάσκετ"}}


def match(**kw):
    m = {"section": "football", "uid": "football-espn-1", "nt": "0123456789", "home": "ΠΑΟΚ", "away": "Άρης", "paokHome": True,
         "score": "2-0", "competition": "Super League", "start": "2026-12-01T19:00:00+02:00", "live": {"src": "espn", "league": "gre.1", "id": "1"}}
    m.update(kw)
    return m


class PlayersTest(unittest.TestCase):
    def test_slug_and_norm(self):
        self.assertEqual(players.slug("Λευτέρης Τσάκωνας"), "levteris-tsakonas")
        self.assertEqual(players.slug("Giannis Konstantelias"), "giannis-konstantelias")
        self.assertEqual(players.athlete_id("b", "K. Mitoglou"), "b-k-mitoglou")
        self.assertEqual(players.norm("Κ. Μήτογλου"), "κ μητογλου")

    def test_el_name(self):
        self.assertEqual(players.el_name("MITOGLOU, KONSTANTINOS"), "K. Mitoglou")

    def test_medal_lines(self):
        ev = {"title": "Πανελλήνιο", "results": "🏆 1η θέση ομαδικά\n🥇🥉 Νικόλαος Κουλουκουριώτης – -88kg (Πρωταθλητής Ελλάδος)\n"
                                                 "🥈 Δημήτρης Παπαδημητρίου (100μ. T36)\n🥇 Ελευθεριάδου Ελένη (-57kg, U12)\n🥉 Ομαδικό 4x100"}
        got = players.medal_lines(ev)
        self.assertEqual([(x["name"], x["medals"], x["what"]) for x in got], [
            ("Νικόλαος Κουλουκουριώτης", "🥇🥉", "-88kg (Πρωταθλητής Ελλάδος)"),
            ("Δημήτρης Παπαδημητρίου", "🥈", "100μ. T36")])
        self.assertEqual(players.medal_lines({"title": "Πανελλήνιο Παίδων", "results": "🥇 Γιώργος Παπάς"}), [])

    def test_goals_rows_skip_own_goals(self):
        m = match(goals={"home": [{"min": "3", "name": "Α"}, {"min": "9", "name": "Α"}, {"min": "50", "name": "Β", "og": True}], "away": []})
        self.assertEqual(players.goals_rows(m), [{"name": "Α", "no": "", "st": False, "s": {"g": 2}}])

    def test_update_boxes_and_build(self):
        now = dt.datetime(2026, 12, 2, 12, tzinfo=dt.timezone.utc)
        rows = [{"name": "Giannis Konstantelias", "no": "65", "st": True, "s": {"g": 1}}]
        ms = [match(), match(uid="u19", section="football-u19", nt="1111111111"),
              match(uid="fut", start="2026-12-02T13:30:00+02:00", score="")]
        boxes = {}
        with mock.patch.object(players, "fetch_rows", return_value=(rows, "espn")) as f:
            fresh = players.update_boxes(ms, SECTIONS, boxes, now)
            self.assertEqual(f.call_count, 1)  # όχι ακαδημίες, όχι αγώνες χωρίς σκορ
            self.assertEqual(fresh, ["football-espn-1"])
            # Δεύτερη φορά: δεν ξαναζητιέται.
            self.assertEqual(players.update_boxes(ms, SECTIONS, boxes, now), [])
            self.assertEqual(f.call_count, 1)
        manual = {"merge": {}, "names": {}, "hide": set()}
        d = players.build(boxes, {"events": [{"id": "e1", "sport": "athletics", "title": "Πανελλήνιο", "start": "2026-06-01",
                                               "results": "🥇 Πολυζώης Ρήγας – 200m"}], "sports": [{"key": "athletics", "name": "Στίβος"}]},
                          SECTIONS, manual)
        by = {p["id"]: p for p in d["players"]}
        self.assertEqual(by["f-giannis-konstantelias"]["tot"], {"apps": 1, "starts": 1, "g": 1})
        self.assertEqual(by["f-giannis-konstantelias"]["m"][0]["opp"], "Άρης")
        self.assertEqual(by["athletics-polyzois-rigas"]["tot"]["gold"], 1)
        # Συγχώνευση και απόκρυψη από το players_manual.json.
        manual = {"merge": {"f-giannis-konstantelias": "f-konstantelias"}, "names": {"f-konstantelias": "Κωνσταντέλιας"}, "hide": {"athletics-polyzois-rigas"}}
        d = players.build(boxes, {}, SECTIONS, manual)
        self.assertEqual([(p["id"], p["name"]) for p in d["players"]], [("f-konstantelias", "Κωνσταντέλιας")])

    def test_failed_source_retries_then_keeps_scorers(self):
        now = dt.datetime(2026, 12, 2, 12, tzinfo=dt.timezone.utc)
        m = match(goals={"home": [{"min": "3", "name": "Α"}, {"min": "9", "name": "Β"}], "away": []})
        boxes = {}
        with mock.patch.object(players, "fetch_rows", return_value=(None, "espn")) as f:
            players.update_boxes([m], SECTIONS, boxes, now)
            self.assertEqual(boxes[m["uid"]]["via"], "goals")
            players.update_boxes([m], SECTIONS, boxes, now + dt.timedelta(hours=1))
            self.assertEqual(f.call_count, 1)  # περιμένει πριν ξαναδοκιμάσει
            players.update_boxes([m], SECTIONS, boxes, now + dt.timedelta(hours=11))
            self.assertEqual(f.call_count, 2)

    def test_line_text(self):
        self.assertEqual(players.line_text({"g": 2, "a": 1}, "Ποδόσφαιρο"), "2 γκολ, 1 ασίστ")
        self.assertEqual(players.line_text({"pts": 1}, "Μπάσκετ"), "1 πόντος")


if __name__ == "__main__":
    unittest.main()


class LiveAthleteGoalsTest(unittest.TestCase):
    def test_new_paok_goal(self):
        import live
        m = match()
        old = {"state": "in", "home": 0, "away": 0, "goals": []}
        new = {"state": "in", "home": 1, "away": 1, "goals": [
            {"id": "1", "clock": "12'", "team": "PAOK Salonika", "home": True, "text": "Giannis Konstantelias (πέναλτι)"},
            {"id": "2", "clock": "30'", "team": "Aris", "home": False, "text": "Someone"}]}
        got = live.athlete_goals(m, old, new)
        self.assertEqual(got, [("⚽ ΓΚΟΛ ΤΟΥ ΠΑΟΚ! " + live.score_text(m, {"home": 1, "away": 0}), "f-giannis-konstantelias",
                                "Giannis Konstantelias", "12'")])
        # Ίδιο κλειδί «once» με την ειδοποίηση του αγώνα.
        titles = [t for t, _ in live.events(m, old, new)]
        self.assertIn(got[0][0], titles)
        self.assertEqual(live.athlete_goals(m, None, new), [])


class HistoryTest(unittest.TestCase):
    def test_pointer_from_uid(self):
        self.assertEqual(players.pointer_from_uid("football-espn-429366"), {"src": "espn", "league": "all", "id": "429366"})
        self.assertEqual(players.pointer_from_uid("basketball-eurocup-U2015_12"), {"src": "euroleague", "season": "U2015", "code": 12})
        self.assertEqual(players.pointer_from_uid("handball-women-ehf-202412020902001"), {"src": "ehf", "id": "202412020902001"})
        self.assertIsNone(players.pointer_from_uid("basketball-esake-8F4B2368"))

    def test_clean_name(self):
        self.assertEqual(players.clean_name("Pelkas 40'"), "Pelkas")
        self.assertEqual(players.clean_name("Koudas (pen)"), "Koudas")

    def test_surname_merges_with_full_name_nearby_season(self):
        manual = {"merge": {}, "names": {}, "hide": set()}
        base = {"sec": "football", "sport": "Ποδόσφαιρο", "nt": "", "home": True, "opp": "Χ", "score": "1-0", "comp": "Κύπελλο"}
        boxes = {"a": {**base, "day": "2016-02-01", "season": "2015-16", "via": "goals",
                       "rows": [{"name": "Pelkas", "no": "", "st": False, "s": {"g": 1}}]},
                 "b": {**base, "day": "2016-09-01", "season": "2016-17", "via": "espn",
                       "rows": [{"name": "Dimitris Pelkas", "no": "21", "st": True, "s": {"g": 2}}]},
                 "c": {**base, "day": "1975-02-01", "season": "1974-75", "via": "goals",
                       "rows": [{"name": "Pelkas", "no": "", "st": False, "s": {"g": 1}}]}}
        d = players.build(boxes, {}, SECTIONS, manual)
        by = {p["id"]: p for p in d["players"]}
        self.assertEqual(by["f-dimitris-pelkas"]["tot"], {"apps": 1, "starts": 1, "g": 3})
        self.assertEqual((by["f-dimitris-pelkas"]["from"], by["f-dimitris-pelkas"]["to"]), ("2015-16", "2016-17"))
        self.assertEqual(by["f-pelkas"]["tot"]["g"], 1)  # άλλη εποχή: άλλος άνθρωπος

    def test_budget(self):
        now = dt.datetime(2026, 12, 2, 12, tzinfo=dt.timezone.utc)
        ms = [match(uid=f"u{i}", nt=f"{i:010d}") for i in range(5)]
        boxes, budget = {}, [2]
        with mock.patch.object(players, "fetch_rows", return_value=(None, "espn")) as f:
            players.update_boxes(ms, SECTIONS, boxes, now, budget)
        self.assertEqual(f.call_count, 2)
        self.assertEqual(budget, [0])


class EspnGoalsTest(unittest.TestCase):
    SUMMARY = {
        "rosters": [{"team": {"id": "605", "displayName": "PAOK Salonika"}, "homeAway": "home", "roster": [
            {"starter": True, "jersey": "14", "athlete": {"displayName": "Andrija Zivkovic"}, "stats": []},
            {"starter": True, "jersey": "9", "athlete": {"displayName": "Fedor Chalov"}, "stats": [{"name": "totalGoals", "value": 0}]},
            {"starter": False, "subbedIn": False, "athlete": {"displayName": "Bench"}, "stats": []}]},
            {"team": {"id": "1", "displayName": "Aris"}, "homeAway": "away", "roster": []}],
        "keyEvents": [
            {"scoringPlay": True, "team": {"id": "605"}, "type": {"type": "goal"},
             "participants": [{"athlete": {"displayName": "Andrija Zivkovic"}}, {"athlete": {"displayName": "Fedor Chalov"}}]},
            {"scoringPlay": True, "team": {"id": "605"}, "type": {"type": "penalty---scored"},
             "participants": [{"athlete": {"displayName": "Andrija Zivkovic"}}]},
            {"scoringPlay": True, "team": {"id": "605"}, "type": {"type": "own-goal"}, "participants": [{"athlete": {"displayName": "X"}}]},
            {"scoringPlay": True, "team": {"id": "1"}, "type": {"type": "goal"}, "participants": [{"athlete": {"displayName": "Y"}}]}]}

    def test_goals_from_key_events(self):
        with mock.patch.object(players, "get_json", return_value=self.SUMMARY):
            rows = players.espn_rows({"league": "all", "id": "1"}, True)
        self.assertEqual([(r["name"], r["s"]) for r in rows], [("Andrija Zivkovic", {"g": 2}), ("Fedor Chalov", {"a": 1})])

    def test_initial_and_ambiguous_surname(self):
        manual = {"merge": {}, "names": {}, "hide": set()}
        base = {"sec": "football", "sport": "Ποδόσφαιρο", "nt": "", "home": True, "opp": "Χ", "score": "1-0", "comp": "Κ", "season": "2022-23", "day": "2022-10-01"}
        boxes = {"a": {**base, "via": "espn", "rows": [{"name": "Andrija Zivkovic", "s": {"g": 1}}, {"name": "Zivko Zivkovic", "s": {}}]},
                 "b": {**base, "via": "goals", "rows": [{"name": "A. Živković", "s": {"g": 1}}]},
                 "c": {**base, "via": "goals", "rows": [{"name": "Živković", "s": {"g": 1}}]}}
        d = players.build(boxes, {}, SECTIONS, manual)
        by = {p["id"]: p["tot"] for p in d["players"]}
        self.assertEqual(by["f-andrija-zivkovic"]["g"], 3)
        self.assertNotIn("f-zivkovic", by)
