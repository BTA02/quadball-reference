/**
 * Talks to the tracking helper (cv/helper), a small program an admin runs on their own
 * computer. A web page can't read the pixels of a YouTube player, so the helper fetches the
 * video, does the GPU work there, and hands back events for review.
 */
const HELPER = 'http://127.0.0.1:4477';

export interface HelperRequest { videoId: string; gameId: string; youtubeId: string; title: string; from?: number; to?: number; players?: boolean }
export interface HelperJob extends HelperRequest { state: 'waiting' | 'working' | 'done' | 'failed'; stage: string; progress: number; error?: string }
/** `side` is the position on the broadcast's scoreboard: 0 is the left or top team. */
export interface FoundEvent { type: 'goal' | 'flag_catch' | 'gameStart' | 'gamePause'; t: number; side: 0 | 1 | null; score?: [number, number]; late?: boolean }
export interface HelperResult {
  version: 1; videoId: string; gameId: string; youtubeId: string; title: string;
  scoreboard: { labels: [string, string]; final: [number, number]; events: FoundEvent[] } | null;
  tracks: { width: number; height: number; fps: number; chunk: number } | null;
}
/** `boxes` is a flat list of t, x, y, w, h in video pixels. */
export interface HelperTrack { id: number; colour: string; boxes: number[] }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(HELPER + path, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error || 'The helper refused that.');
  return body;
}
const post = (value: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });

/** null when the helper isn't running on this computer. */
export const helperJobs = () => call<{ jobs: HelperJob[] }>('/status').then(r => r.jobs, () => null);
export const helperStart = (requests: HelperRequest[]) => call<HelperJob[]>('/jobs', post(requests));
export const helperCancel = (videoId: string) => call('/jobs/' + videoId, { method: 'DELETE' });
export const helperResult = (videoId: string) => call<HelperResult>('/results/' + videoId).catch(() => null);
export const helperTracks = (videoId: string, chunk: number) => call<HelperTrack[]>(`/tracks/${videoId}/${chunk}`).catch(() => []);

/** The 11-character id, from a bare id or any of YouTube's link styles. */
export function youtubeIdOf(source: string | undefined): string | null {
  if (!source || source.includes('unknown')) return null;
  if (source.length === 11) return source;
  return source.match(/(?:v=|\/v\/|embed\/|youtu\.be\/|shorts\/|\/u\/\w\/|watch\?v=)([\w-]{11})/)?.[1] ?? null;
}

/** Checks a results file somebody picked from disk before any of it is shown or saved. */
export function parseResults(text: string): HelperResult[] {
  const parsed = JSON.parse(text), list = Array.isArray(parsed) ? parsed : [parsed];
  const types = ['goal', 'flag_catch', 'gameStart', 'gamePause'];
  for (const r of list) {
    const events = r?.scoreboard?.events ?? [];
    const sound = r?.version === 1 && typeof r.videoId === 'string' && Array.isArray(events)
      && events.every((e: FoundEvent) => types.includes(e.type) && Number.isFinite(e.t) && e.t >= 0 && [0, 1, null].includes(e.side));
    if (!sound) throw new Error('Not a results file');
  }
  return list;
}

/**
 * Where a game sits inside a long stream, going by the tags it already has. Empty when the
 * video is just this game.
 */
export function stretchOf(events: { videoTime: number }[], sharedUpload: boolean): { from?: number; to?: number } {
  if (events.length < 2) return {};
  const times = events.map(e => e.videoTime), first = Math.min(...times), last = Math.max(...times);
  return sharedUpload || first > 600 ? { from: Math.max(0, first - 30), to: last + 60 } : {};
}

const letters = (text: string | undefined) => (text ?? '').toUpperCase().replace(/[^A-Z]/g, '');

/** How well "AUS", "KC" or "NEWYORK" fits a team. */
function fit(label: string, names: (string | undefined)[]): number {
  if (!label) return 0;
  return Math.max(0, ...names.filter(Boolean).map(name => {
    const whole = letters(name), initials = name!.split(/\s+/).map(w => w[0]).join('').toUpperCase();
    if (whole.startsWith(label)) return 3;
    if (initials.startsWith(label)) return 2.5;
    if (label.length > 2 && whole.includes(label)) return 2;
    let at = 0;   // "NYC" in "New York Titans"-style abbreviations: letters in order
    for (const c of label) { at = whole.indexOf(c, at) + 1; if (!at) return 0; }
    return whole[0] === label[0] ? 1 : 0;
  }));
}

/** Which of our teams is on the left of their scoreboard, or null when the names don't settle it. */
export function guessLeftTeam(labels: [string, string], home: (string | undefined)[], away: (string | undefined)[]): 'home' | 'away' | null {
  const asHome = fit(labels[0], home) + fit(labels[1], away), asAway = fit(labels[0], away) + fit(labels[1], home);
  return asHome === asAway ? null : asHome > asAway ? 'home' : 'away';
}
