// sample_frames.mjs — Phase 1: pick and extract frames to label for the object detector.
//
// Frames are chosen from the crowd-tagged events already in Firestore, so the set is
// rich in the moments that matter (balls near hoops, flag runner on pitch) instead of
// being mostly stoppages. Diversity across games beats volume within one, so every
// game contributes a small, capped number of frames.
//
// A "game" is one videos/{id} doc. Tournament streams hold several games in one
// YouTube upload; each game is sampled inside its own gameStart..gameEnd, and all of
// an upload's frames stay on the same side of the train/valid split.
//
//   node cv/sample_frames.mjs --dry-run                  # plan only, no video access
//   node cv/sample_frames.mjs --cookies-from-browser chrome
//
// Output (default cv/data/sample, gitignored):
//   images/{train,valid}/{youtubeId}_{ms}.jpg   split is per upload, never per frame
//   manifest.csv                                one row per extracted frame
//   plan.json                                   every frame that was planned
//
// Re-running is safe: frames already on disk are skipped.

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { collection, getDocs } from 'firebase/firestore';
import { getDb } from '../scripts/agent-extractor/firebaseClient.mjs';
import { ffmpegBin, REPO_ROOT } from '../scripts/agent-extractor/video.mjs';

// ── CLI ──────────────────────────────────────────────────────────────────────

function parseArgs(argv) {
  const opts = {
    out: path.join(REPO_ROOT, 'cv', 'data', 'sample'),
    videoDir: path.join(REPO_ROOT, 'cv', 'data', 'videos'),
    perGame: 14,
    maxGames: Infinity,
    minEvents: 20,
    validFrac: 0.15,
    minGap: 4,
    seed: 1,
    concurrency: 3,
    mode: 'stream',
    exclude: null,
    only: null,
    cookiesFromBrowser: null,
    dryRun: false,
  };
  const num = (v) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`not a number: ${v}`); return n; };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case '--out': opts.out = path.resolve(next()); break;
      case '--video-dir': opts.videoDir = path.resolve(next()); break;
      case '--per-game': opts.perGame = num(next()); break;
      case '--max-games': opts.maxGames = num(next()); break;
      case '--min-events': opts.minEvents = num(next()); break;
      case '--valid-frac': opts.validFrac = num(next()); break;
      case '--min-gap': opts.minGap = num(next()); break;
      case '--seed': opts.seed = num(next()); break;
      case '--concurrency': opts.concurrency = num(next()); break;
      case '--mode': opts.mode = next(); break;
      case '--exclude': opts.exclude = path.resolve(next()); break;
      case '--only': opts.only = next().split(',').map((s) => s.trim()).filter(Boolean); break;
      case '--cookies-from-browser': opts.cookiesFromBrowser = next(); break;
      case '--dry-run': opts.dryRun = true; break;
      case '-h': case '--help':
        console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(0, 17).join('\n'));
        console.log(`
Options:
  --per-game N               frames per game (default 14)
  --max-games N              cap on games used (default all)
  --min-events N             games with fewer tagged events only qualify if they have
                             gameStart + gameEnd, and then get uniform frames only (default 20)
  --exclude FILE             ids to hold out (one per line, # comments) — your Phase 0 test set.
                             A YouTube id or a video doc id; either excludes the whole upload,
                             since games in one stream share camera, venue and often teams
  --only ID,ID               restrict to these youtube ids
  --valid-frac F             fraction of uploads in the validation split (default 0.15)
  --min-gap S                minimum seconds between frames of one upload (default 4)
  --mode stream|download     seek the YouTube stream directly (default) or download 1080p files first
  --video-dir DIR            local {youtubeId}.mp4 files here are always used first
  --cookies-from-browser B   passed to yt-dlp (chrome, safari, firefox…) when YouTube asks for sign-in
  --concurrency N            uploads processed in parallel (default 3)
  --seed N                   change to draw a different sample (default 1)
  --dry-run                  write plan.json only`);
        process.exit(0);
      default: throw new Error(`unknown option ${a} (see --help)`);
    }
  }
  if (!['stream', 'download'].includes(opts.mode)) throw new Error('--mode must be stream or download');
  return opts;
}

