"""Score a tracker's output against tagged games. Standard library only.

    python cv/score.py predictions.json [more.json | folder]
    python cv/score.py --min-confidence 0.7 predictions/
    python cv/score.py --heldout predictions/      # final exam, not for tuning

Build the answer keys first with `node cv/export_truth.mjs`. Formats are in cv/FORMAT.md.
"""
import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

TRUTH = Path(__file__).parent / "data" / "truth"
SIDES = ("home", "away")
SUBS = ("sub_in", "sub_out")
CLOCK = ("gameStart", "gamePause", "gameEnd")
ACTIONS = ("goal", "flag_catch", "shot", "turnover", "control_change", "card")
TOLERANCES = (5, 15, 30)  # seconds
START = 5  # seconds into the game by which the starting lineup is on


def order(e):
    """Time order. At one instant, whoever leaves goes before whoever arrives."""
    return e["t"], {"sub_out": 0, "sub_in": 1}.get(e["type"], 2)


def resolve(events, teams, min_confidence=0.0):
    """Predictions with jersey numbers turned into player ids. Unknown or shared numbers stay unnamed."""
    by_number = {}
    for side in SIDES:
        found = defaultdict(list)
        for p in teams[side]["roster"]:
            if p["number"]:
                found[p["number"].lstrip("0") or "0"].append(p["player"])
        by_number[side] = {n: ps[0] for n, ps in found.items() if len(ps) == 1}
    out = []
    for e in events:
        if e.get("confidence", 1) < min_confidence:
            continue
        player, number = e.get("player"), e.get("number")
        if not player and number is not None and e.get("team") in SIDES:
            number = str(number).strip()
            # An unmatched number must not be dropped: it's a wrong answer, and it counts as one.
            player = by_number[e["team"]].get(number.lstrip("0") or "0", f"#{number}")
        elif not player and e["type"] in SUBS:
            player = f"unknown {len(out)}"  # someone crossed the line, and nobody could say who
        out.append({**e, "player": player})
    return sorted(out, key=order)


def real_subs(events, side):
    """One side's subs, without position swaps (the same player off and on again at once)."""
    subs = [e for e in events if e["type"] in SUBS and e.get("team") == side and e.get("player")]
    swap = set()
    for i, a in enumerate(subs):
        if a["type"] != "sub_out" or i in swap:
            continue
        for j, b in enumerate(subs):
            if j not in swap and b["type"] == "sub_in" and b["player"] == a["player"] and abs(b["t"] - a["t"]) <= 1:
                swap |= {i, j}
                break
    return [e for i, e in enumerate(subs) if i not in swap]


def game_clock(spans):
    """A clock that stands still in stoppages: a sub made during one could be tagged at any point in it."""
    lo, hi = spans[0][0], spans[-1][1]

    def at(t):
        # Before the first whistle and after the last, real time, so strays can't pile up on the ends.
        return min(0, t - lo) + max(0, t - hi) + sum(max(0, min(t, b) - a) for a, b in spans)
    return at


def matches(truth, found, tolerance, key, clock=lambda t: t):
    """Most pairs that can be made within the tolerance, each event used once: [(truth, found)]."""
    groups = defaultdict(lambda: ([], []))
    for e in truth:
        groups[key(e)][0].append(e)
    for e in found:
        groups[key(e)][1].append(e)
    pairs = []
    for a, b in groups.values():
        a, b = sorted(a, key=lambda e: e["t"]), sorted(b, key=lambda e: e["t"])
        i = j = 0
        while i < len(a) and j < len(b):
            gap = clock(b[j]["t"]) - clock(a[i]["t"])
            if abs(gap) <= tolerance:
                pairs.append((a[i], b[j]))
                i, j = i + 1, j + 1
            elif gap < 0:
                j += 1
            else:
                i += 1
    return pairs


def playing(truth):
    """Stretches when the game clock ran. The whole window if nobody tagged the clock."""
    lo, hi = truth["window"]["from"], truth["window"]["to"]
    spans, since = [], None
    for e in truth["events"]:
        if e["type"] == "gameStart" and since is None:
            since = e["t"]
        elif e["type"] in ("gamePause", "gameEnd") and since is not None:
            spans.append((since, e["t"]))
            since = None
    if since is not None:
        spans.append((since, hi))
    # A clip can fall wholly inside a stoppage, and then there's still only the window to go on.
    return [(max(lo, a), min(hi, b)) for a, b in spans if b > lo and a < hi] or [(lo, hi)]


