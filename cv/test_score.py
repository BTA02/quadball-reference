"""python -m unittest discover cv"""
import unittest

from score import Tally, from_clip, matches, resolve, score

ROSTER = [{"player": f"p{n}", "number": str(n)} for n in range(1, 10)]


def sub(kind, t, player, **more):
    return {"type": kind, "t": t, "team": "home", "player": player, **more}


STARTERS = [sub("sub_in", 0, f"p{n}") for n in range(1, 7)]


def game(events, **window):
    team = {"subsTrusted": True, "actionsTrusted": True, "roster": ROSTER}
    return {
        "window": {"from": 0, "to": 100, **window}, "events": events,
        "teams": {"home": team, "away": {"subsTrusted": False, "actionsTrusted": False, "roster": []}},
    }


def run(truth, found, **options):
    tally = Tally()
    score({"events": found}, truth, tally, **options)
    return tally.summary()


class Subs(unittest.TestCase):
    truth = game(STARTERS + [sub("sub_out", 50, "p1"), sub("sub_in", 50, "p7")])

    def test_perfect(self):
        s = run(self.truth, self.truth["events"])
        self.assertEqual((s["lineup"], s["starters"], s["minutesOffPerPlayer"]), (1, 1, 0))
        self.assertEqual((s["subs"]["5s"]["found"], s["subs"]["5s"]["correct"]), (1, 1))

    def test_no_subs_spotted(self):
        # One of six players is wrong for half the game.
        s = run(self.truth, STARTERS)
        self.assertAlmostEqual(s["lineup"], 1 - 1 / 12)
        self.assertEqual((s["subs"]["30s"]["found"], s["subs"]["30s"]["correct"]), (0, None))

    def test_late_sub(self):
        s = run(self.truth, STARTERS + [sub("sub_out", 60, "p1"), sub("sub_in", 60, "p7")])
        self.assertEqual((s["subs"]["5s"]["found"], s["subs"]["15s"]["found"], s["subTimingErrorMedian"]), (0, 1, 10))
        self.assertAlmostEqual(s["lineup"], 1 - 1 / 60)

    def test_wrong_player(self):
        s = run(self.truth, STARTERS + [sub("sub_out", 50, "p2"), sub("sub_in", 50, "p8")])
        self.assertEqual((s["subs"]["5s"]["found"], s["subs"]["5s any player"]["found"]), (0, 1))

    def test_extra_player_costs(self):
        self.assertLess(run(self.truth, self.truth["events"] + [sub("sub_in", 20, "p9")])["lineup"], 1)

    def test_jersey_numbers(self):
        found = [{k: v for k, v in e.items() if k != "player"} | {"number": "0" + e["player"][1:]} for e in self.truth["events"]]
        self.assertEqual(run(self.truth, found)["lineup"], 1)

    def test_unknown_number_is_a_wrong_answer(self):
        found = STARTERS + [sub("sub_out", 50, "p1"), {"type": "sub_in", "t": 50, "team": "home", "number": 88}]
        s = run(self.truth, found)
        self.assertLess(s["lineup"], 1)
        self.assertEqual(s["subs"]["5s"]["correct"], 0.5)

    def test_shared_number_is_not_guessed(self):
        teams = {"home": {"roster": [{"player": "a", "number": "4"}, {"player": "b", "number": "4"}]}, "away": {"roster": []}}
        self.assertEqual(resolve([{"type": "sub_in", "t": 1, "team": "home", "number": 4}], teams)[0]["player"], "#4")

    def test_position_swap_is_not_a_sub(self):
        s = run(self.truth, self.truth["events"] + [sub("sub_out", 30, "p3"), sub("sub_in", 30, "p3", position="keeper")])
        self.assertEqual((s["lineup"], s["subs"]["5s"]["predicted"]), (1, 2))

    def test_stoppages_do_not_count(self):
        # The wrong player is only on during the pause.
        clock = [{"type": k, "t": t, "team": None, "player": None} for k, t in (("gameStart", 0), ("gamePause", 40), ("gameStart", 60))]
        truth = game(sorted(self.truth["events"] + clock, key=lambda e: e["t"]))
        self.assertEqual(run(truth, STARTERS + [sub("sub_out", 41, "p1"), sub("sub_in", 41, "p7")])["lineup"], 1)

    def test_lineup_tagged_long_before_kickoff(self):
        truth = game(self.truth["events"], **{"from": 40})
        self.assertEqual(run(truth, self.truth["events"])["starters"], 1)

    def test_sub_anywhere_in_a_stoppage_is_on_time(self):
        clock = [{"type": k, "t": t, "team": None, "player": None} for k, t in (("gameStart", 0), ("gamePause", 45), ("gameStart", 80))]
        truth = game(sorted(self.truth["events"] + clock, key=lambda e: e["t"]))
        s = run(truth, STARTERS + [sub("sub_out", 78, "p1"), sub("sub_in", 78, "p7")])
        self.assertEqual((s["subs"]["5s"]["found"], s["subTimingErrorMedian"]), (1, 0))

    def test_confidence(self):
        s = run(self.truth, self.truth["events"] + [sub("sub_in", 20, "p9", confidence=0.2)], min_confidence=0.5)
        self.assertEqual(s["lineup"], 1)


