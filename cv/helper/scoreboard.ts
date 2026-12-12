/**
 * Finds the on-screen scoreboard by itself and reads it.
 *
 * Every broadcast puts it somewhere else in another style, so nothing here knows a layout.
 * It looks for rows of letter-shaped blobs that stay put while the camera moves, reads those,
 * and works out which are which: two numbers side by side or stacked that are always
 * multiples of five and hardly ever go down can only be the score, and mm:ss is the clock.
 */
import { cropGray, forReading, type Channel, type Frame, type Gray, type Rect } from './image';
import type { Reader } from './ocr';

export interface Timed { t: number; frame: Frame }
export interface Slot extends Rect { channel: Channel }
export interface Scoreboard { scores: [Slot, Slot]; clock: Slot | null; labels: [string, string] }

const DIGIT_HEIGHT = 40;   // px the text reader is happiest with
const midX = (r: Rect) => r.x + r.w / 2, midY = (r: Rect) => r.y + r.h / 2;
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

// --- Step 1: rows of letter-shaped blobs --------------------------------------------------

export interface Row extends Rect { channel: Channel; letters: number }

/** White text is bright in every channel, black text dark in every channel. Panels behind vary, so try a few cut-offs. */
const CUTS: [Channel, number][] = [['min', 235], ['min', 205], ['min', 175], ['max', 45], ['max', 85], ['max', 125]];

function letterRows(frame: Frame, areas?: Rect[]): Row[] {
  const { width: W, height: H, data } = frame;
  const unit = frame.unit ?? H, tall = unit * 0.075, short = unit * 0.014, rows: Row[] = [];
  // Scoreboards live along the top or the bottom.
  for (const area of areas ?? [{ x: 0, y: 0, w: W, h: H * 0.18 }, { x: 0, y: H * 0.8, w: W, h: H * 0.2 }]) {
    const y0 = Math.max(0, Math.round(area.y)), h = Math.min(H, Math.round(area.y + area.h)) - y0;
    const x0 = Math.max(0, Math.round(area.x)), w0 = Math.min(W, Math.round(area.x + area.w)) - x0;
    if (h <= 0 || w0 <= 0) continue;
    const on = new Uint8Array(w0 * h), stack = new Int32Array(w0 * h);
    for (const [channel, cut] of CUTS) {
      for (let i = 0; i < on.length; i++) {
        const x = i % w0, p = ((y0 + (i - x) / w0) * W + x0 + x) * 3;
        const a = data[p], b = data[p + 1], c = data[p + 2];
        on[i] = channel === 'min' ? Number(a > cut && b > cut && c > cut) : Number(a < cut && b < cut && c < cut);
      }
      const letters: Rect[] = [];
      for (let start = 0; start < on.length; start++) {
        if (!on[start]) continue;
        let top = 0, size = 0, xa = w0, xb = 0, ya = h, yb = 0;
        stack[top++] = start; on[start] = 0;
        while (top) {
          const i = stack[--top], x = i % w0, y = (i - x) / w0; size++;
          if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y;
          if (x > 0 && on[i - 1]) { on[i - 1] = 0; stack[top++] = i - 1; }
          if (x < w0 - 1 && on[i + 1]) { on[i + 1] = 0; stack[top++] = i + 1; }
          if (y > 0 && on[i - w0]) { on[i - w0] = 0; stack[top++] = i - w0; }
          if (y < h - 1 && on[i + w0]) { on[i + w0] = 0; stack[top++] = i + w0; }
        }
        const w = xb - xa + 1, lh = yb - ya + 1;
        if (lh < short || lh > tall || w > lh * 1.35 || w < lh * 0.12 || size < w * lh * 0.18) continue;
        letters.push({ x: x0 + xa, y: y0 + ya, w, h: lh });
      }
      letters.sort((a, b) => a.x - b.x);
      const used = new Set<Rect>();
      for (const first of letters) {
        if (used.has(first)) continue;
        const row = [first]; used.add(first);
        for (const next of letters) {
          const last = row[row.length - 1], gap = next.x - last.x - last.w;
          if (used.has(next) || gap < -2 || gap > first.h * 0.75) continue;
          if (Math.abs(next.h - first.h) > first.h * 0.2 || Math.abs(midY(next) - midY(first)) > first.h * 0.2) continue;
          row.push(next); used.add(next);
        }
        const x = row[0].x, y = Math.min(...row.map(r => r.y));
        rows.push({ x, y, w: Math.max(...row.map(r => r.x + r.w)) - x, h: Math.max(...row.map(r => r.y + r.h)) - y, channel, letters: row.length });
      }
    }
  }
  // Several cut-offs find the same text; keep the fullest version of each.
  const kept: Row[] = [];
  for (const r of rows.sort((a, b) => b.letters - a.letters)) {
    if (!kept.some(k => k.channel === r.channel && Math.abs(midY(k) - midY(r)) < k.h * 0.6 && r.x < k.x + k.w && k.x < r.x + r.w)) kept.push(r);
  }
  return kept;
}

