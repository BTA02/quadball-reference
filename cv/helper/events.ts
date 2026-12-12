/** Turns a whole game's scoreboard into events. */
import { difference, type Frame, type Gray } from './image';
import type { Reader } from './ocr';
import { cut, findScoreboard, findText, readScore, type Scoreboard, type Slot, type Timed } from './scoreboard';
import { frameAt, frames, type VideoInfo } from './video';

export type Side = 0 | 1;
export interface FoundEvent {
  type: 'goal' | 'flag_catch' | 'gameStart' | 'gamePause'; t: number; side: Side | null;
  /** For a flag catch: 35 now, 30 under the older rules. */
  points?: number;
  /** The board after this event. */
  score?: [number, number];
  /** Several goals went up at once: the operator was catching up, so the real moment is earlier. */
  late?: boolean;
}
export interface ScoreboardResult { labels: [string, string]; final: [number, number]; events: FoundEvent[] }

const FPS = 2;
const STEP = 5, MAX = 400;

/** What it costs to believe the score moved this much between two looks at it. */
function moveCost(delta: number): number {
  if (delta === 0) return 0;
  if (delta === 10) return 3;
  if (delta === 30 || delta === 35) return 6;
  if (delta === 20 || delta === 40 || delta === 45) return 10;   // two things during a replay or a dropout
  if (delta === -10) return 16;                                  // the operator taking a goal back
  return 60;
}
const MOVES = Array.from({ length: (2 * MAX) / STEP + 1 }, (_, i) => i * STEP - MAX).map(d => [d, moveCost(d)] as const);

/** A misread usually loses a digit: "110" as "10". That is weak evidence against 110. */
const readCost = (truth: number, read: number | null) =>
  // A lone 0 is as likely to be the next game's empty board, so it can't favour one score over another.
  read === 0 && truth > 0 ? 0.4 : read === null || read === truth ? 0 : String(truth).startsWith(String(read)) || String(truth).endsWith(String(read)) ? 0.25 : 1;

/**
 * The likeliest true score at every moment, given reads that are sometimes wrong (Viterbi).
 * One frame's misread never survives; a real goal does, because every later read agrees.
 */
export function smoothScore(reads: (number | null)[]): number[] {
  const n = MAX / STEP + 1;
  let cost = Array.from({ length: n }, (_, i) => readCost(i * STEP, reads[0]) + (i ? 1 : 0));
  const from: Int16Array[] = [];
  for (const read of reads) {
    const next = new Array<number>(n).fill(Infinity), back = new Int16Array(n);
    for (let j = 0; j < n; j++) {
      for (const [delta, price] of MOVES) {
        const i = j - delta / STEP;
        if (i < 0 || i >= n) continue;
        if (cost[i] + price < next[j]) { next[j] = cost[i] + price; back[j] = i; }
      }
      next[j] += readCost(j * STEP, read);
    }
    cost = next; from.push(back);
  }
  let state = cost.indexOf(Math.min(...cost));
  const path = new Array<number>(reads.length);
  for (let k = reads.length - 1; k >= 0; k--) { path[k] = state * STEP; state = from[k][state]; }
  return path;
}

const DELAY = 5;    // seconds between a goal and the operator putting it up, measured on tagged games
const BURST = 12;   // seconds; nobody scores, resets and scores again this fast

