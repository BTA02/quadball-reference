import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface PlayerPickerOption {
  id: string;
  /** Jersey number, shown right-aligned at the end of the row. */
  number?: string | null;
  name: string;
  /** On-pitch position letter (C / K / B / S), shown after the name. */
  pos?: string | null;
  /** Full position name, for tests and scripts to find a player by role. */
  position?: string | null;
  /** A temp player (lib/tempPlayers.ts). */
  temp?: boolean;
}

/** Rows in each section of the grid. Fixed, so the popup is the same size every time. */
const PITCH_ROWS = 4; // C C C K | nobody B B S
const BENCH_ROWS = 12; // up to 24 on the bench before the grid grows

/**
 * The pending-queue player picker. Opens a fixed-size grid under the button instead of a
 * scrolling list: the on-pitch players on top (C C C K down the left, "nobody" then B B S down
 * the right), a line, then the bench in two columns by last name. Nothing
 * scrolls inside it; if it runs off the panel, the panel scrolls down to show it.
 */
export function PlayerPicker({ value, onChange, emptyLabel, groups, onAddTemp, disabled, className, ...rest }: {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  /** The "nobody" choice, first in the grid, also shown when nothing is picked. */
  emptyLabel: string;
  /** [on pitch, bench]. Either may be empty. */
  groups: PlayerPickerOption[][];
  /** Offers "+ Temp player" under the bench, for someone the recorder can't name. */
  onAddTemp?: () => void;
  disabled?: boolean;
  className?: string;
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'onChange'>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [pitch = [], bench = []] = groups;
  const current = [...pitch, ...bench].find(o => o.id === value) || null;

  // Close on a click elsewhere or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Bring the whole grid on screen by scrolling the panel down if it runs off the bottom.
  useLayoutEffect(() => {
    if (open) gridRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  const pick = (id: string | null) => { onChange(id); setOpen(false); };

  /** Name left (initial in a fixed slot so last names line up), position, number right. */
  const row = (o: PlayerPickerOption | null) => {
    if (!o) return <span className="truncate text-gray-400">{emptyLabel}</span>;
    const m = o.name.match(/^(\S+\.)\s+(.+)$/);
    return (
      <span className="flex items-baseline gap-1 w-full min-w-0">
        <span className="flex items-baseline min-w-0 text-gray-900">
          <span className="min-w-6 shrink-0">{m ? m[1] : ''}</span>
          <span className={cn('truncate', o.temp && 'italic')}>{m ? m[2] : o.name}</span>
        </span>
        {o.pos && <span className="shrink-0 text-xs font-semibold text-gray-400">{o.pos}</span>}
        <span className="ml-auto pl-1 shrink-0 font-bold tabular-nums text-gray-500">{o.number?.trim() || ''}</span>
      </span>
    );
  };

  const cell = (o: PlayerPickerOption | null) => (
    <button
      key={o ? o.id : '__none'}
      type="button"
      role="option"
      aria-selected={o ? o.id === value : !current}
      data-picker-option={o ? '' : undefined}
      data-position={o?.position || undefined}
      onClick={() => pick(o ? o.id : null)}
      className={cn(
        'h-7 px-2 rounded text-left text-sm flex items-center min-w-0 hover:bg-gray-100',
        (o ? o.id === value : !current) && 'bg-emerald-50 ring-1 ring-emerald-300',
      )}
    >
      {row(o)}
    </button>
  );

  /** Two columns, filled top to bottom, at least `rows` tall (grows only past 2 x rows). */
  const section = (items: (PlayerPickerOption | null | React.ReactElement)[], rows: number) => (
    <div
      className="grid grid-cols-2 grid-flow-col gap-x-2 gap-y-px"
      style={{ gridTemplateRows: `repeat(${Math.max(rows, Math.ceil(items.length / 2))}, 1.75rem)` }}
    >
      {items.map(o => (React.isValidElement(o) ? o : cell(o as PlayerPickerOption | null)))}
    </div>
  );

  return (
    <div ref={rootRef} className={cn('relative', className)} {...rest}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-1 text-sm border border-gray-300 rounded px-2 py-2 shadow-sm bg-white text-left disabled:opacity-50"
      >
        {row(current)}
        <ChevronDown className="w-4 h-4 shrink-0 text-gray-400" />
      </button>
      {open && (
        <div
          ref={gridRef}
          role="listbox"
          className="absolute right-0 top-full mt-1 z-30 w-[22rem] max-w-[calc(100vw-1rem)] bg-white border border-gray-300 rounded-lg shadow-lg p-2"
        >
          {(() => {
            // On pitch: chasers then keeper down the left; "nobody", the beaters, then the
            // seeker down the right. Padded so the right column starts at the top.
            const left = pitch.filter(o => o.position !== 'beater' && o.position !== 'seeker');
            const right: (PlayerPickerOption | null)[] = [null, ...pitch.filter(o => o.position === 'beater'), ...pitch.filter(o => o.position === 'seeker')];
            const rows = Math.max(PITCH_ROWS, left.length, right.length);
            const filler = Array.from({ length: rows - left.length }, (_, i) => <div key={`pad${i}`} />);
            return section([...left, ...filler, ...right], rows);
          })()}
          <div className="my-2 border-t border-gray-300" role="separator" />
          {section(bench, BENCH_ROWS)}
          {onAddTemp && (
            <button type="button" onClick={() => { setOpen(false); onAddTemp(); }} className="mt-1 h-7 px-2 rounded text-xs font-semibold text-gray-500 hover:text-gray-900 hover:bg-gray-100">
              + Temp player
            </button>
          )}
        </div>
      )}
    </div>
  );
}
