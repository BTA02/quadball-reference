// Watch-page bookmarks: private to the person who made them.
//
// Signed in (Google): stored in Firestore at filmBookmarks/{uid}/videos/{key}. The rules let only
// that uid read or write it, so nobody else (moderators and admins included) can see them.
// Signed out: kept in this browser's localStorage, and moved into the account on next sign-in.
//
// The key is the game's video when the file carries a [qr-…] tag (see filmSource.ts), and times are
// stored in YouTube-video time. So a file with a different clip range, or the same game on
// another computer, finds the same bookmarks. An untagged file is keyed by its name and size.

import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';

export interface FilmBookmark { id: string; t: number; note: string }

/** Stored shape: t is source time (YouTube time for a tagged file, file time otherwise). */
interface StoredDoc { items: FilmBookmark[]; label?: string }

export const bookmarkKeyForVideo = (videoDocId: string) => `v_${videoDocId.replace(/[^\w-]/g, '_')}`;

export function bookmarkKeyFor(file: File, tag: { videoDocId: string } | null): string {
  if (tag) return bookmarkKeyForVideo(tag.videoDocId);
  return `f_${file.name.replace(/[^\w.-]/g, '_').slice(0, 120)}_${file.size}`;
}

const localKey = (key: string) => `qr_film_bookmarks:${key}`;

function readLocal(key: string): FilmBookmark[] {
  try {
    const v = JSON.parse(localStorage.getItem(localKey(key)) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const sortByTime = (items: FilmBookmark[]) => [...items].sort((a, b) => a.t - b.t);

function mergeById(a: FilmBookmark[], b: FilmBookmark[]): FilmBookmark[] {
  const byId = new Map<string, FilmBookmark>();
  [...a, ...b].forEach(x => byId.set(x.id, x));
  return sortByTime([...byId.values()]);
}

/**
 * @param uid    a signed-in (non-anonymous) uid, or null to keep bookmarks in this browser
 * @param offset seconds to add to file time to get stored time (where a tagged file starts, else 0)
 */
export function useFilmBookmarks(key: string | null, uid: string | null, offset: number, label: string) {
  const [stored, setStored] = useState<FilmBookmark[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<FilmBookmark[]>([]);

  const ref = key && uid ? doc(db, 'filmBookmarks', uid, 'videos', key) : null;
  const refPath = ref?.path || '';

  // Load whenever the file or the account changes.
  useEffect(() => {
    if (!key) { setStored([]); latest.current = []; return; }
    const local = readLocal(key);
    if (!uid) { setStored(local); latest.current = local; setError(''); return; }
    let cancelled = false;
    setLoading(true);
    getDoc(doc(db, 'filmBookmarks', uid, 'videos', key))
      .then(async snap => {
        if (cancelled) return;
        const cloud = ((snap.data() as StoredDoc | undefined)?.items || []) as FilmBookmark[];
        // Anything made while signed out moves into the account, then leaves this browser.
        const merged = local.length ? mergeById(cloud, local) : sortByTime(cloud);
        setStored(merged);
        latest.current = merged;
        setError('');
        if (local.length) {
          await setDoc(doc(db, 'filmBookmarks', uid, 'videos', key), { items: merged, label, updatedAt: serverTimestamp() });
          localStorage.removeItem(localKey(key));
        }
      })
      .catch(() => {
        if (cancelled) return;
        setStored(local);
        latest.current = local;
        setError('Couldn’t reach your saved bookmarks, so these are kept in this browser for now.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [key, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(() => {
    if (pending.current) { clearTimeout(pending.current); pending.current = null; }
    if (!key) return;
    const items = latest.current;
    if (!uid || error) {
      localStorage.setItem(localKey(key), JSON.stringify(items));
      return;
    }
    setDoc(doc(db, 'filmBookmarks', uid, 'videos', key), { items, label, updatedAt: serverTimestamp() })
      .catch(() => {
        localStorage.setItem(localKey(key), JSON.stringify(items));
        setError('Couldn’t save to your account, so these are kept in this browser for now.');
      });
  }, [key, uid, label, error]);

  // Typing a note writes once it pauses rather than on every keystroke.
  const save = useCallback((next: FilmBookmark[], debounce = false) => {
    latest.current = next;
    setStored(next);
    if (pending.current) clearTimeout(pending.current);
    if (debounce) pending.current = setTimeout(flush, 600);
    else flush();
  }, [flush]);

  // Don't lose a half-typed note when the file changes or the page closes.
  useEffect(() => () => { if (pending.current) flush(); }, [refPath, flush]);
  useEffect(() => {
    const onHide = () => { if (pending.current) flush(); };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [flush]);

  const bookmarks = stored.map(b => ({ ...b, t: b.t - offset }));
  const add = (fileTime: number) => save(sortByTime([...latest.current, { id: `${Date.now()}`, t: fileTime + offset, note: '' }]));
  const setNote = (id: string, note: string) => save(latest.current.map(b => (b.id === id ? { ...b, note } : b)), true);
  const remove = (id: string) => save(latest.current.filter(b => b.id !== id));

  return { bookmarks, add, setNote, remove, loading, error, where: (uid && !error ? 'account' : 'browser') as 'account' | 'browser' };
}
