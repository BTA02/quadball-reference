# Answer keys and predictions

Both are JSON, one file per game. A game is one `videos/{id}` doc. All times are seconds from
the start of the **YouTube upload**, even when the upload is a stream holding several games.

## Prediction: what a tracker writes

```json
{
  "version": 1,
  "videoId": "f3ca695f-a37e-4d84-9ca4-fdc63d33cc44",
  "events": [
    { "type": "sub_in",  "t": 6074,   "team": "home", "number": "11", "position": "keeper", "confidence": 0.97 },
    { "type": "sub_out", "t": 6316.4, "team": "home", "number": "11", "confidence": 0.82 },
    { "type": "goal",    "t": 6097,   "team": "home", "number": "5",  "confidence": 0.91 }
  ]
}
```

| Field | |
|---|---|
| `type` | `sub_in`, `sub_out`, `goal`, `flag_catch`, `shot`, `turnover`, `control_change`, `card`, `gameStart`, `gamePause`, `gameEnd` |
| `t` | Best guess at the moment |
| `team` | `home` or `away`, as the site has them |
| `number` or `player` | Jersey number, or the site's player id if you have it. A number two teammates share can't be matched, so send `player` for those |
| `position` | `chaser`, `keeper`, `beater`, `seeker`. Optional, not scored yet |
| `confidence` | 0 to 1. Optional. `--min-confidence` drops anything below it |

The starting lineup is six `sub_in` events at or before the first whistle.

### For a clip

Name the clip instead of the video, and give times in seconds **into the clip**:

```json
{ "version": 1, "clip": "heat-vs-lost-boys-6947", "events": [{ "type": "sub_out", "t": 10.4, "team": "away" }] }
```

Only that stretch is scored. Send six `sub_in` events at `t: 0` for who is on as it starts, or
the lineup score starts from an empty pitch. A crossing with no readable number can leave
`number` out: it counts under "any player" and as an unknown person on the pitch.

### Optional fields for review

`score.py` ignores these; the Auto-track panel uses them (Watch → a game → Record → Auto-track →
**Load results** takes a predictions file too).

| Field | |
|---|---|
| `window` | `[earliest, latest]` the event can have happened, same clock as `t`. A sub seen on camera has a narrow one; a sub inferred off camera spans from the leaver's last sighting to the newcomer's first |
| `person` | The tracker's own id for whoever it was, shared by all their events |
| `marker` | `true` when something happened but the tracker can't say who. The panel offers these as sub pins |

A clip file the panel should read also needs `videoId` and `clipStart` (seconds into the upload
where the clip begins). In the panel, subs below 15% confidence are filler, hidden until asked for,
and each saved tag or draft inside a sub's window (±15 s) accounts for one prediction, which is then left out.

`make_gt.py` picks the clips. It writes `cv/data/gt/<clip>.csv` for reading and
`cv/data/gt/clips.json`, which `score.py` uses to line clip time up with the upload.

## Answer key: `cv/data/truth/{videoId}.json`

Written by `export_truth.mjs`. Same event shape, always with `player`, plus:

- `window`: first `gameStart` to last `gameEnd` (or the first and last tag).
- `teams.home.roster`: every player id and jersey number. No names; this repo is public.
- `teams.home.subsTrusted`: the side was marked Complete on the site, and replaying its subs
  gives six players on the pitch at least 90% of the time with at most two contradictions.
  Only these sides score lineups and subs.
- `teams.home.actionsTrusted`: the side was marked Complete, with or without subs. Only these
  score goals and the rest.
- `heldout`: the game shares an upload with one in `heldout.txt`. `score.py` skips these unless
  asked. Don't train or tune on them.

`index.json` lists every game with those checks.

## What gets scored

- **Right players on pitch**: time-weighted, only while the clock runs. Someone missing and
  someone extra both cost.
- **Starting lineup**: who was on five seconds in.
- **Subs**: within 5, 15 and 30 seconds, with the right player, and again ignoring who. *Found*
  is how many tagged subs were predicted. *Correct* is how many predictions were real.
- Sub times are compared on the game clock, which stands still in stoppages. Someone can be
  tagged at any point in a stoppage, so anywhere in the same one is on time.
- A player going off and on in the same second is a position swap, not a sub.
- **Other events** match within 15 seconds on team. *Right player* is judged on the matched ones.