export function scoringEvents(times: number[], scores: [number[], number[]]): FoundEvent[] {
  const events: FoundEvent[] = [];
  for (const side of [0, 1] as const) {
    const s = scores[side];
    for (let i = 1; i < s.length; i++) {
      if (s[i] === s[i - 1]) continue;
      // Operators click "+10" over and over, so add up everything that happens in one go.
      const first = i, before = s[i - 1];
      for (let last = i; i + 1 < s.length && times[i + 1] - times[last] <= BURST; i++) if (s[i + 1] !== s[i]) last = i + 1;
      let delta = s[i] - before;
      const t = Math.max(times[0], times[first] - DELAY), score: [number, number] = [scores[0][i], scores[1][i]];
      for (; delta <= -10; delta += 10) {
        const undone = events.map(e => e.type === 'goal' && e.side === side).lastIndexOf(true);
        if (undone >= 0) events.splice(undone, 1);
      }
      // 35 points for the flag now, 30 under the older rules.
      const flag = delta % 10 === 5 && delta >= 35 ? 35 : delta >= 30 ? 30 : 0;
      if (flag) { events.push({ type: 'flag_catch', t, side, score, points: flag }); delta -= flag; }
      const goals = Math.floor(delta / 10);
      for (let k = 0; k < goals; k++) events.push({ type: 'goal', t, side, score, ...(goals > 1 || flag ? { late: true } : {}) });
    }
  }
  return events.sort((a, b) => a.t - b.t);
}

/**
 * The flag is caught once a game, and never in the first phase. Thirty points at any other
 * time is an operator catching up on three goals.
 */
export function settleFlag(events: FoundEvent[]): FoundEvent[] {
  const FIRST_PHASE = 17 * 60;   // older rules released the flag runner at 17 or 18 minutes
  const played = (t: number) => {
    let total = 0, since: number | null = null;
    for (const e of events) {
      if (e.t > t) break;
      if (e.type === 'gameStart') since ??= e.t;
      if (e.type === 'gamePause' && since !== null) { total += e.t - since; since = null; }
    }
    return total + (since === null ? 0 : t - since);
  };
  const clocked = events.some(e => e.type === 'gameStart');
  const possible = events.filter(e => e.type === 'flag_catch' && (!clocked || played(e.t) > FIRST_PHASE * 0.8));
  // Only a catch can be worth 35. Goals might add up to 30, and then the later one is likelier.
  const real = possible.find(e => e.points === 35) ?? possible.at(-1);
  return events.flatMap(e => (e.type !== 'flag_catch' || e === real ? [e] : Array.from({ length: 3 }, () => ({ ...e, type: 'goal' as const, late: true }))));
}

const STOPPED = 8;   // seconds without a tick; shorter gaps are the odd unreadable frame

/** The clock showing one time for a while. `value` is what it read, in seconds. */
export interface Still { from: number; to: number; value: number | null }

/**
 * Stretches of play, from the times the clock stood still.
 *
 * Operators often forget to restart the clock and then jump it forward to catch up. The size
 * of the jump says how long play had really been going, so it's used to put the start back
 * where it belongs.
 */
export function clockEvents(stills: Still[], first: number, last: number): FoundEvent[] {
  const CORRECTION = 20;   // seconds; a smaller jump with no ticking is the operator tidying up
  // The same time before and after means the picture flickered and the clock never moved.
  const merged: Still[] = [];
  for (const s of stills) {
    const before = merged.at(-1);
    if (before && before.value !== null && before.value === s.value) before.to = s.to; else merged.push({ ...s });
  }
  const runs: [number, number][] = [];
  for (let i = 0; i <= merged.length; i++) {
    const a = merged[i - 1], b = merged[i];
    let start = a ? a.to : first;
    const end = b ? b.from : last, ticked = end - start;
    const moved = a && b && a.value !== null && b.value !== null ? Math.abs(b.value - a.value) : null;
    if (ticked < 3 && (moved === null || moved < CORRECTION)) continue;
    if (a && moved !== null && moved > ticked + 3) start = Math.max(a.from, end - moved);
    runs.push([start, end]);
  }
  return runs.flatMap(([a, b], i): FoundEvent[] => [
    { type: 'gameStart', t: a, side: null },
    // Still running when the video stops: there was no pause to report.
    ...(i === runs.length - 1 && b === last ? [] : [{ type: 'gamePause' as const, t: b, side: null }]),
  ]);
}

