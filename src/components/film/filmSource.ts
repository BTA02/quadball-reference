// Where the Watch page's film comes from, and how a local file is tied back to a game.
//
// A web page can't download from YouTube itself (the streams refuse cross-site requests and the
// site has no server), so the page builds a yt-dlp command instead. The output filename carries
// a tag, `[qr-<video doc id>@<clip start seconds>]`, so when the file is opened later the page
// knows which game it is and where in the YouTube video it starts. yt-dlp cuts sections at the
// keyframe before the start (no re-encode), so the file can begin a second or two before the tag.

/** Seconds -> "m:ss" or "h:mm:ss". */
export function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`;
}

/** Like formatClock, with tenths, for the transport readout while paused. */
export function formatClockTenths(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  return `${formatClock(sec)}.${Math.floor((sec % 1) * 10)}`;
}

/** "1:02:03", "62:03", "3723" -> seconds. null when it isn't a time. */
export function parseClock(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t)) return null;
  return t.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}

/** Pulls the 11-character YouTube id out of whatever the video doc stores. */
export function youtubeIdOf(raw: string | undefined): string {
  const url = raw || '';
  if (!url || url.includes('unknown')) return '';
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:v=|\/v\/|embed\/|youtu\.be\/|shorts\/|\/u\/\w\/|watch\?v=)([\w-]{11})/);
  return m ? m[1] : '';
}

/** Windows-safe and PowerShell-safe: no path characters, brackets, quotes, $ or backticks. */
export function safeFileStem(text: string): string {
  return text
    .replace(/[\\/:*?"<>|[\]`$'%{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'quadball';
}

export type FilmQuality = '720' | '1080' | 'best';

export interface DownloadPlan {
  youtubeId: string;
  videoDocId: string;
  label: string;
  /** null = whole video. */
  start: number | null;
  end: number | null;
  quality: FilmQuality;
  folder: string;
}

const FORMAT: Record<FilmQuality, string> = {
  // mp4 video + m4a audio keeps the merge a remux (no re-encode) and plays in every browser.
  '720': 'bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[height<=720]',
  '1080': 'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b[height<=1080]',
  best: 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b',
};

export function filmTag(videoDocId: string, start: number | null): string {
  return `[qr-${videoDocId}@${Math.max(0, Math.floor(start ?? 0))}]`;
}

/** The PowerShell command for a plan. yt-dlp + ffmpeg must be on PATH. */
export function ytDlpCommand(p: DownloadPlan): string {
  const name = `${safeFileStem(p.label)} ${filmTag(p.videoDocId, p.start)}.%(ext)s`;
  const folder = p.folder.replace(/[\\/]+$/, '');
  const parts = [
    'yt-dlp',
    `-f "${FORMAT[p.quality]}"`,
    '--merge-output-format mp4',
  ];
  if (p.start != null || p.end != null) {
    const from = p.start != null ? formatClock(p.start) : '0:00';
    const to = p.end != null ? formatClock(p.end) : 'inf';
    parts.push(`--download-sections "*${from}-${to}"`);
  }
  parts.push(`-o "${folder}\\${name}"`);
  parts.push(`"https://www.youtube.com/watch?v=${p.youtubeId}"`);
  return parts.join(' ');
}

/** Reads the tag back out of a filename. yt-dlp keeps the brackets as typed. */
export function parseFilmTag(fileName: string): { videoDocId: string; clipStart: number } | null {
  const m = fileName.match(/\[qr-([^\]@]+)@(\d+)\]/);
  return m ? { videoDocId: m[1], clipStart: Number(m[2]) } : null;
}

// --- Remembering the last file (Chrome / Edge only) --------------------------
// The File System Access API hands back a handle that can be stored in IndexedDB. Next visit,
// one click (and the browser's own permission prompt) reopens the same file without a picker.
// Firefox and Safari have no handles, so there the page falls back to a plain file input.

type AnyHandle = any;

export const canPickWithHandle = (): boolean =>
  typeof window !== 'undefined' && typeof (window as any).showOpenFilePicker === 'function';

const DB_NAME = 'qr-film';
const STORE = 'handles';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLastHandle(handle: AnyHandle): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(handle, 'last');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Remembering the file is a convenience; failing to is not worth bothering anyone about.
  }
}

export async function loadLastHandle(): Promise<AnyHandle | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get('last');
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/** Opens the picker. Resolves null if the person cancels. */
export async function pickVideoWithHandle(): Promise<{ file: File; handle: AnyHandle } | null> {
  try {
    const [handle] = await (window as any).showOpenFilePicker({
      id: 'qr-film',
      types: [{ description: 'Video', accept: { 'video/*': ['.mp4', '.m4v', '.webm', '.mov', '.mkv'] } }],
      excludeAcceptAllOption: false,
      multiple: false,
    });
    const file: File = await handle.getFile();
    return { file, handle };
  } catch {
    return null;
  }
}

/** Asks the browser for read access again (one prompt), then reads the file. */
export async function reopenHandle(handle: AnyHandle): Promise<File | null> {
  try {
    let perm = await handle.queryPermission?.({ mode: 'read' });
    if (perm !== 'granted') perm = await handle.requestPermission?.({ mode: 'read' });
    if (perm !== 'granted') return null;
    return await handle.getFile();
  } catch {
    return null;
  }
}
