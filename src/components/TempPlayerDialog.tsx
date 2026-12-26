import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export interface TempPlayerDialogProps {
  /** "Temp A" */
  name: string;
  teamName: string;
  teamColor: string;
  /** Adding a new temp, or changing one that exists. */
  mode: 'add' | 'edit';
  number: string;
  /** Edit only: how many recorded events the temp has. */
  eventCount?: number;
  /** Edit only: the team's real players, for "Who is it?". */
  roster?: { id: string; label: string }[];
  onSaveNumber: (number: string) => void;
  onResolve?: (playerId: string) => void;
  /** Edit only, and only for a temp nothing refers to. */
  onRemove?: () => void;
  onClose: () => void;
}

/** The one small popup for temp players: add one, change its number, or say who it was. */
export function TempPlayerDialog({
  name, teamName, teamColor, mode, number: initialNumber, eventCount = 0, roster = [], onSaveNumber, onResolve, onRemove, onClose,
}: TempPlayerDialogProps) {
  const [number, setNumber] = useState(initialNumber);
  const [realId, setRealId] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[100] bg-black/30 flex items-center justify-center p-4" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={name} className="w-72 bg-white rounded-lg shadow-xl border border-gray-200 p-3 flex flex-col gap-3">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-bold text-gray-900 shrink-0">{mode === 'add' ? `Add ${name}` : name}</h3>
          <span className="text-xs font-semibold truncate" style={{ color: teamColor }}>{teamName}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto self-center text-gray-400 hover:text-gray-700"><X className="w-4 h-4" /></button>
        </div>

        <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); onSaveNumber(number.trim()); }}>
          <label htmlFor="temp-number" className="w-16 shrink-0 text-xs font-semibold text-gray-500">Number</label>
          <input
            id="temp-number"
            autoFocus
            value={number}
            onChange={e => setNumber(e.target.value)}
            inputMode="numeric"
            maxLength={4}
            placeholder="Optional"
            className="flex-1 min-w-0 text-sm border border-gray-300 rounded px-2 py-1.5"
          />
          <button type="submit" disabled={mode === 'edit' && number.trim() === initialNumber} className="px-3 py-1.5 text-sm font-bold rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:bg-gray-200 disabled:text-gray-400">
            {mode === 'add' ? 'Add' : 'Save'}
          </button>
        </form>

        {mode === 'edit' && onResolve && (
          <div className="border-t border-gray-200 pt-3 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="temp-real" className="w-16 whitespace-nowrap shrink-0 text-xs font-semibold text-gray-500">Who is it?</label>
              <select id="temp-real" value={realId} onChange={e => setRealId(e.target.value)} className="flex-1 min-w-0 text-sm border border-gray-300 rounded px-1.5 py-1.5 bg-white">
                <option value="">Pick a player</option>
                {roster.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
            {realId ? (
              <button type="button" onClick={() => onResolve(realId)} className="py-1.5 text-sm font-bold rounded bg-emerald-600 hover:bg-emerald-700 text-white">
                {eventCount ? `Move ${eventCount} event${eventCount === 1 ? '' : 's'}` : `Replace ${name}`}
              </button>
            ) : (
              <p className="text-xs text-gray-500">Not listed? Add them to the roster on the Manage tab first.</p>
            )}
          </div>
        )}

        {onRemove && (
          <button type="button" onClick={onRemove} className="self-start text-xs font-semibold text-red-600 hover:underline">Remove {name}</button>
        )}
      </div>
    </div>
  );
}