// ── Deterministic randomness ─────────────────────────────────────────────────

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Frame planning ───────────────────────────────────────────────────────────

// Where to look relative to a tagged event. Crowd tags land a beat after the action,
// so most windows reach back. `share` is the fraction of a game's budget.
const ANCHORS = {
  goal:           { share: 0.35, window: [-2.5, -0.3] },  // ball approaching / through a hoop
  shot:           { share: 0.10, window: [-2.0, 0.0] },
  turnover:       { share: 0.10, window: [-2.0, 1.0] },
  control_change: { share: 0.10, window: [-2.0, 1.0] },   // beaters fighting over dodgeballs
};
// The flag runner and seekers are rare in the footage, so every catch is sampled.
const FLAG_CATCH_OFFSETS = [-20, -2, -0.5];

function planGame(game, events, opts) {
  const rand = rng(opts.seed * 1000003 + hashStr(game.id));
  const live = events.filter((e) => e.status !== 'rejected' && Number.isFinite(e.videoTime));
  if (!live.length) return [];

  const starts = live.filter((e) => e.type === 'gameStart').map((e) => e.videoTime);
  const ends = live.filter((e) => e.type === 'gameEnd').map((e) => e.videoTime);
  const times = live.map((e) => e.videoTime);
  const spanStart = Math.max(0, starts.length ? Math.min(...starts) : Math.min(...times) - 30);
  const spanEnd = ends.length ? Math.max(...ends) : Math.max(...times) + 10;
  if (spanEnd - spanStart < 60) return [];

  const chosen = [];
  const fits = (t) => t >= spanStart && t <= spanEnd && chosen.every((c) => Math.abs(c.videoTime - t) >= opts.minGap);
  const take = (t, reason, eventId) => {
    t = Math.round(t * 1000) / 1000;
    if (chosen.length >= opts.perGame || !fits(t)) return false;
    chosen.push({ videoTime: t, reason, sourceEventId: eventId ?? null });
    return true;
  };

  for (const e of live.filter((x) => x.type === 'flag_catch')) {
    for (const off of FLAG_CATCH_OFFSETS) take(e.videoTime + off, 'flag_catch', e.id);
  }

  for (const [type, { share, window: [lo, hi] }] of Object.entries(ANCHORS)) {
    const quota = Math.round(opts.perGame * share);
    let got = 0;
    for (const e of shuffle(live.filter((x) => x.type === type), rand)) {
      if (got >= quota) break;
      if (take(e.videoTime + lo + rand() * (hi - lo), type, e.id)) got++;
    }
  }

  // Whatever budget is left goes to uniform frames: ordinary play, stoppages, subs.
  for (let tries = 0; chosen.length < opts.perGame && tries < 200; tries++) {
    take(spanStart + rand() * (spanEnd - spanStart), 'uniform', null);
  }

  return chosen.sort((a, b) => a.videoTime - b.videoTime);
}

function splitFor(youtubeId, opts) {
  return (hashStr(`split:${youtubeId}`) % 10000) / 10000 < opts.validFrac ? 'valid' : 'train';
}

// ── Video access ─────────────────────────────────────────────────────────────

function ytDlpBin() {
  if (process.env.YTDLP_PATH) return process.env.YTDLP_PATH;
  // Prefer a package-manager install: YouTube breaks old yt-dlp builds within weeks,
  // and the repo's bundled binary is not updated automatically.
  for (const p of ['/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp', '/usr/bin/yt-dlp']) {
    if (fs.existsSync(p)) return p;
  }
  const repoBin = path.join(REPO_ROOT, 'yt-dlp');
  return fs.existsSync(repoBin) ? repoBin : 'yt-dlp';
}

// Video-only is fine: we only need frames. mp4 first so ffmpeg seeks cheaply.
const FORMAT = 'bv*[height<=1080][ext=mp4]/bv*[height<=1080]/b[height<=1080]';

function exec(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args);
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('close', (code) => code === 0
      ? resolve(stdout)
      : reject(new Error(`${path.basename(cmd)} exited ${code}: ${stderr.trim().split('\n').slice(-2).join(' | ')}`)));
  });
}