/** Finds the still stretches, reading the clock a few times in each and going with the majority. */
async function clockStills(reader: Reader, times: number[], faces: (Gray | null)[]): Promise<Still[]> {
  const stills: Still[] = [];
  let span: number[] = [];
  const close = async () => {
    if (span.length < 2 || times[span.at(-1)!] - times[span[0]] < STOPPED) return;
    const votes = new Map<number, number>(), looks = Math.min(9, span.length);
    for (let k = 0; k < looks; k++) {
      const value = clockValue((await reader.line(faces[span[Math.floor(((k + 0.5) / looks) * span.length)]]!)).text);
      if (value !== null) votes.set(value, (votes.get(value) ?? 0) + 1);
    }
    const top = [...votes].sort((a, b) => b[1] - a[1])[0];
    stills.push({ from: times[span[0]], to: times[span.at(-1)!], value: top && top[1] >= 2 ? top[0] : null });
  };
  for (let i = 0; i < times.length; i++) {
    const face = faces[i];
    if (!face) continue;
    if (span.length && !same(faces[span.at(-1)!]!, face)) { await close(); span = []; }
    span.push(i);
  }
  await close();
  return stills;
}

function clockValue(text: string): number | null {
  const digits = text.replace(/[OoQD]/g, '0').replace(/[Il|]/g, '1').replace(/[Ss]/g, '5').replace(/\D/g, '');
  if (digits.length < 3 || digits.length > 4) return null;
  const seconds = Number(digits.slice(-2));
  return seconds < 60 ? Number(digits.slice(0, -2)) * 60 + seconds : null;
}

export async function readGame(reader: Reader, file: string, info: VideoInfo, from: number, to: number, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<ScoreboardResult | null> {
  const looks = 24, samples: Timed[] = [];
  for (let i = 0; i < looks; i++) {
    signal?.throwIfAborted();
    const t = from + ((i + 0.5) / looks) * (to - from);
    samples.push({ t, frame: await frameAt(file, t, info) });
  }
  const board = await findScoreboard(reader, samples);
  if (!board) return null;

  // Decode only the strip of picture the scoreboard is in.
  const boxes = [...board.scores, ...(board.clock ? [board.clock] : [])];
  const top = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.y - b.h)))) & ~1;
  const bottom = Math.min(info.height, Math.ceil(Math.max(...boxes.map(b => b.y + b.h * 2))));
  const crop = { x: 0, y: top, w: info.width, h: (bottom - top) & ~1 };
  const shift = (s: Slot): Slot => ({ ...s, y: s.y - top });
  const strip: Scoreboard = { ...board, scores: [shift(board.scores[0]), shift(board.scores[1])], clock: board.clock && shift(board.clock) };

  const times: number[] = [], reads: [(number | null)[], (number | null)[]] = [[], []], faces: (Gray | null)[] = [];
  const last: { text: Gray; value: number | null }[] = [];
  for await (const { t, frame } of frames(file, { from, to, fps: FPS, width: info.width, height: info.height, crop, signal })) {
    const f: Frame = { ...frame, unit: info.height };
    times.push(t);
    for (const i of [0, 1] as const) {
      const row = findText(f, strip.scores[i]);
      if (!row) { reads[i].push(null); continue; }
      const text = cut(f, row);
      // Same picture as last time, same answer: this skips nearly all of the reading.
      if (!last[i] || !same(last[i].text, text)) last[i] = { text, value: await readScore(reader, f, row) };
      reads[i].push(last[i].value);
    }
    const dial = strip.clock && findText(f, strip.clock);
    faces.push(dial && cut(f, dial));
    if (times.length % 40 === 0) onProgress((t - from) / (to - from));
  }
  const clock = faces.some(Boolean) ? clockEvents(await clockStills(reader, times, faces), times[faces.findIndex(Boolean)], times.at(-1)!) : [];
  const scores: [number[], number[]] = [smoothScore(reads[0]), smoothScore(reads[1])];
  return {
    labels: board.labels,
    final: [scores[0].at(-1) ?? 0, scores[1].at(-1) ?? 0],
    events: settleFlag([...scoringEvents(times, scores), ...clock].sort((a, b) => a.t - b.t)),
  };
}

const same = (a: Gray, b: Gray) => a.width === b.width && a.height === b.height && difference(a, b) < 7;
