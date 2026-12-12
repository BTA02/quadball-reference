/** Getting video onto this machine and frames out of it. Needs ffmpeg and yt-dlp on the PATH. */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { Frame } from './image';

export interface VideoInfo { width: number; height: number; duration: number }

function run(command: string, args: string[], onLine?: (line: string) => void, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { signal, windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; String(d).split(/[\r\n]+/).forEach(l => l && onLine?.(l)); });
    child.stderr.on('data', d => { err = (err + d).slice(-4000); });
    child.on('error', e => reject((e as NodeJS.ErrnoException).code === 'ENOENT' ? new Error(`${command} isn't installed, or isn't on the PATH.`) : e));
    child.on('close', code => (code === 0 ? resolve(out) : reject(new Error(err.match(/^ERROR: .*/m)?.[0] ?? (err.trim().split('\n').slice(-2).join('\n') || `${command} failed (${code})`)))));
  });
}

export async function probe(file: string): Promise<VideoInfo> {
  const out = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file]);
  const { streams, format } = JSON.parse(out);
  return { width: streams[0].width, height: streams[0].height, duration: Number(format.duration) };
}

/** The local copy of a YouTube upload, downloading it once if it isn't here yet. */
export async function fetchVideo(youtubeId: string, dir: string, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<string> {
  // It ends up in a file name and on a command line.
  if (!/^[\w-]{11}$/.test(youtubeId)) throw new Error('That is not a YouTube video id.');
  mkdirSync(dir, { recursive: true });
  const have = () => readdirSync(dir).find(f => f.startsWith(`${youtubeId}.`) && /\.(mp4|mkv|webm)$/.test(f));
  const existing = have();
  if (existing) return path.join(dir, existing);
  const cookies = process.env.COOKIES_FROM_BROWSER ? ['--cookies-from-browser', process.env.COOKIES_FROM_BROWSER] : [];
  try {
    await run('yt-dlp', [
      // 720p with no sound is all the models use, and a third the size of 1080p.
      '-f', 'bv*[height<=720][vcodec^=avc1]/bv*[height<=720]/b[height<=720]', '--no-playlist', '--newline', ...cookies,
      '-o', path.join(dir, '%(id)s.%(ext)s'), '--', youtubeId,
    ], line => { const m = line.match(/([\d.]+)%/); if (m) onProgress(Number(m[1]) / 100); }, signal);
  } catch (error) {
    if (/private video|video is private|unavailable|removed/i.test(String(error))) {
      throw new Error(`YouTube won't hand this video over: it's private or gone. If you have the file, save it as cv/data/videos/${youtubeId}.mp4 and run again.`);
    }
    if (/not a bot|Sign in/i.test(String(error))) {
      throw new Error('YouTube wants a signed-in browser. Set COOKIES_FROM_BROWSER to firefox, edge or chrome and start the helper again.');
    }
    throw error;
  }
  const file = have();
  if (!file || !existsSync(path.join(dir, file))) throw new Error('yt-dlp finished but left no video behind.');
  return path.join(dir, file);
}

export interface FrameOptions { from: number; to: number; fps: number; width: number; height: number; crop?: { x: number; y: number; w: number; h: number }; signal?: AbortSignal }

/** Decodes a stretch of video into RGB frames, one at a time, only as fast as they're used. */
export async function* frames(file: string, o: FrameOptions): AsyncGenerator<{ t: number; frame: Frame }> {
  const w = o.crop?.w ?? o.width, h = o.crop?.h ?? o.height, size = w * h * 3;
  const filter = [`fps=${o.fps}`, o.crop && `crop=${w}:${h}:${o.crop.x}:${o.crop.y}`].filter(Boolean).join(',');
  const child = spawn('ffmpeg', ['-v', 'error', '-hwaccel', 'auto', '-ss', String(o.from), '-i', file, '-t', String(o.to - o.from), '-vf', filter, '-an', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { signal: o.signal, windowsHide: true });
  let failure = '';
  child.stderr.on('data', d => { failure = (failure + d).slice(-2000); });
  child.on('error', e => { failure = String(e); });
  let buffer = Buffer.allocUnsafe(size), filled = 0, n = 0;
  try {
    for await (const chunk of child.stdout) {
      for (let at = 0; at < chunk.length;) {
        const take = Math.min(size - filled, chunk.length - at);
        chunk.copy(buffer, filled, at, at + take); filled += take; at += take;
        if (filled === size) {
          yield { t: o.from + n++ / o.fps, frame: { width: w, height: h, data: buffer } };
          buffer = Buffer.allocUnsafe(size); filled = 0;
        }
      }
    }
  } finally { child.kill(); }
  if (!n) throw new Error(`Couldn't read the video. ${failure.trim()}`);
}

export async function frameAt(file: string, t: number, { width, height }: VideoInfo): Promise<Frame> {
  for await (const { frame } of frames(file, { from: t, to: t + 1, fps: 1, width, height })) return frame;
  throw new Error('No frame');
}