function ytArgs(opts) {
  return opts.cookiesFromBrowser ? ['--cookies-from-browser', opts.cookiesFromBrowser] : [];
}

function localVideo(youtubeId, opts) {
  if (!fs.existsSync(opts.videoDir)) return null;
  const hit = fs.readdirSync(opts.videoDir).find((f) => f.startsWith(`${youtubeId}.`) && !f.endsWith('.part'));
  return hit ? path.join(opts.videoDir, hit) : null;
}

async function resolveSource(youtubeId, opts) {
  const local = localVideo(youtubeId, opts);
  if (local) return { input: local, kind: 'local' };
  const url = `https://www.youtube.com/watch?v=${youtubeId}`;
  if (opts.mode === 'download') {
    fs.mkdirSync(opts.videoDir, { recursive: true });
    await exec(ytDlpBin(), [...ytArgs(opts), '-f', FORMAT, '--no-playlist',
      '-o', path.join(opts.videoDir, `${youtubeId}.%(ext)s`), url]);
    const file = localVideo(youtubeId, opts);
    if (!file) throw new Error('yt-dlp finished but no file appeared');
    return { input: file, kind: 'download' };
  }
  // Stream mode: ffmpeg seeks inside the remote file with range requests, so a
  // 14-frame sample of a 90-minute game costs megabytes instead of gigabytes.
  const out = await exec(ytDlpBin(), [...ytArgs(opts), '-f', FORMAT, '--no-playlist', '-g', url]);
  const streamUrl = out.trim().split('\n')[0];
  if (!/^https?:/.test(streamUrl)) throw new Error(`yt-dlp returned no stream URL: ${out.slice(0, 200)}`);
  return { input: streamUrl, kind: 'stream' };
}

async function extractFrame(input, t, file) {
  const tmp = `${file}.tmp.jpg`;
  await exec(ffmpegBin(), ['-v', 'error', '-ss', String(t), '-i', input,
    '-frames:v', '1', '-q:v', '2', '-y', tmp]);
  if (!fs.existsSync(tmp) || fs.statSync(tmp).size === 0) throw new Error(`no frame at ${t}s`);
  fs.renameSync(tmp, file);
}

