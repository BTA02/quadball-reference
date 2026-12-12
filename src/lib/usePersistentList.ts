import { useCallback, useEffect, useState } from 'react';

function read<T>(key: string): T[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * A list kept in localStorage under `key`, or in memory only while `key` is null.
 *
 * Used for a game's unsaved drafts and pins. Scoping the key to the video does two jobs:
 * a refresh no longer throws away queued work, and drafts from one game can't follow the
 * recorder into the next game and be saved there.
 */
export function usePersistentList<T>(key: string | null) {
  const [state, setState] = useState<{ key: string | null; items: T[] }>(() => ({ key, items: key ? read<T>(key) : [] }));

  // Swap lists during render rather than in an effect, so there is never a frame in which
  // the previous game's items are shown (or saved) under the new key.
  let current = state;
  if (state.key !== key) {
    current = { key, items: key ? read<T>(key) : [] };
    setState(current);
  }

  useEffect(() => {
    if (!current.key) return;
    try {
      if (current.items.length) localStorage.setItem(current.key, JSON.stringify(current.items));
      else localStorage.removeItem(current.key);
    } catch {
      /* storage full or unavailable — the list still works for this page load */
    }
  }, [current.key, current.items]);

  const setItems = useCallback((next: T[] | ((prev: T[]) => T[])) => {
    setState(prev => ({ ...prev, items: typeof next === 'function' ? next(prev.items) : next }));
  }, []);

  return [current.items, setItems] as const;
}