// --- Step 2: keep what stays put, and read it ----------------------------------------------

interface Read extends Row { t: number; frame: Frame; text: string; confidence: number }
interface Spot { reads: Read[]; box: Rect; channel: Channel }

function spots(samples: Timed[]): Spot[] {
  const groups: Read[][] = [];
  for (const { t, frame } of samples) for (const row of letterRows(frame)) {
    const read = { ...row, t, frame, text: '', confidence: 0 };
    const near = groups.find(g => g[0].channel === row.channel && Math.abs(g[0].h - row.h) <= Math.max(2, g[0].h * 0.15) &&
      Math.abs(midY(g[0]) - midY(row)) <= Math.max(2, g[0].h * 0.12) && row.x < g[0].x + g[0].w + g[0].h * 0.8 && g[0].x < row.x + row.w + g[0].h * 0.8);
    near ? near.push(read) : groups.push([read]);
  }
  const enough = Math.max(3, samples.length * 0.25);
  return groups.filter(g => new Set(g.map(r => r.t)).size >= enough).map(reads => {
    const x = Math.min(...reads.map(r => r.x)), right = Math.max(...reads.map(r => r.x + r.w));
    return { reads, channel: reads[0].channel, box: { x, y: median(reads.map(r => r.y)), w: right - x, h: median(reads.map(r => r.h)) } };
  }).sort((a, b) => b.reads.length - a.reads.length).slice(0, 24);
}

/** Squared-off scoreboard digits get read as the letters they resemble. */
const LOOKALIKES: Record<string, string> = { O: '0', o: '0', Q: '0', D: '0', S: '5', s: '5', I: '1', l: '1', '|': '1', i: '1', B: '8', Z: '2', z: '2', G: '6' };
const asNumber = (text: string) => {
  const t = text.replace(/[OoQDSsIl|iBZzG]/g, c => LOOKALIKES[c]).replace(/[^0-9A-Za-z:.]/g, '');
  return /^\d{1,3}$/.test(t) && /[\dOoSs]/.test(text) ? Number(t) : null;
};
const isClock = (text: string) => /^\D{0,2}\d{1,2}[:.]\d{2}\D{0,2}$/.test(text);
const letters = (text: string) => text.replace(/[^A-Za-z]/g, '');

function scoreLikeness(spot: Spot): number {
  const values = spot.reads.map(r => ({ t: r.t, v: asNumber(r.text) })).filter(p => p.v !== null).sort((a, b) => a.t - b.t) as { t: number; v: number }[];
  const fives = values.filter(p => p.v % 5 === 0 && p.v <= 400);
  if (fives.length < 2 || fives.length < spot.reads.length * 0.4 || fives.length < values.length * 0.7) return 0;
  let down = 0;
  for (let i = 1; i < fives.length; i++) if (fives[i].v < fives[i - 1].v) down++;
  return down > fives.length * 0.35 ? 0 : fives.length - down * 2;
}

