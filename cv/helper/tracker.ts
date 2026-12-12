/**
 * Joins per-frame boxes into tracks: the same person, followed over time.
 *
 * Three signals decide whether a box continues a track: where the track was heading, once
 * the camera's own movement is taken out; how big it is; and what colours it's wearing.
 * Colour is what brings a player back after they've been hidden behind someone.
 */
import type { Box } from './detector';
import type { Frame } from './image';

export interface Point extends Box { t: number }
export interface Track { id: number; points: Point[]; kit: Float32Array; shirt: [number, number, number] }
interface Live extends Track { vx: number; vy: number; x: number; y: number; seen: number; hits: number }

const FORGET = 2.5;         // seconds out of sight before a track ends
const SURE = 0.5;           // only confident boxes may start a track
const SMALL = { w: 160, h: 90 };

export class Tracker {
  private live: Live[] = [];
  private done: Track[] = [];
  private nextId = 1;
  private before: Float32Array | null = null;

  add(t: number, frame: Frame, boxes: Box[]) {
    const small = shrink(frame), pan = this.before ? cameraMove(this.before, small) : { x: 0, y: 0 };
    this.before = small;
    const sx = frame.width / SMALL.w, sy = frame.height / SMALL.h;
    for (const k of this.live) {
      const dt = t - k.seen, fade = dt > 0.5 ? 0.5 : 1;
      k.x += pan.x * sx + k.vx * fade; k.y += pan.y * sy + k.vy * fade;
    }

    const kits = boxes.map(b => kit(frame, b));
    const pairs: { k: Live; i: number; cost: number }[] = [];
    for (const k of this.live) {
      const last = k.points[k.points.length - 1], gone = t - k.seen;
      boxes.forEach((b, i) => {
        const size = b.h / last.h;
        if (size > 1.6 || size < 0.6) return;
        const away = Math.hypot(b.x + b.w / 2 - k.x, (b.y + b.h - k.y) * 1.5) / last.h;
        // Hidden longer, could be further from where it was last heading.
        const reach = 0.45 + Math.min(0.9, gone * 0.6);
        if (away > reach) return;
        const colour = difference(k.kit, kits[i]);
        if (gone > 0.4 && colour > 0.45) return;
        pairs.push({ k, i, cost: away / reach + colour * 1.2 + Math.abs(Math.log(size)) * 0.5 + (k.hits < 3 ? 0.3 : 0) });
      });
    }
    const usedTrack = new Set<Live>(), usedBox = new Set<number>();
    for (const { k, i, cost } of pairs.sort((a, b) => a.cost - b.cost)) {
      if (cost > 1.7 || usedTrack.has(k) || usedBox.has(i)) continue;
      usedTrack.add(k); usedBox.add(i);
      const b = boxes[i], x = b.x + b.w / 2, y = b.y + b.h, quick = t - k.seen < 0.5 ? 0.35 : 0;
      k.vx += (x - k.x) * quick; k.vy += (y - k.y) * quick;
      Object.assign(k, { x, y, seen: t, hits: k.hits + 1 });
      k.points.push({ ...b, t });
      if (b.score > SURE) for (let c = 0; c < k.kit.length; c++) k.kit[c] = k.kit[c] * 0.93 + kits[i][c] * 0.07;
    }
    boxes.forEach((b, i) => {
      if (usedBox.has(i) || b.score < SURE) return;
      this.live.push({ id: this.nextId++, points: [{ ...b, t }], kit: kits[i], shirt: shirtColour(frame, b), vx: 0, vy: 0, x: b.x + b.w / 2, y: b.y + b.h, seen: t, hits: 1 });
    });
    this.live = this.live.filter(k => {
      if (t - k.seen <= (k.hits < 4 ? 0.3 : FORGET)) return true;
      this.end(k); return false;
    });
  }

  finish(): Track[] {
    this.live.forEach(k => this.end(k)); this.live = [];
    return this.done.sort((a, b) => a.points[0].t - b.points[0].t);
  }

  /** Flickers shorter than half a second are noise, not people. */
  private end({ id, points, kit, shirt }: Live) {
    if (points[points.length - 1].t - points[0].t >= 0.5) this.done.push({ id, points, kit, shirt });
  }
}

