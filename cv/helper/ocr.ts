import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorker, type Worker } from 'tesseract.js';
import { toPgm, type Gray } from './image';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules/@tesseract.js-data/eng/4.0.0_best_int');

/** Offline text reading. The language data comes from npm, so nothing is fetched at run time. */
export class Reader {
  private mode = '';
  private constructor(private worker: Worker) {}
  static async start() {
    const worker = await createWorker('eng', 1, { langPath: DATA, cacheMethod: 'none', gzip: true }, { debug_file: '/dev/null' } as any);
    await worker.setParameters({ user_defined_dpi: '300' } as any);   // or it complains about every picture
    return new Reader(worker);
  }
  stop() { return this.worker.terminate(); }

  private async read(mode: 'text' | 'digits', img: Gray) {
    if (this.mode !== mode) {
      this.mode = mode;
      // 7 = treat the picture as a single line.
      await this.worker.setParameters({ tessedit_pageseg_mode: '7' as any, tessedit_char_whitelist: mode === 'digits' ? '0123456789' : '' });
    }
    const { data } = await this.worker.recognize(toPgm(img), {}, { text: true });
    return { text: data.text.trim(), confidence: data.confidence };
  }

  /** A crop holding one line of anything: a team name, a clock, a score. */
  line(img: Gray) { return this.read('text', img); }

  /** A crop holding one number. */
  async number(img: Gray): Promise<{ value: number | null; confidence: number }> {
    const { text, confidence } = await this.read('digits', img);
    const digits = text.replace(/\D/g, '');
    return { value: digits && digits.length <= 3 ? Number(digits) : null, confidence };
  }
}