def lineup(subs, t):
    on = set()
    for e in subs:
        if e["t"] > t:
            break
        (on.add if e["type"] == "sub_in" else on.discard)(e["player"])
    return on


def lineup_seconds(true_subs, found_subs, spans):
    """(seconds x players right, seconds x players possible, {player: [true s, found s]})"""
    right = possible = 0
    minutes = defaultdict(lambda: [0, 0])
    edges = sorted({e["t"] for e in true_subs + found_subs})
    for lo, hi in spans:
        cuts = [lo, *[t for t in edges if lo < t < hi], hi]
        for a, b in zip(cuts, cuts[1:]):
            truth, found = lineup(true_subs, a), lineup(found_subs, a)
            right += len(truth & found) * (b - a)
            possible += max(len(truth), len(found)) * (b - a)
            for p in truth:
                minutes[p][0] += b - a
            for p in found:
                minutes[p][1] += b - a
    return right, possible, minutes


class Tally:
    """Running totals over every team-game scored."""

    def __init__(self):
        self.sides = self.right = self.possible = self.no_subs_right = self.no_subs_possible = 0
        self.minutes_off, self.starters = [], [0, 0]
        self.subs = {(t, named): [0, 0, 0] for t in TOLERANCES for named in (True, False)}  # matched, true, found
        self.gaps = []
        self.actions = defaultdict(lambda: [0, 0, 0, 0, 0])  # matched, true, found, right player, player tagged

    def add_subs(self, truth, found, side):
        start = truth["window"]["from"] + START
        a, b = real_subs(truth["events"], side), real_subs(found, side)
        spans = playing(truth)
        right, possible, minutes = lineup_seconds(a, b, spans)
        self.sides += 1
        self.right += right
        self.possible += possible
        self.minutes_off += [abs(x - y) / 60 for x, y in minutes.values()]
        # What you'd get by naming the starters correctly and never spotting a sub.
        r, p, _ = lineup_seconds(a, [{"type": "sub_in", "t": start, "player": x} for x in lineup(a, start)], [(max(lo, start), hi) for lo, hi in spans if hi > start])
        self.no_subs_right += r
        self.no_subs_possible += p
        first = lineup(a, start)
        self.starters[0] += len(first & lineup(b, start))
        self.starters[1] += len(first)
        a, b = [e for e in a if e["t"] > start], [e for e in b if e["t"] > start]
        clock = game_clock(spans)
        for (tolerance, named), n in self.subs.items():
            pairs = matches(a, b, tolerance, lambda e: (e["type"], e["player"] if named else None), clock)
            n[0] += len(pairs)
            n[1] += len(a)
            n[2] += len(b)
            if named and tolerance == TOLERANCES[-1]:
                self.gaps += [clock(y["t"]) - clock(x["t"]) for x, y in pairs]

    def add_actions(self, truth, found, side, tolerance=15):
        for kind in ACTIONS:
            a, b = ([e for e in events if e["type"] == kind and e.get("team") == side] for events in (truth["events"], found))
            pairs = matches(a, b, tolerance, lambda e: None)
            n = self.actions[kind]
            n[0] += len(pairs)
            n[1] += len(a)
            n[2] += len(b)
            named = [(x, y) for x, y in pairs if x["player"]]
            n[3] += sum(1 for x, y in named if x["player"] == y.get("player"))
            n[4] += len(named)

    def summary(self):
        gaps = sorted(abs(g) for g in self.gaps)
        return {
            "teamGames": self.sides,
            "lineup": share(self.right, self.possible),
            "lineupIfNoSubs": share(self.no_subs_right, self.no_subs_possible),
            "starters": share(*self.starters),
            "minutesOffPerPlayer": sum(self.minutes_off) / len(self.minutes_off) if self.minutes_off else None,
            "subTimingErrorMedian": gaps[len(gaps) // 2] if gaps else None,
            "subs": {f"{t}s{'' if named else ' any player'}": prf(*n) for (t, named), n in self.subs.items()},
            "actions": {k: {**prf(*n[:3]), "rightPlayer": share(n[3], n[4])} for k, n in self.actions.items() if n[1] or n[2]},
        }


def share(part, whole):
    return part / whole if whole else None


def prf(matched, true, found):
    return {"found": share(matched, true), "correct": share(matched, found), "tagged": true, "predicted": found}


def clip(truth, window):
    """The answer key for part of a game. Earlier subs stay: they say who was on when the clip began."""
    lo, hi = max(truth["window"]["from"], window["from"]), min(truth["window"]["to"], window["to"])
    events = [e for e in truth["events"] if e["t"] <= hi and (e["t"] >= lo or e["type"] in SUBS + CLOCK)]
    return {**truth, "window": {"from": lo, "to": hi}, "events": events}


def from_clip(prediction, clips):
    """A clip's predictions, moved from seconds into the clip to seconds into the upload."""
    if prediction.get("clip") not in clips:
        raise SystemExit(f"Unknown clip {prediction.get('clip')!r}. Clips are listed in cv/data/gt/clips.json.")
    c = clips[prediction["clip"]]
    return {**prediction, "videoId": c["videoId"], "window": {"from": c["from"], "to": c["to"]},
            "events": [{**e, "t": e["t"] + c["from"]} for e in prediction["events"]]}


def score(prediction, truth, tally, min_confidence=0.0):
    if prediction.get("window"):
        truth = clip(truth, prediction["window"])
    found = resolve(prediction["events"], truth["teams"], min_confidence)
    for side in SIDES:
        team = truth["teams"][side]
        if team["subsTrusted"]:
            tally.add_subs(truth, found, side)
        if team["actionsTrusted"]:
            tally.add_actions(truth, found, side)


def pct(x):
    return "   -" if x is None else f"{x * 100:3.0f}%"


def show(name, s):
    print(f"\n{name}  ({s['teamGames']} team-games with trusted subs)")
    if s["teamGames"]:
        print(f"  Right players on pitch  {pct(s['lineup'])}   (never spotting a sub would get {pct(s['lineupIfNoSubs']).strip()})")
        print(f"  Starting lineup         {pct(s['starters'])}")
        print(f"  Minutes off per player  {s['minutesOffPerPlayer']:.1f}")
        if s["subTimingErrorMedian"] is not None:
            print(f"  Sub timing, typical     {s['subTimingErrorMedian']:.0f}s off")
        print("  Subs                    found  correct")
        for label, n in s["subs"].items():
            print(f"    within {label:<15} {pct(n['found'])}    {pct(n['correct'])}   ({n['tagged']} tagged, {n['predicted']} predicted)")
    if s["actions"]:
        print("  Other events, within 15s  found  correct  right player")
        for kind, n in s["actions"].items():
            print(f"    {kind:<21} {pct(n['found'])}    {pct(n['correct'])}     {pct(n['rightPlayer'])}   ({n['tagged']} tagged, {n['predicted']} predicted)")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("predictions", nargs="+", type=Path)
    parser.add_argument("--truth", type=Path, default=TRUTH)
    parser.add_argument("--min-confidence", type=float, default=0.0)
    parser.add_argument("--heldout", action="store_true", help="score only the held-out games")
    parser.add_argument("--json", action="store_true", help="print the totals as JSON")
    args = parser.parse_args()

    files = [f for p in args.predictions for f in (sorted(p.glob("*.json")) if p.is_dir() else [p])]
    total, scored = Tally(), 0
    for file in files:
        prediction = json.loads(file.read_text(encoding="utf-8"))
        if "clip" in prediction:
            prediction = from_clip(prediction, json.loads((args.truth.parent / "gt" / "clips.json").read_text(encoding="utf-8")))
        key = args.truth / f"{prediction['videoId']}.json"
        if not key.exists():
            print(f"{file.name}: no answer key for {prediction['videoId']}", file=sys.stderr)
            continue
        truth = json.loads(key.read_text(encoding="utf-8"))
        if truth["heldout"] != args.heldout:
            print(f"{file.name}: skipped, {'this game is held out (use --heldout)' if truth['heldout'] else 'not a held-out game'}", file=sys.stderr)
            continue
        game = Tally()
        score(prediction, truth, game, args.min_confidence)
        score(prediction, truth, total, args.min_confidence)
        scored += 1
        if not args.json and len(files) > 1:
            show(truth["title"] or truth["videoId"], game.summary())
    if not scored:
        sys.exit("Nothing was scored.")
    if args.json:
        print(json.dumps(total.summary(), indent=1))
    else:
        show(f"ALL {scored} GAMES" if scored > 1 else "RESULT", total.summary())


if __name__ == "__main__":
    main()