function shrink({ width, height, data }: Frame): Float32Array {
  const out = new Float32Array(SMALL.w * SMALL.h);
  for (let y = 0; y < SMALL.h; y++) for (let x = 0; x < SMALL.w; x++) {
    let sum = 0;
    for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      sum += data[(Math.floor((y + dy) * height / SMALL.h) * width + Math.floor((x + dx) * width / SMALL.w)) * 3 + 1];
    }
    out[y * SMALL.w + x] = sum / 4;
  }
  return out;
}

/** How far the picture slid between two frames, by trying every small shift. */
function cameraMove(a: Float32Array, b: Float32Array): { x: number; y: number } {
  const { w, h } = SMALL, RX = 12, RY = 5;
  const off = (dx: number, dy: number) => {
    let sum = 0, n = 0;
    // Skip the top edge (scoreboard) so a fixed graphic can't vote for "no movement".
    for (let y = 16; y < h - 12; y += 2) for (let x = RX; x < w - RX; x += 2) {
      sum += Math.abs(a[y * w + x] - b[(y + dy) * w + x + dx]); n++;
    }
    return sum / n;
  };
  const still = off(0, 0); let best = { x: 0, y: 0, v: still * 0.97 };
  for (let dy = -RY; dy <= RY; dy++) for (let dx = -RX; dx <= RX; dx++) {
    const v = off(dx, dy); if (v < best.v) best = { x: dx, y: dy, v };
  }
  return best;
}

const HUES = 8;
/** Shirt and shorts colours as two small histograms: hue when there is one, else light/mid/dark. */
export function kit(frame: Frame, b: Box): Float32Array {
  const bins = HUES + 3, out = new Float32Array(bins * 2);
  for (const [part, top, bottom] of [[0, 0.18, 0.45], [1, 0.48, 0.66]]) {
    let n = 0;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 8; j++) {
      const x = Math.floor(b.x + b.w * (0.28 + 0.44 * (j + 0.5) / 8)), y = Math.floor(b.y + b.h * (top + (bottom - top) * (i + 0.5) / 12));
      if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) continue;
      const p = (y * frame.width + x) * 3, r = frame.data[p], g = frame.data[p + 1], bl = frame.data[p + 2];
      const hi = Math.max(r, g, bl), lo = Math.min(r, g, bl), c = hi - lo;
      let bin: number;
      if (c < 28 || c < hi * 0.22) bin = HUES + (hi > 150 ? 0 : hi > 70 ? 1 : 2);
      else {
        const hue = hi === r ? ((g - bl) / c + 6) % 6 : hi === g ? (bl - r) / c + 2 : (r - g) / c + 4;
        if (hue > 1.2 && hue < 2.6) continue;   // grass showing through
        bin = Math.round(hue / 6 * HUES) % HUES;
      }
      out[part * bins + bin]++; n++;
    }
    if (n) for (let k = 0; k < bins; k++) out[part * bins + k] /= n;
  }
  return out;
}

/** A middling pixel of the shirt, ignoring grass. */
function shirtColour(frame: Frame, b: Box): [number, number, number] {
  const seen: [number, number, number][] = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) {
    const x = Math.floor(b.x + b.w * (0.3 + 0.4 * j / 5)), y = Math.floor(b.y + b.h * (0.2 + 0.22 * i / 7));
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) continue;
    const p = (y * frame.width + x) * 3, [r, g, bl] = [frame.data[p], frame.data[p + 1], frame.data[p + 2]];
    if (g > r * 1.08 && g > bl * 1.15) continue;
    seen.push([r, g, bl]);
  }
  const mid = (c: 0 | 1 | 2) => seen.map(s => s[c]).sort((p, q) => p - q)[seen.length >> 1] ?? 200;
  return [mid(0), mid(1), mid(2)];
}

/** 0 for the same kit, 1 for nothing in common. */
export function difference(a: Float32Array, b: Float32Array): number {
  let shared = 0;
  for (let i = 0; i < a.length; i++) shared += Math.min(a[i], b[i]);
  return 1 - shared / 2;
}