export async function findScoreboard(reader: Reader, samples: Timed[]): Promise<Scoreboard | null> {
  const found = spots(samples);
  for (const spot of found) for (const r of spot.reads) {
    Object.assign(r, await reader.line(cut(r.frame, r)));
  }
  const clocks = found.map(s => ({ s, n: s.reads.filter(r => isClock(r.text)).length })).filter(x => x.n >= 2).sort((a, b) => b.n - a.n);
  const clock = clocks[0]?.s ?? null;
  const scores = found.filter(s => s !== clock).map(s => ({ s, likeness: scoreLikeness(s) })).filter(x => x.likeness > 0);

  let best: { pair: [Spot, Spot]; points: number; stacked: boolean } | null = null;
  for (const a of scores) for (const b of scores) {
    if (a === b) continue;
    const A = a.s.box, B = b.s.box, h = (A.h + B.h) / 2, dx = midX(B) - midX(A), dy = midY(B) - midY(A);
    if (Math.max(A.h, B.h) / Math.min(A.h, B.h) > 1.25) continue;
    const row = Math.abs(dy) < h * 0.4 && dx > h * 1.2, stacked = Math.abs(dx) < h * 1.8 && dy > h * 0.8 && dy < h * 3;
    if (!row && !stacked) continue;
    const near = clock && (row
      ? Math.abs(midY(clock.box) - midY(A)) < h * 1.5 && midX(clock.box) > midX(A) && midX(clock.box) < midX(B)
      : Math.abs(midX(clock.box) - midX(A)) < h * 12);
    const points = a.likeness + b.likeness + (near ? samples.length / 2 : 0) - (row ? dx / (h * 10) : 0);
    if (!best || points > best.points) best = { pair: [a.s, b.s], points, stacked };
  }
  if (!best) return null;
  const { stacked } = best, [first, second] = best.pair;
  const words = found.filter(s => s !== first && s !== second && s !== clock);

  const slot = ({ box, channel }: Spot): Slot => ({ ...box, channel });
  const label = (spot: Spot, side: -1 | 1) => {
    const beside = words.filter(w => Math.abs(midY(w.box) - midY(spot.box)) < spot.box.h * 0.6 && (midX(w.box) - midX(spot.box)) * side > 0 && Math.abs(midX(w.box) - midX(spot.box)) < spot.box.h * 12);
    const votes = new Map<string, number>();
    for (const r of beside.flatMap(w => w.reads)) if (letters(r.text).length > 1) votes.set(letters(r.text), (votes.get(letters(r.text)) ?? 0) + r.confidence);
    return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };
  return {
    scores: [slot(first), slot(second)],
    clock: clock && slot(clock),
    labels: [label(first, -1), label(second, stacked ? -1 : 1)],
  };
}

/** The text inside a slot right now, cut to its exact edges: "0" and "110" take up different room. */
export function findText(frame: Frame, slot: Slot): Row | null {
  const area = { x: slot.x - slot.h * 1.3, y: slot.y - slot.h * 0.35, w: slot.w + slot.h * 2.6, h: slot.h * 1.7 };
  return letterRows(frame, [area])
    .filter(r => r.channel === slot.channel && Math.abs(r.h - slot.h) <= Math.max(2, slot.h * 0.18) && Math.abs(midY(r) - midY(slot)) <= Math.max(2, slot.h * 0.15) &&
      r.x < slot.x + slot.w && slot.x < r.x + r.w)
    .sort((a, b) => Math.abs(midX(a) - midX(slot)) - Math.abs(midX(b) - midX(slot)))[0] ?? null;
}

export function cut(frame: Frame, row: Row, height = DIGIT_HEIGHT): Gray {
  const pad = row.h * 0.2;
  const rect = { x: row.x - pad, y: row.y - pad, w: row.w + pad * 2, h: row.h + pad * 2 };
  return forReading(cropGray(frame, rect, height / row.h, row.channel), row.channel);
}

/** Sure answers return at once. Unsure ones get another look at other sizes, and may end up null. */
export async function readScore(reader: Reader, frame: Frame, row: Row): Promise<number | null> {
  const votes = new Map<number, number>();
  for (const height of [DIGIT_HEIGHT, 28, 54]) {
    const text = cut(frame, row, height), digits = await reader.number(text);
    if (digits.value !== null && digits.value % 5 === 0) {
      if (digits.confidence >= 85) return digits.value;
      if (digits.confidence >= 40) votes.set(digits.value, (votes.get(digits.value) ?? 0) + digits.confidence);
    }
    const loose = await reader.line(text), value = asNumber(loose.text);
    if (value !== null && value % 5 === 0) votes.set(value, (votes.get(value) ?? 0) + Math.max(20, loose.confidence));
  }
  const top = [...votes].sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= 40 ? top[0] : null;
}
