# Computer-vision event tracking

Automatic event tracking from game video, built as a pipeline rather than a single
model: **detect → track → identify → spot events → attribute → human review**.
Events it produces land in `gameEvents/{gameId}` as `unverified`, like every other
tag, so the existing voting/verification flow is the safety net.

| Phase | Goal | Status |
|---|---|---|
| 0 | Held-out test games, metrics | done |
| 1 | Object detector: players by position, refs, flag runner, balls, hoops | **in progress** |
| 2 | Tracking + team / position / jersey identity per track | |
| 3 | Event spotting (goals → flag catches → control → shots → turnovers → KOs → subs) | |
| 4 | Review queue in the app, active-learning loop | |

**Working today:** [helper/](helper/README.md) reads goals, flag catches and the clock off
on-screen scoreboards, and follows people with the stock RF-DETR Nano, from a button on the
Watch page. The phases below replace that stock model with one that knows quadball: positions,
balls, and games with no scoreboard.

## Scoring a tracker

Every tagged game doubles as an answer key. [FORMAT.md](FORMAT.md) describes both files.

```bash
node cv/export_truth.mjs                    # answer keys, from the live database (read-only)
python cv/make_gt.py                        # 90s test clips with known subs, and how to download them
python cv/score.py predictions/             # how good was that run?
python cv/score.py --heldout predictions/   # final exam: never tune against these
python -m unittest discover cv
```

`cv/data/` is never in git, so a new computer builds its own. From the repo root:

```bash
npm install
node cv/export_truth.mjs
python cv/make_gt.py --clip f3ca695f-a37e-4d84-9ca4-fdc63d33cc44 6946.9 7036.9   # the first test clip
```

The last command prints the `yt-dlp` line that downloads the clip.

The number to watch is **right players on pitch**: of all the player-time while the clock ran,
how much had the right person on. Naming the starters and never spotting a sub gets about 45%.

## Phase 1: detector

### 1. Sample frames to label

`sample_frames.mjs` samples every game (a `videos/{id}` doc) with at least 20 tagged
events, anchored on those events (goals, shots, turnovers, control changes, flag
catches) plus uniform frames. Games that only have start/end markers still contribute
uniform frames. Each game gets 14 frames (about 2,000 total): diversity across games
matters more than volume.

Tournament streams hold several games in one YouTube upload; each game is sampled only
inside its own `gameStart`..`gameEnd`. The train/valid split is decided **per upload**:
frames from one stream share a camera and venue, and letting them straddle the split
makes validation scores lie. For the same reason, a held-out id excludes its whole upload.

```bash
# See what it would sample (no video access)
node cv/sample_frames.mjs --dry-run --exclude cv/heldout.txt

# Extract. YouTube currently asks this machine to sign in, so pass your browser's cookies.
node cv/sample_frames.mjs --exclude cv/heldout.txt --cookies-from-browser chrome
```

- `cv/heldout.txt`: your Phase 0 test games, one YouTube id or video doc id per line.
  They must never appear in training data.
- Default mode **streams**: ffmpeg seeks inside the remote 1080p file, so a game's
  frames cost a few MB instead of a multi-GB download. `--mode download` keeps full
  files in `cv/data/videos/`, which later phases need anyway. Any `{youtubeId}.mp4`
  already in that folder is used first. Some uploads refuse direct reads (HTTP 403);
  those are downloaded automatically instead.
- `--only ID,ID` re-runs just those uploads and merges the result into the existing
  plan and manifest, so it's the way to retry failures.
- Members-only or deleted uploads are skipped and listed in `failures.json`. Members-only
  videos work if the Chrome account you pass has that channel membership.
- Needs a current yt-dlp (`brew install yt-dlp deno`, or `YTDLP_PATH=...`). YouTube
  breaks old builds within weeks, so the bundled `./yt-dlp` is only a fallback.
- Output goes to `cv/data/sample/` (gitignored). Re-runs skip frames already on disk;
  `--seed 2` draws a fresh set for a second labeling round.

### 2. Upload to Roboflow

Create an **Object Detection** project with the classes from [LABELING.md](LABELING.md),
in that order. Then:

```bash
python3 -m venv cv/.venv && cv/.venv/bin/pip install -r cv/requirements.txt
ROBOFLOW_API_KEY=... cv/.venv/bin/python cv/upload_roboflow.py \
  --workspace <ws> --project quadball-detector --limit 20   # trial run, then drop --limit
```

Every image carries `video:<id>` and `reason:<why>` tags plus the timestamp as
metadata. Note that on Roboflow's free plan, projects and their images are public.

### 3. Label

Follow [LABELING.md](LABELING.md). Hand-label ~300 frames, train a quick Roboflow model,
turn on Label Assist with it, then correct your way through the rest.

### 4. Train (next step, on the GPU box)

Generate a dataset version in Roboflow with **no augmentation** and images resized to
fit 1280 px (small balls vanish at 640), export as COCO, and train RF-DETR locally.
The training script lands in this folder once there's a labeled set to run it on.

### Done when
On the validation videos: player recall ≥ 0.95, hoop recall ≥ 0.95, and quadball /
dodgeball recall measured and reported per ball size, since those numbers decide how
Phase 3 detects goals.