async function mapLimit(items, limit, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

// ── Main ─────────────────────────────────────────────────────────────────────

function readIdList(file) {
  return new Set(fs.readFileSync(file, 'utf8').split('\n')
    .map((l) => l.replace(/#.*/, '').trim()).filter(Boolean));
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const opts = parseArgs(process.argv);
  const excluded = opts.exclude ? readIdList(opts.exclude) : new Set();

  console.log('[firestore] loading videos and events…');
  const db = getDb();
  const [videoSnap, eventSnap] = await Promise.all([
    getDocs(collection(db, 'videos')),
    getDocs(collection(db, 'gameEvents')),
  ]);
  const eventsByVideo = new Map();
  for (const d of eventSnap.docs) {
    for (const e of d.data().events || []) {
      if (!eventsByVideo.has(e.videoId)) eventsByVideo.set(e.videoId, []);
      eventsByVideo.get(e.videoId).push(e);
    }
  }

  const games = videoSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((g) => g.youtubeId);
  const heldOutUploads = new Set(games
    .filter((g) => excluded.has(g.youtubeId) || excluded.has(g.id))
    .map((g) => g.youtubeId));

  // A game qualifies on its tags, or on start/end markers alone: a game that's only
  // been segmented still has perfectly good footage for uniform frames.
  const qualifies = (g) => {
    const evs = eventsByVideo.get(g.id) || [];
    return evs.length >= opts.minEvents ||
      (evs.some((e) => e.type === 'gameStart') && evs.some((e) => e.type === 'gameEnd'));
  };

  const rand = rng(opts.seed);
  const chosenGames = shuffle(games
    .filter((g) => !heldOutUploads.has(g.youtubeId))
    .filter((g) => !opts.only || opts.only.includes(g.youtubeId))
    .filter(qualifies), rand).slice(0, opts.maxGames);

  const plan = [];
  for (const g of chosenGames) {
    const split = splitFor(g.youtubeId, opts);
    for (const f of planGame(g, eventsByVideo.get(g.id) || [], opts)) {
      // Games in one upload shouldn't overlap, but a game recorded twice would.
      const clash = plan.some((p) => p.youtubeId === g.youtubeId && Math.abs(p.videoTime - f.videoTime) < opts.minGap);
      if (clash) continue;
      const file = path.join('images', split, `${g.youtubeId}_${Math.round(f.videoTime * 1000)}.jpg`);
      plan.push({ file, split, youtubeId: g.youtubeId, videoId: g.id, gameId: g.gameId, title: g.title || '', ...f });
    }
  }
  const uploads = new Set(plan.map((p) => p.youtubeId));

  // --only tops up an existing sample instead of replacing it: keep the other
  // uploads' planned frames so the manifest still covers the whole set.
  fs.mkdirSync(opts.out, { recursive: true });
  const planPath = path.join(opts.out, 'plan.json');
  const fullPlan = opts.only && fs.existsSync(planPath)
    ? JSON.parse(fs.readFileSync(planPath, 'utf8')).filter((p) => !opts.only.includes(p.youtubeId)).concat(plan)
    : plan;
  fs.writeFileSync(planPath, JSON.stringify(fullPlan, null, 2));
  const tally = (key) => plan.reduce((m, p) => ({ ...m, [p[key]]: (m[p[key]] || 0) + 1 }), {});
  console.log(`[plan] ${plan.length} frames from ${new Set(plan.map((p) => p.videoId)).size} games in ${uploads.size} uploads (${heldOutUploads.size} uploads held out)`);
  console.log('[plan] by reason:', tally('reason'));
  console.log('[plan] by split: ', tally('split'));
  if (opts.dryRun) return;

  const byUpload = new Map();
  for (const p of plan) {
    if (!byUpload.has(p.youtubeId)) byUpload.set(p.youtubeId, []);
    byUpload.get(p.youtubeId).push(p);
  }

  const failures = [];
  let done = 0;
  await mapLimit([...byUpload.entries()], opts.concurrency, async ([youtubeId, frames]) => {
    const todo = frames.filter((f) => !fs.existsSync(path.join(opts.out, f.file)));
    let extracted = 0;
    if (todo.length) {
      let source;
      try {
        source = await resolveSource(youtubeId, opts);
      } catch (err) {
        failures.push({ youtubeId, error: err.message });
        console.warn(`[skip] ${youtubeId}: ${err.message}`);
        return;
      }
      for (const f of todo) {
        const abs = path.join(opts.out, f.file);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        try {
          await extractFrame(source.input, f.videoTime, abs);
          extracted++;
        } catch (err) {
          // Some uploads refuse direct range reads (403) that yt-dlp's own downloader
          // gets through; fetch the file once and carry on from disk.
          if (source.kind === 'stream' && /403|Error opening input/.test(err.message)) {
            console.warn(`[fallback] ${youtubeId}: stream refused, downloading`);
            try {
              source = await resolveSource(youtubeId, { ...opts, mode: 'download' });
              await extractFrame(source.input, f.videoTime, abs);
              extracted++;
              continue;
            } catch (err2) {
              err = err2;
            }
          }
          failures.push({ youtubeId, videoTime: f.videoTime, error: err.message });
        }
      }
    }
    done++;
    console.log(`[${done}/${byUpload.size}] ${youtubeId} ${frames.length - todo.length} cached, ${extracted}/${todo.length} extracted`);
  });

  const cols = ['file', 'split', 'youtubeId', 'videoId', 'gameId', 'title', 'videoTime', 'reason', 'sourceEventId'];
  const rows = fullPlan.filter((p) => fs.existsSync(path.join(opts.out, p.file)));
  fs.writeFileSync(path.join(opts.out, 'manifest.csv'),
    [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n');
  console.log(`[done] ${rows.length}/${fullPlan.length} frames on disk → ${path.join(opts.out, 'manifest.csv')}`);
  if (failures.length) {
    fs.writeFileSync(path.join(opts.out, 'failures.json'), JSON.stringify(failures, null, 2));
    console.warn(`[done] ${failures.length} failures → failures.json` +
      (failures.some((f) => /not a bot|Sign in/i.test(f.error)) ? '  (YouTube wants sign-in: add --cookies-from-browser chrome)' : ''));
  }
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
