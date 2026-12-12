/** One game at a time: fetch the video, read the scoreboard, then optionally track the players. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Detector } from './detector';
import { readGame, type ScoreboardResult } from './events';
import { Reader } from './ocr';
import { Tracker, type Track } from './tracker';
import { fetchVideo, frames, probe, type VideoInfo } from './video';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(HERE, '../data'), VIDEOS = path.join(DATA, 'videos'), RESULTS = path.join(DATA, 'results');
const MODEL = path.join(DATA, 'models/rfdetr_nano/onnx/model.onnx');
const MODEL_URL = 'https://huggingface.co/onnx-community/rfdetr_nano-ONNX/resolve/main/onnx/model.onnx';
const MODEL_SHA256 = '9cbac6b11ce34a03034e4d5a24cfac5f18632fd6761d1311dd640232088d7fee';
const TRACK_FPS = 10, CHUNK = 60;
const LONG = 100 * 60;   // seconds; no single game's video runs this long

/** What the site sends. `from`/`to` pick one game out of a stream holding several. */
export interface JobRequest { videoId: string; gameId: string; youtubeId: string; title: string; from?: number; to?: number; players?: boolean }
export interface Job extends JobRequest { state: 'waiting' | 'working' | 'done' | 'failed'; stage: string; progress: number; error?: string }
export interface Result { version: 1; videoId: string; gameId: string; youtubeId: string; title: string; scoreboard: ScoreboardResult | null; tracks: { width: number; height: number; fps: number; chunk: number } | null }

const safeId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);
export function checkRequest(body: any): JobRequest {
  const { videoId, gameId, youtubeId, title, from, to, players } = body ?? {};
  if (!safeId(videoId) || !safeId(gameId) || !/^[\w-]{11}$/.test(String(youtubeId))) throw new Error('That request is missing the game or its video.');
  const time = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
  return { videoId, gameId, youtubeId, title: String(title ?? '').slice(0, 200), from: time(from), to: time(to), players: !!players };
}

const folder = (videoId: string) => path.join(RESULTS, videoId);
const readJson = <T>(file: string): T | null => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
export const getResult = (videoId: string) => (safeId(videoId) ? readJson<Result>(path.join(folder(videoId), 'result.json')) : null);
export const getTracks = (videoId: string, chunk: number) =>
  safeId(videoId) && Number.isInteger(chunk) && chunk >= 0 ? readJson<unknown>(path.join(folder(videoId), `tracks-${chunk}.json`)) : null;

export class Queue {
  readonly jobs: Job[] = [];
  device: string | null = null;
  private reader: Reader | null = null;
  private detector: Detector | null = null;
  private current: { job: Job; abort: AbortController } | null = null;

  add(request: JobRequest): Job {
    const same = this.jobs.find(j => j.videoId === request.videoId);
    if (same && (same.state === 'waiting' || same.state === 'working')) return same;
    if (same) this.jobs.splice(this.jobs.indexOf(same), 1);
    const job: Job = { ...request, state: 'waiting', stage: 'Waiting', progress: 0 };
    this.jobs.push(job);
    void this.next();
    return job;
  }

  /** Runs these and waits for the lot. */
  async run(requests: JobRequest[]) {
    const jobs = requests.map(r => this.add(r));
    while (jobs.some(j => j.state === 'waiting' || j.state === 'working')) await new Promise(r => setTimeout(r, 300));
  }

  cancel(videoId: string) {
    const job = this.jobs.find(j => j.videoId === videoId);
    if (!job) return;
    if (this.current?.job === job) this.current.abort.abort();
    this.jobs.splice(this.jobs.indexOf(job), 1);
  }

  private async next() {
    if (this.current) return;
    const job = this.jobs.find(j => j.state === 'waiting');
    if (!job) return;
    const abort = new AbortController();
    this.current = { job, abort };
    job.state = 'working';
    console.log(`Working on ${job.title || job.videoId}`);
    try {
      await this.work(job, abort.signal);
      job.state = 'done'; job.stage = 'Done'; job.progress = 1;
      console.log('  done');
    } catch (error) {
      if (!abort.signal.aborted) {
        job.state = 'failed'; job.error = error instanceof Error ? error.message : String(error);
        console.error(`  failed: ${job.error}`);
      }
    }
    this.current = null;
    void this.next();
  }

