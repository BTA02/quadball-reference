// Substitutions a tracker predicted (cv/FORMAT.md), turned into things to review on a game's page.
//
// A tracker can't always see a sub happen: the camera may be looking elsewhere. So besides its
// best guess `t`, each event can carry a `window` it must have happened in, a `confidence`, and
// `marker: true` when it knows something happened but not who. Nothing here is saved: the
// Auto-track panel offers each one as a draft (or a sub pin) for an admin to check.

export type Side = 'home' | 'away';
export interface PredictedSub {
  type: 'sub_in' | 'sub_out';
  t: number;                    // seconds into the upload
  team: Side;
  number?: string;
  playerId?: string;            // the site's own player id, when somebody already named them in the tracker
  position?: string;            // sub_in only: the position picked in the tracker
  starter?: boolean;            // on the field when the clock started, rather than a substitution
  pair?: string;                // shared by the two halves of one sub, when their times differ
  person?: string;              // the tracker's id for whoever it was; shared by all their events
  window?: [number, number];    // earliest and latest it can have happened, upload seconds
  marker?: boolean;
  confidence?: number;
}
export interface Predictions { videoId: string; source: string; subs: PredictedSub[]; lineup: number }
export interface RosterEntry { playerId: string; number: string }
interface Tagged { type: string | null; videoTime: number; teamId?: string | null; playerId?: string | null }

const POSITIONS = ['chaser', 'keeper', 'beater', 'seeker'];
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/**
 * A predictions file, in either of FORMAT.md's shapes. A clip file's times are seconds into the
 * clip, so it must also say where the clip starts in the upload (`clipStart`) and which video it
 * is (`videoId`): subs.py writes both when given --video-id and --clip-start.
 * `onfield` writes the same shape, already in upload seconds.
 * Throws with a reason a person can act on; returns null if it isn't a predictions file at all.
 */
export function parsePredictions(input: unknown): Predictions | null {
  let p: any = input;
  if (typeof input === 'string') { try { p = JSON.parse(input); } catch { return null; } }
  if (!p || typeof p !== 'object' || Array.isArray(p) || p.version !== 1 || !Array.isArray(p.events)) return null;
  if (typeof p.videoId !== 'string') throw new Error("This predictions file doesn't say which video it's for. Re-run subs.py with --video-id.");
  const clip = typeof p.clip === 'string';
  if (clip && !finite(p.clipStart)) throw new Error("This is a clip's predictions without its start time. Re-run subs.py with --clip-start.");
  const shift = clip ? p.clipStart : 0;
  let lineup = 0;
  const subs: PredictedSub[] = [];
  for (const e of p.events) {
    if ((e?.type !== 'sub_in' && e?.type !== 'sub_out') || !finite(e.t) || (e.team !== 'home' && e.team !== 'away')) continue;
    // In a clip, sub_ins at its very start are who was already on, not substitutions.
    if (clip && e.type === 'sub_in' && e.t <= 0) { lineup++; continue; }
    const w = Array.isArray(e.window) && e.window.length === 2 && e.window.every(finite) && e.window[0] <= e.window[1]
      ? [e.window[0] + shift, e.window[1] + shift] as [number, number] : undefined;
    subs.push({
      type: e.type, t: e.t + shift, team: e.team,
      ...(e.number != null && String(e.number).trim() ? { number: String(e.number).trim() } : {}),
      ...(typeof e.person === 'string' ? { person: e.person } : {}),
      ...(typeof e.playerId === 'string' && e.playerId ? { playerId: e.playerId } : {}),
      ...(e.type === 'sub_in' && POSITIONS.includes(e.position) ? { position: e.position } : {}),
      ...(e.starter === true ? { starter: true } : {}),
      ...(typeof e.pair === 'string' ? { pair: e.pair } : {}),
      ...(w ? { window: w } : {}),
      ...(e.marker ? { marker: true } : {}),
      ...(finite(e.confidence) ? { confidence: Math.max(0, Math.min(1, e.confidence)) } : {}),
    });
  }
  subs.sort((a, b) => a.t - b.t || (a.type === b.type ? 0 : a.type === 'sub_out' ? -1 : 1));   // stable: file order within a moment
  return { videoId: p.videoId, source: p.source === 'onfield' ? 'onfield' : 'auto-track', subs, lineup };
}

const norm = (n: string) => n.trim().replace(/^0+(?=\d)/, '');

/** The roster player wearing this number, if exactly one does. */
export function playerFor(number: string | undefined, roster: RosterEntry[]): string | null {
  if (!number) return null;
  const hits = roster.filter(r => r.number && norm(r.number) === norm(number));
  return hits.length === 1 ? hits[0].playerId : null;
}

/** Who a prediction says it was: a player picked in the tracker, else whoever wears the number it read. */
export const predictedPlayer = (e: PredictedSub, roster: RosterEntry[]): string | null =>
  e.playerId && roster.some(r => r.playerId === e.playerId) ? e.playerId : playerFor(e.number, roster);

/** Seconds of slack around a sub's window: tags can lag what the camera shows. */
export const SLACK = 15;

/**
 * Which predicted subs a saved event or draft already accounts for. One tag covers at most one
 * prediction (a sub can't be tagged once and count twice): same kind, same team, inside the
 * window (plus slack), not a different named player. Closest pairs first, and a tag naming the
 * same player as the prediction before one that names nobody.
 */
export function coveredBy<T extends Tagged>(subs: PredictedSub[], tagged: T[], teamId: (e: PredictedSub) => string,
  playerId: (e: PredictedSub) => string | null): Set<PredictedSub> {
  const pairs: [number, number, PredictedSub, T][] = [];
  for (const e of subs) {
    const [lo, hi] = e.window ?? [e.t, e.t], p = playerId(e), team = teamId(e);
    for (const x of tagged) {
      if (x.type !== e.type || x.teamId !== team || x.videoTime < lo - SLACK || x.videoTime > hi + SLACK) continue;
      if (p && x.playerId && x.playerId !== p) continue;
      pairs.push([p && x.playerId === p ? 0 : 1, Math.abs(x.videoTime - e.t), e, x]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const done = new Set<PredictedSub>(), used = new Set<T>();
  for (const [, , e, x] of pairs) {
    if (done.has(e) || used.has(x)) continue;
    done.add(e); used.add(x);
  }
  return done;
}

/** Where to start watching to see this sub happen: a little before the earliest it could have. */
export const watchFrom = (e: PredictedSub) => Math.max(0, (e.window?.[0] ?? e.t) - 3);
