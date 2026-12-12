/** The few pixel operations the helper needs, on raw RGB frames straight from ffmpeg. */
/** RGB, 3 bytes a pixel. `unit` is the height of the full picture when this is only a strip of it. */
export interface Frame { width: number; height: number; data: Uint8Array; unit?: number }
export interface Gray { width: number; height: number; data: Uint8Array }
export interface Rect { x: number; y: number; w: number; h: number }

/**
 * Text on a scoreboard is white or black on some team's colour. The darkest channel makes
 * white text stand out from any colour; the brightest channel does the same for black text.
 */
export type Channel = 'min' | 'max';

export function cropGray(frame: Frame, rect: Rect, scale: number, channel: Channel): Gray {
  const x0 = Math.max(0, rect.x), y0 = Math.max(0, rect.y);
  const w = Math.min(frame.width - x0, rect.w), h = Math.min(frame.height - y0, rect.h);
  const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
  const data = new Uint8Array(width * height);
  const pick = channel === 'min' ? Math.min : Math.max;
  const at = (x: number, y: number) => {
    const i = (Math.min(frame.height - 1, y) * frame.width + Math.min(frame.width - 1, x)) * 3;
    return pick(frame.data[i], frame.data[i + 1], frame.data[i + 2]);
  };
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, y0 + (y + 0.5) / scale - 0.5), iy = Math.floor(sy), fy = sy - iy;
    for (let x = 0; x < width; x++) {
      const sx = Math.max(0, x0 + (x + 0.5) / scale - 0.5), ix = Math.floor(sx), fx = sx - ix;
      data[y * width + x] =
        (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
    }
  }
  return { width, height, data };
}

/** Stretches to full contrast with dark text on white, inside a clean margin. */
export function forReading(img: Gray, channel: Channel, margin = 12): Gray {
  const sorted = [...img.data].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length * 0.03)], hi = sorted[Math.floor(sorted.length * 0.97)];
  const range = Math.max(1, hi - lo), width = img.width + margin * 2, height = img.height + margin * 2;
  const data = new Uint8Array(width * height).fill(255);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
    const v = Math.max(0, Math.min(1, (img.data[y * img.width + x] - lo) / range));
    data[(y + margin) * width + x + margin] = 255 * (channel === 'min' ? 1 - v : v);
  }
  return { width, height, data };
}

/** Mean absolute difference of two same-sized crops, 0-255. */
export function difference(a: Gray, b: Gray): number {
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) sum += Math.abs(a.data[i] - b.data[i]);
  return sum / a.data.length;
}

/** PGM is the one image format that needs no encoder. */
export const toPgm = (img: Gray) =>
  Buffer.concat([Buffer.from(`P5\n${img.width} ${img.height}\n255\n`), Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length)]);
