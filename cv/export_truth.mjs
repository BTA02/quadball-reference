// export_truth.mjs — turn tagged games into answer keys for cv/score.py.
//
//   node cv/export_truth.mjs            every game
//   node cv/export_truth.mjs --only ID  one game (a videos/{id} doc id)
//
// Read-only. Writes cv/data/truth/{videoId}.json and index.json (gitignored). The format is
// described in cv/FORMAT.md. Players appear as ids and jersey numbers, never names.

import fs from 'fs';
import path from 'path';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { getDb } from '../scripts/agent-extractor/firebaseClient.mjs';
import { REPO_ROOT } from '../scripts/agent-extractor/video.mjs';

const OUT = path.join(REPO_ROOT, 'cv', 'data', 'truth');
const CLOCK = new Set(['gameStart', 'gamePause', 'gameEnd']);
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

const db = getDb();
const docs = async (...at) => (await getDocs(collection(db, ...at))).docs.map((d) => ({ id: d.id, ...d.data() }));
const aggregated = async (name) => (await getDoc(doc(db, 'aggregated', name))).data().data;

const [videos, games, gameEvents, rosters] = await Promise.all([aggregated('videos'), aggregated('games'), docs('gameEvents'), docs('rosters')]);
const eventsOf = new Map(gameEvents.map((g) => [g.id, g.events ?? []]));
const gameOf = new Map(games.map((g) => [g.id, g]));
const heldout = new Set(fs.readFileSync(path.join(REPO_ROOT, 'cv', 'heldout.txt'), 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean));

const rosterCache = new Map();
/**
 * playerId -> jersey number, from whichever of the team's rosters best covers who played.
 * Many games carry a seasonId that no longer exists, so the season can't be trusted to pick it.
 */
async function numbers(teamId, seasonId, used) {
  if (!rosterCache.has(teamId)) {
    rosterCache.set(teamId, Promise.all(rosters.filter((r) => r.teamId === teamId).map(async (r) => ({
      seasonId: r.seasonId,
      players: new Map((await docs('rosters', r.id, 'players')).map((p) => [p.playerId ?? p.id, String(p.number ?? '').trim()])),
    }))));
  }
  const score = (r) => [...used].filter((p) => r.players.has(p)).length + (r.seasonId === seasonId ? 0.5 : 0);
  return (await rosterCache.get(teamId)).filter((r) => r.players.size).sort((a, b) => score(b) - score(a))[0]?.players ?? new Map();
}

// One held-out game holds out its whole upload: the other games share its camera, venue and teams.
const youtubeId = (s) => (!s ? null : s.length === 11 ? s : s.match(/(?:v=|\/v\/|embed\/|youtu\.be\/|shorts\/)([\w-]{11})/)?.[1] ?? null);
const heldoutUploads = new Set(videos.filter((v) => [v.id, v.gameId, youtubeId(v.youtubeId)].some((id) => heldout.has(id))).map((v) => youtubeId(v.youtubeId)));
const round = (n) => Math.round(n * 10) / 10;

/** Replays one side's subs and reports whether they describe a possible game. */
function checkSubs(subs, from, to) {
  const on = new Map();   // player -> position
  let contradictions = 0, time = 0, right = 0, last = from;
  const advance = (t) => {
    const span = Math.max(0, Math.min(t, to) - last);
    const field = [...on.values()].filter((p) => p !== 'seeker').length;
    time += span; if (field === 6) right += span;
    last = Math.max(last, Math.min(t, to));
  };
  for (const e of subs) {
    advance(e.t);
    if (e.type === 'sub_in') { if (on.has(e.player)) contradictions++; on.set(e.player, e.position); }
    else if (!on.delete(e.player)) contradictions++;
  }
  advance(to);
  return { contradictions, sixOnPitch: time ? Math.round((right / time) * 100) / 100 : 0 };
}

fs.mkdirSync(OUT, { recursive: true });
const index = [];
for (const v of videos) {
  if (only && v.id !== only) continue;
  const game = gameOf.get(v.gameId), yt = youtubeId(v.youtubeId);
  if (!game || !yt) continue;
  const raw = (eventsOf.get(v.gameId) ?? []).filter((e) => e.status !== 'rejected' && Number.isFinite(e.videoTime) && (!e.videoId || e.videoId === v.id));
  if (!raw.length) continue;

  const side = (teamId) => (teamId === game.homeTeamId ? 'home' : teamId === game.awayTeamId ? 'away' : null);
  // At one instant, whoever leaves goes before whoever arrives.
  const order = { sub_out: 0, sub_in: 1 };
  const events = raw.map((e) => ({
    id: e.id, type: e.type, t: round(e.videoTime), team: side(e.teamId), player: e.playerId || null,
    ...(e.position ? { position: e.position } : {}), ...(e.color ? { color: e.color } : {}), ...(e.relatedEventId ? { related: e.relatedEventId } : {}),
  })).sort((a, b) => a.t - b.t || (order[a.type] ?? 2) - (order[b.type] ?? 2));

  const at = (type) => events.filter((e) => e.type === type).map((e) => e.t);
  const starts = at('gameStart'), ends = at('gameEnd');
  const from = starts.length ? Math.min(...starts) : events[0].t, to = ends.length ? Math.max(...ends) : events.at(-1).t;

  const teams = {};
  for (const s of ['home', 'away']) {
    const id = game[`${s}TeamId`], completion = game[`${s}Completion`] ?? (game.isVerified ? 'complete' : 'none');
    const subs = events.filter((e) => e.team === s && (e.type === 'sub_in' || e.type === 'sub_out') && e.player);
    const used = new Set(subs.map((e) => e.player));
    const roster = await numbers(id, game.seasonId, used);
    const numbered = [...used].filter((p) => roster.get(p)).length;
    const { contradictions, sixOnPitch } = checkSubs(subs, from, to);
    teams[s] = {
      id,
      completion,
      // Only a side somebody finished, whose subs add up, can mark a tracker wrong.
      subsTrusted: completion === 'complete' && subs.length >= 12 && contradictions <= 2 && sixOnPitch >= 0.9,
      actionsTrusted: completion === 'complete' || completion === 'complete_no_subs',
      checks: { subs: subs.length, contradictions, sixOnPitch, playersUsed: used.size, playersWithNumber: numbered },
      roster: [...roster].map(([player, number]) => ({ player, number: number || null })),
    };
  }

  const truth = {
    version: 1, videoId: v.id, gameId: v.gameId, youtubeId: yt, title: v.title ?? '',
    heldout: heldoutUploads.has(yt),
    window: { from, to }, teams, events,
  };
  fs.writeFileSync(path.join(OUT, `${v.id}.json`), JSON.stringify(truth, null, 1));
  index.push({
    videoId: v.id, youtubeId: yt, title: truth.title, heldout: truth.heldout, minutes: Math.round((to - from) / 60), events: events.length,
    clock: events.some((e) => CLOCK.has(e.type)),
    ...Object.fromEntries(['home', 'away'].map((s) => [s, { subsTrusted: teams[s].subsTrusted, actionsTrusted: teams[s].actionsTrusted, completion: teams[s].completion, ...teams[s].checks }])),
  });
}
if (!only) fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));

const sides = index.flatMap((g) => [g.home, g.away]);
console.log(`${index.length} games written to ${path.relative(REPO_ROOT, OUT)}`);
console.log(`${sides.filter((s) => s.subsTrusted).length} team-games with trustworthy subs, in ${index.filter((g) => g.home.subsTrusted || g.away.subsTrusted).length} games (${index.filter((g) => g.home.subsTrusted && g.away.subsTrusted).length} with both teams)`);
process.exit(0);
