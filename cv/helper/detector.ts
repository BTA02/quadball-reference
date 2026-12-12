/**
 * RF-DETR Nano on this machine's GPU.
 *
 * The network sees a 384x384 square. A whole wide shot squashed into that leaves a far-off
 * player about 20px tall, so each frame is cut into overlapping squares the height of the
 * picture, detected together as one batch, and the results merged.
 */
import ort from 'onnxruntime-node';
import type { Frame, Rect } from './image';

export interface Box extends Rect { score: number }

const SIZE = 384, N = SIZE * SIZE;
const PERSON = 1;   // COCO id, as RF-DETR numbers them
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
// [channel][byte] -> network input, so the inner loop has no arithmetic on colours.
const NORMAL = MEAN.map((m, c) => Float32Array.from({ length: 256 }, (_, v) => (v / 255 - m) / STD[c]));

export class Detector {
  private constructor(private session: ort.InferenceSession, readonly device: string) {}

  /** WebGPU covers Mac, Windows and Linux with nothing to install; DirectML is the Windows fallback. */
  static async load(model: string): Promise<Detector> {
    const options = process.platform === 'win32' ? ['webgpu', 'dml', 'cpu'] : ['webgpu', 'cpu'];
    for (const device of options) {
      try {
        const session = await ort.InferenceSession.create(model, { executionProviders: [device], logSeverityLevel: 3 });
        const detector = new Detector(session, device);
        await detector.detect({ width: 64, height: 64, data: new Uint8Array(64 * 64 * 3) }, 0.5);
        return detector;
      } catch (error) {
        console.warn(`Can't run on ${device}: ${String(error).split('\n')[0].slice(0, 160)}`);
      }
    }
    throw new Error('The detector would not start on this machine.');
  }

  async detect(frame: Frame, minScore: number): Promise<Box[]> {
    const side = Math.min(frame.width, frame.height);
    const count = Math.max(1, Math.ceil((frame.width - side * 0.1) / (side * 0.9)));
    const step = count > 1 ? (frame.width - side) / (count - 1) : 0;
    const input = new Float32Array(N * 3 * count);
    for (let k = 0; k < count; k++) fill(input, k * N * 3, frame, k * step, side);
    const out = await this.session.run({ pixel_values: new ort.Tensor('float32', input, [count, 3, SIZE, SIZE]) });
    const logits = out.logits.data as Float32Array, rects = out.pred_boxes.data as Float32Array;
    const [, queries, classes] = out.logits.dims;

    const found: (Box & { cut: boolean })[] = [];
    for (let k = 0; k < count; k++) for (let q = 0; q < queries; q++) {
      const score = 1 / (1 + Math.exp(-logits[(k * queries + q) * classes + PERSON]));
      if (score < minScore) continue;
      const i = (k * queries + q) * 4, w = rects[i + 2] * side, h = rects[i + 3] * side;
      const x = k * step + rects[i] * side - w / 2, y = rects[i + 1] * side - h / 2;
      // A box touching an inner seam is probably half a player.
      const cut = (k > 0 && x < k * step + 4) || (k < count - 1 && x + w > k * step + side - 4);
      found.push({ x, y, w, h, score, cut });
    }
    return merge(found);
  }
}

/** Averages the 2x2 neighbourhood: enough for the ~2x shrink this does. */
function fill(out: Float32Array, at: number, { width, height, data }: Frame, x0: number, side: number) {
  const ratio = side / SIZE;
  for (let y = 0; y < SIZE; y++) {
    const ya = Math.floor(y * ratio), yb = Math.min(height - 1, Math.floor((y + 0.5) * ratio));
    for (let x = 0; x < SIZE; x++) {
      const xa = Math.floor(x0 + x * ratio), xb = Math.min(width - 1, Math.floor(x0 + (x + 0.5) * ratio));
      const a = (ya * width + xa) * 3, b = (ya * width + xb) * 3, c = (yb * width + xa) * 3, d = (yb * width + xb) * 3;
      const i = at + y * SIZE + x;
      out[i] = NORMAL[0][(data[a] + data[b] + data[c] + data[d]) >> 2];
      out[i + N] = NORMAL[1][(data[a + 1] + data[b + 1] + data[c + 1] + data[d + 1]) >> 2];
      out[i + 2 * N] = NORMAL[2][(data[a + 2] + data[b + 2] + data[c + 2] + data[d + 2]) >> 2];
    }
  }
}

/** Drops doubles from the overlap, preferring whole players over ones cut by a seam. */
function merge(boxes: (Box & { cut: boolean })[]): Box[] {
  const kept: Box[] = [];
  for (const { cut, ...b } of boxes.sort((p, q) => Number(p.cut) - Number(q.cut) || q.score - p.score)) {
    const double = kept.some(k => {
      const ix = Math.min(k.x + k.w, b.x + b.w) - Math.max(k.x, b.x), iy = Math.min(k.y + k.h, b.y + b.h) - Math.max(k.y, b.y);
      if (ix <= 0 || iy <= 0) return false;
      const inter = ix * iy, area = b.w * b.h;
      return inter / (k.w * k.h + area - inter) > 0.6 || (cut && inter / area > 0.6);
    });
    if (!double) kept.push(b);
  }
  return kept;
}
