"""Make short test clips with known answers out of games that are already tagged.

    python cv/make_gt.py                                # the clips with the most subs
    python cv/make_gt.py --count 5 --seconds 120
    python cv/make_gt.py --clip VIDEO_ID 1021 1111      # exactly this stretch

Run `node cv/export_truth.mjs` first. For each clip this writes cv/data/gt/<clip>.csv
(time,team,out,in,clock: seconds into the clip, jersey numbers, and whether play was live), adds it to cv/data/gt/clips.json,
and prints the command that downloads it. Held-out games are never used.
"""
import argparse
import csv
import json
import re
from pathlib import Path

from score import TRUTH, SIDES, playing, real_subs

GT = TRUTH.parent / "gt"


def usable(truth):
    """Sides whose subs can be trusted and whose players can all be told apart by number."""
    out = []
    for side in SIDES:
        team = truth["teams"][side]
        if team["subsTrusted"] and team["checks"]["playersWithNumber"] == team["checks"]["playersUsed"]:
            out.append(side)
    return out


def substitutions(truth, side):
    """Outs paired with ins: [(time, out number, in number)]. Either number is '' when there's no pair."""
    number = {p["player"]: p["number"] or "" for p in truth["teams"][side]["roster"]}
    subs = real_subs(truth["events"], side)
    waiting = [e for e in subs if e["type"] == "sub_in"]
    rows = []
    for out in (e for e in subs if e["type"] == "sub_out"):
        near = [e for e in waiting if abs(e["t"] - out["t"]) <= 3]
        # The recorder links the pair. Older tags only share a time.
        partner = next((e for e in near if e.get("related") == out["id"]), near[0] if near else None)
        if partner:
            waiting.remove(partner)
        rows.append((out["t"], number.get(out["player"], ""), number.get(partner["player"], "") if partner else ""))
    rows += [(e["t"], "", number.get(e["player"], "")) for e in waiting]
    return sorted(rows)


def busiest(truth, seconds):
    """(changes, start) of the stretch where the most separate changes happen during live play."""
    lo, hi = truth["window"]["from"] + 20, truth["window"]["to"] - seconds
    # Changes made in a stoppage are skipped: often nobody crosses a line, and the tag's time is a guess.
    # A whole line changing at once is one change, so it can't outweigh several ordinary ones.
    spans = playing(truth)
    times = sorted({t for side in usable(truth) for t, *_ in substitutions(truth, side) if t >= lo and any(a + 5 < t < b - 5 for a, b in spans)})
    starts = [min(hi, t - 10) for t in times]
    return max(((sum(s + 5 <= t <= s + seconds - 5 for t in times), -s) for s in starts if s >= lo), default=(0, 0))


def write(truth, start, end):
    name = f"{re.sub(r'[^a-z0-9]+', '-', truth['title'].lower()).strip('-')[:40]}-{round(start)}"
    live = lambda t: "running" if any(a <= t <= b for a, b in playing(truth)) else "stopped"
    rows = [(t - start, side, out, in_, live(t)) for side in usable(truth) for t, out, in_ in substitutions(truth, side) if start <= t <= end]
    GT.mkdir(parents=True, exist_ok=True)
    with open(GT / f"{name}.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(("time", "team", "out", "in", "clock"))
        writer.writerows((f"{t:.1f}", *rest) for t, *rest in sorted(rows))
    index = GT / "clips.json"
    clips = json.loads(index.read_text(encoding="utf-8")) if index.exists() else {}
    clips[name] = {"videoId": truth["videoId"], "youtubeId": truth["youtubeId"], "title": truth["title"], "from": start, "to": end, "teams": usable(truth)}
    index.write_text(json.dumps(clips, indent=1), encoding="utf-8")
    print(f"\n{name}: {len(rows)} subs in {end - start:.0f}s, {' and '.join(usable(truth))} tagged")
    # Without forced keyframes the cut can start seconds early, and every time in the CSV would be wrong.
    print(f'yt-dlp -f "bv*[height<=1080]" --download-sections "*{start}-{end}" --force-keyframes-at-cuts --remux-video mp4 -o "{name}.%(ext)s" -- {truth["youtubeId"]}')


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--count", type=int, default=3)
    parser.add_argument("--seconds", type=int, default=90)
    parser.add_argument("--clip", nargs=3, metavar=("VIDEO_ID", "FROM", "TO"))
    args = parser.parse_args()
    if args.clip:
        truth = json.loads((TRUTH / f"{args.clip[0]}.json").read_text(encoding="utf-8"))
        if truth["heldout"]:
            parser.error("that game is held out for the final exam")
        if not usable(truth):
            parser.error("neither team in that game has trusted subs and a number for every player")
        return write(truth, float(args.clip[1]), float(args.clip[2]))

    games = [json.loads(f.read_text(encoding="utf-8")) for f in TRUTH.glob("*.json") if f.name != "index.json"]
    games = [g for g in games if not g["heldout"] and usable(g)]
    # Both teams tagged first, then most changes. One clip per upload, so no single camera dominates.
    ranked = sorted(((len(usable(g)), *busiest(g, args.seconds), g["videoId"], g) for g in games), key=lambda r: r[:4], reverse=True)
    used = set()
    for _, subs, start, _, truth in ranked:
        if len(used) == args.count or not subs:
            break
        if truth["youtubeId"] not in used:
            used.add(truth["youtubeId"])
            write(truth, round(-start, 1), round(-start + args.seconds, 1))


if __name__ == "__main__":
    main()