class Clips(unittest.TestCase):
    truth = game(STARTERS + [sub("sub_out", 20, "p1"), sub("sub_in", 20, "p7"), sub("sub_out", 50, "p2"), sub("sub_in", 50, "p8"),
                             sub("sub_out", 90, "p3"), sub("sub_in", 90, "p9")])

    def grade(self, events):
        tally = Tally()
        score({"window": {"from": 40, "to": 70}, "events": events}, self.truth, tally)
        return tally.summary()

    def test_only_the_clip_counts(self):
        on = [sub("sub_in", 40, f"p{n}") for n in range(2, 8)]
        s = self.grade(on + [sub("sub_out", 50, "p2"), sub("sub_in", 50, "p8")])
        self.assertEqual((s["lineup"], s["starters"], s["subs"]["5s"]["tagged"], s["subs"]["5s"]["found"]), (1, 1, 2, 1))

    def test_clip_times(self):
        p = from_clip({"clip": "a", "events": [{"type": "sub_in", "t": 10}]}, {"a": {"videoId": "v", "from": 40, "to": 70}})
        self.assertEqual((p["videoId"], p["events"][0]["t"], p["window"]), ("v", 50, {"from": 40, "to": 70}))

    def test_crossings_without_names_still_score(self):
        s = self.grade([{"type": "sub_out", "t": 52, "team": "home"}, {"type": "sub_in", "t": 53, "team": "home"}])
        self.assertEqual((s["subs"]["5s any player"]["found"], s["subs"]["5s"]["found"]), (1, 0))


class Matching(unittest.TestCase):
    def test_each_event_counts_once(self):
        a, b = [{"t": 10}], [{"t": 9}, {"t": 10}, {"t": 11}]
        self.assertEqual(len(matches(a, b, 5, lambda e: None)), 1)

    def test_makes_as_many_pairs_as_possible(self):
        # Pairing 10 with its nearest (12) would strand 14.
        a, b = [{"t": 10}, {"t": 14}], [{"t": 7}, {"t": 12}]
        self.assertEqual(len(matches(a, b, 3, lambda e: None)), 2)

    def test_actions_and_players(self):
        goal = {"type": "goal", "t": 40, "team": "home", "player": "p1"}
        s = run(game(STARTERS + [goal]), STARTERS + [{**goal, "t": 48, "player": "p2"}])
        self.assertEqual((s["actions"]["goal"]["found"], s["actions"]["goal"]["rightPlayer"]), (1, 0))


if __name__ == "__main__":
    unittest.main()
