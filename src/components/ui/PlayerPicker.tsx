import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface PlayerPickerOption {
  id: string;
  /** Jersey number, shown first in its own column. */
  number?: string | null;
  name: string;
  /** On-pitch position letter (C / K / B / S), shown after the name. */
  pos?: string | null;
  /** Full position name, for tests and scripts to find a player by role. */
  position?: string | null;
}

/**
 * The pending-queue player picker. A native <select> opens wherever the browser likes (upwards
 * near the bottom of the screen, scrolled to the current pick), so this one always opens
 * downwards with the top of the list showing: on-pitch players first, a line, then the bench.
 * Opening scrolls the list into view inside its panel if it would run off the bottom.
 */
export function PlayerPicker({ value, onChange, emptyLabel, groups, disabled, className, ...rest }: {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  /** The "nobody" choice at the top of the list, also shown when nothing is picked. */
  emptyLabel: string;
  /** Option groups, top to bottom, with a divider between non-empty ones (on pitch, bench). */
  groups: PlayerPickerOption[][];
  disabled?: boolean;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shown = groups.filter(g => g.length > 0);
  const current = shown.flat().find(o => o.id === value) || null;

  // Close on a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Always start at the top, and bring the whole list on screen by scrolling the panel down.
  useLayoutEffect(() => {
    if (!open || !listRef.current) return;
    listRef.current.scrollTop = 0;
    listRef.current.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const pick = (id: string | null) => { onChange(id); setOpen(false); };

  const row = (o: PlayerPickerOption | null) => (
    <span className="flex items-baseline gap-2 min-w-0">
      <span className="w-6 shrink-0 text-right font-bold tabular-nums text-gray-500">{o?.number?.trim() || ''}</span>
      {o ? (() => {
        // "C. Castilaw": the initial gets a fixed-width slot so last names start in one column.
        const m = o.name.match(/^(\S+\.)\s+(.+)$/);
        return (
          <span className="flex items-baseline min-w-0 text-gray-900">
            <span className="min-w-6 shrink-0">{m ? m[1] : ''}</span>
            <span className="truncate">{m ? m[2] : o.name}</span>
          </span>
        );
      })() : <span className="truncate text-gray-400">{emptyLabel}</span>}
      {o?.pos && <span className="shrink-0 text-xs font-semibold text-gray-400">{o.pos}</span>}
    </span>
  );

  return (
    <div ref={rootRef} className={cn('relative', className)} {...rest}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-1 text-sm border border-gray-300 rounded px-1.5 py-2 shadow-sm bg-white text-left disabled:opacity-50"
      >
        {row(current)}
        <ChevronDown className="w-4 h-4 shrink-0 text-gray-400" />
      </button>
      {open && (
        <div
          ref={listRef}
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-30 max-h-[50vh] overflow-y-auto bg-white border border-gray-300 rounded shadow-lg py-1 text-sm"
        >
          <button type="button" role="option" aria-selected={!current} onClick={() => pick(null)}
            className={cn('w-full px-1.5 py-1.5 text-left hover:bg-gray-100', !current && 'bg-gray-50')}>
            {row(null)}
          </button>
          {shown.map((g, gi) => (
            <React.Fragment key={gi}>
              {/* The first group follows "nobody" directly; later ones (the bench) get a line. */}
              {gi > 0 && <div className="my-1 border-t border-gray-300" role="separator" />}
              {g.map(o => (
                <button
                  key={o.id}
                  type="button"
                  role="option"
                  aria-selected={o.id === value}
                  data-picker-option=""
                  data-position={o.position || undefined}
                  onClick={() => pick(o.id)}
                  className={cn('w-full px-1.5 py-1.5 text-left hover:bg-gray-100', o.id === value && 'bg-emerald-50')}
                >
                  {row(o)}
                </button>
              ))}
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
