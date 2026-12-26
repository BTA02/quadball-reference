// How a local video file on the Watch page is tied to a game, and to that game's event times.
//
// Events are stored in the time of the game's online video. A file on disk can start anywhere in it,
// so a link is the game's video plus the file's start: event time - start = time in the file. It's
// constant for the whole file, so lining up one moment lines up all of them.
//
// The start comes from, in order: the first whistle (or another moment) the person points out, a
// `[qr-<video doc id>@<start seconds>]` tag in the filename, or a guess from the file's length. The
// conversion only lives in this browser session. Nothing is written to the game or its events.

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

/** "1:02:03", "2:03", "63.5" -> seconds, or null if it isn't a time. */
export function parseClock(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length > 3 || !parts.every((p, i) => (i === parts.length - 1 ? /^\d+(\.\d+)?$/ : /^\d+$/).test(p))) return null;
  return parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

/** Reads the game and start time out of a tagged filename. */
export function parseFilmTag(fileName: string): { videoDocId: string; clipStart: number } | null {
  const m = fileName.match(/\[qr-([^\]@]+)@(\d+)\]/);
  return m ? { videoDocId: m[1], clipStart: Number(m[2]) } : null;
}

/** What someone set for one file, kept for this browser session. `start` stays null until
 * the times are lined up. An empty `videoDocId` means they chose to go without a game. */
export interface FilmLink { videoDocId: string; start: number | null }

const linkKey = (f: File) => `qr_film_link:${f.name}_${f.size}`;

export function readFilmLink(f: File): FilmLink | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(linkKey(f)) || 'null');
    return v && typeof v.videoDocId === 'string' ? { videoDocId: v.videoDocId, start: Number.isFinite(v.start) ? v.start : null } : null;
  } catch {
    return null;
  }
}

export function saveFilmLink(f: File, link: FilmLink | null): void {
  if (link) sessionStorage.setItem(linkKey(f), JSON.stringify(link));
  else sessionStorage.removeItem(linkKey(f));
}

export type StartSource = 'set' | 'tag' | 'whole' | 'unknown';

/**
 * Where the file starts in the game's online video. `lastEvent` is the time of the game's last
 * event (null = none, or not loaded). A file long enough to hold it is probably the whole video,
 * whatever start its name claims, but it could also be a clip with extra footage: 'whole' is a guess.
 */
export function filmStart(set: number | null, tagStart: number | null, duration: number, lastEvent: number | null): { start: number | null; source: StartSource } {
  if (set != null) return { start: set, source: 'set' };
  const whole = lastEvent != null && duration > 0 && duration >= lastEvent;
  if (tagStart != null && !(whole && tagStart > 60)) return { start: tagStart, source: 'tag' };
  return whole ? { start: 0, source: 'whole' } : { start: null, source: 'unknown' };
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