  private async work(job: Job, signal: AbortSignal) {
    const stage = (name: string) => { job.stage = name; job.progress = 0; console.log(`  ${name.toLowerCase()}`); };
    const progress = (f: number) => { job.progress = Math.max(0, Math.min(1, f)); };

    stage('Getting the video');
    const file = await fetchVideo(job.youtubeId, VIDEOS, progress, signal);
    const info = await probe(file);
    if (info.duration > LONG && (job.from === undefined || job.to === undefined)) {
      throw new Error(`This upload is ${(info.duration / 3600).toFixed(1)} hours long, so it probably holds several games. Set where this one starts and ends.`);
    }
    const from = Math.min(job.from ?? 0, info.duration), to = Math.min(job.to ?? info.duration, info.duration);
    if (to - from < 30) throw new Error('There is less than 30 seconds of video for this game.');

    stage('Reading the scoreboard');
    this.reader ??= await Reader.start();
    const scoreboard = await readGame(this.reader, file, info, from, to, progress, signal);

    const dir = folder(job.videoId);
    mkdirSync(dir, { recursive: true });
    // A rerun without player tracking shouldn't throw away tracks made earlier.
    const result: Result = { version: 1, videoId: job.videoId, gameId: job.gameId, youtubeId: job.youtubeId, title: job.title, scoreboard, tracks: getResult(job.videoId)?.tracks ?? null };
    const save = () => writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result, null, 1));
    save();
    if (!job.players) return;

    stage('Loading the player model');
    this.detector ??= await Detector.load(await fetchModel(progress, signal));
    this.device = this.detector.device;
    stage('Following the players');
    const tracks = await followPlayers(this.detector, file, info, from, to, progress, signal);
    for (const [chunk, body] of chunks(tracks)) writeFileSync(path.join(dir, `tracks-${chunk}.json`), JSON.stringify(body));
    result.tracks = { width: info.width, height: info.height, fps: TRACK_FPS, chunk: CHUNK };
    save();
  }
}

async function followPlayers(detector: Detector, file: string, info: VideoInfo, from: number, to: number, progress: (f: number) => void, signal: AbortSignal): Promise<Track[]> {
  const tracker = new Tracker();
  for await (const { t, frame } of frames(file, { from, to, fps: TRACK_FPS, width: info.width, height: info.height, signal })) {
    tracker.add(t, frame, await detector.detect(frame, 0.3));
    progress((t - from) / (to - from));
  }
  return tracker.finish();
}

/** Splits tracks by the minute so the page loads only what it's about to show. Boxes are [t, x, y, w, h] in a flat list. */
function chunks(tracks: Track[]) {
  const out = new Map<number, { id: number; colour: string; boxes: number[] }[]>();
  for (const { id, points, shirt } of tracks) {
    const byChunk = new Map<number, number[]>();
    for (const p of points) {
      const c = Math.floor(p.t / CHUNK), list = byChunk.get(c) ?? [];
      list.push(Math.round(p.t * 10) / 10, Math.round(p.x), Math.round(p.y), Math.round(p.w), Math.round(p.h));
      byChunk.set(c, list);
    }
    for (const [c, boxes] of byChunk) out.set(c, [...(out.get(c) ?? []), { id, colour: `rgb(${shirt.join(',')})`, boxes }]);
  }
  return out;
}

async function fetchModel(progress: (f: number) => void, signal: AbortSignal): Promise<string> {
  if (existsSync(MODEL)) return MODEL;
  console.log('  downloading RF-DETR Nano (108 MB) from Hugging Face, once');
  const response = await fetch(MODEL_URL, { signal });
  if (!response.ok || !response.body) throw new Error(`Couldn't download the player model (${response.status}).`);
  const total = Number(response.headers.get('content-length')) || 108e6, parts: Uint8Array[] = [];
  let got = 0;
  for await (const part of response.body as any) { parts.push(part); got += part.length; progress(got / total); }
  const model = Buffer.concat(parts);
  if (createHash('sha256').update(model).digest('hex') !== MODEL_SHA256) throw new Error('The downloaded model is damaged or has changed. Try again.');
  mkdirSync(path.dirname(MODEL), { recursive: true });
  writeFileSync(`${MODEL}.part`, model);
  rmSync(MODEL, { force: true }); renameSync(`${MODEL}.part`, MODEL);
  return MODEL;
}
