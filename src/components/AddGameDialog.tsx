import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Field, fieldClass } from './manage/ManageKit';

/** Everything needed to make a game and its video. Empty strings mean "not set". */
export interface NewGameInput {
  youtube: string;
  homeTeamId: string;
  awayTeamId: string;
  tournamentId: string;
  seasonId: string;
  leagueId: string;
  division: string;
  date: string;
  tag: string;
}

export const EMPTY_NEW_GAME: NewGameInput = {
  youtube: '', homeTeamId: '', awayTeamId: '', tournamentId: '', seasonId: '', leagueId: '', division: '', date: '', tag: '',
};

type Option = { value: string; label: string };

/**
 * "Add a game" from the Track tab, for anyone signed in.
 *
 * The same fields as Manage > Games, minus the admin's game ID override. A game needs a video,
 * two teams, and something to file it under: a tournament, or failing that a season, or failing
 * that a league. The tournament wins when more than one is picked (see addGame in App.tsx).
 */
export function AddGameDialog({ teams, tournaments, seasons, leagues, saving, onSubmit, onClose }: {
  teams: Option[];
  tournaments: Option[];
  seasons: Option[];
  leagues: { id: string; name: string; divisions?: string[] }[];
  saving: boolean;
  /** Resolves true when the game was added (the dialog then closes itself). */
  onSubmit: (input: NewGameInput) => Promise<boolean>;
  onClose: () => void;
}) {
  const [data, setData] = useState<NewGameInput>(EMPTY_NEW_GAME);
  const set = (patch: Partial<NewGameInput>) => setData(d => ({ ...d, ...patch }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const divisions = leagues.find(l => l.id === data.leagueId)?.divisions;
  const filed = !!(data.tournamentId || data.seasonId || data.leagueId);
  const sameTeam = !!data.homeTeamId && data.homeTeamId === data.awayTeamId;
  const canSubmit = !!data.youtube.trim() && !!data.homeTeamId && !!data.awayTeamId && !sameTeam && filed && !saving;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (await onSubmit(data)) onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] bg-black/30 flex items-start sm:items-center justify-center p-4 overflow-y-auto" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <form
        data-tour="add-game-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Add a game"
        onSubmit={submit}
        className="w-full max-w-2xl bg-white rounded-xl shadow-xl border border-gray-200 p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">Add a game</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 text-gray-400 hover:text-gray-700 rounded"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-gray-500 -mt-2">
          Search the Tracker list first, in case someone already added it. Once it's added, anyone signed in can open it and start recording.
        </p>

        <div data-tour="add-game-link">
          <Field label="YouTube link or video ID *">
            <input type="text" autoFocus value={data.youtube} onChange={e => set({ youtube: e.target.value })} placeholder="https://www.youtube.com/watch?v=..." className={fieldClass()} />
          </Field>
        </div>

        <div data-tour="add-game-teams" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Home team *">
            <select value={data.homeTeamId} onChange={e => set({ homeTeamId: e.target.value })} className={fieldClass()}>
              <option value="">Select...</option>
              {teams.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Away team *">
            <select value={data.awayTeamId} onChange={e => set({ awayTeamId: e.target.value })} className={fieldClass(sameTeam)}>
              <option value="">Select...</option>
              {teams.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Field>
        </div>

        <div data-tour="add-game-event" className="flex flex-col gap-3">
          <p className="text-xs text-gray-500">
            <span className="font-semibold text-gray-700">Where it was played *</span>: pick the tournament if there is one; it brings its season and league with it. Otherwise pick a season, or just a league.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Tournament">
              <select value={data.tournamentId} onChange={e => set({ tournamentId: e.target.value })} className={fieldClass()}>
                <option value="">None</option>
                {tournaments.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="Season">
              <select value={data.seasonId} disabled={!!data.tournamentId} onChange={e => set({ seasonId: e.target.value })} className={fieldClass(false, 'disabled:opacity-50')}>
                <option value="">None</option>
                {seasons.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Field>
            <Field label="League">
              <select value={data.leagueId} disabled={!!(data.tournamentId || data.seasonId)} onChange={e => set({ leagueId: e.target.value, division: '' })} className={fieldClass(false, 'disabled:opacity-50')}>
                <option value="">None</option>
                {leagues.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </Field>
            <Field label="Division">
              {divisions?.length ? (
                <select value={data.division} disabled={!!(data.tournamentId || data.seasonId)} onChange={e => set({ division: e.target.value })} className={fieldClass(false, 'disabled:opacity-50')}>
                  <option value="">None</option>
                  {divisions.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              ) : (
                <input type="text" value={data.division} disabled={!!(data.tournamentId || data.seasonId)} onChange={e => set({ division: e.target.value })} className={fieldClass(false, 'disabled:opacity-50')} />
              )}
            </Field>
          </div>
        </div>

        <div data-tour="add-game-details" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Date">
            <input type="date" value={data.date} onChange={e => set({ date: e.target.value })} className={fieldClass()} />
          </Field>
          <Field label="Game" hint="(e.g. Pool Play 3, Semifinal)">
            <input type="text" value={data.tag} onChange={e => set({ tag: e.target.value })} className={fieldClass()} />
          </Field>
        </div>

        {sameTeam && <p className="text-xs font-semibold text-amber-700">Home and away are the same team.</p>}

        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-bold text-gray-500 hover:text-gray-900 rounded-lg">Cancel</button>
          <button type="submit" disabled={!canSubmit} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-sm font-bold rounded-lg transition-colors">
            {saving ? 'Adding...' : 'Add game'}
          </button>
        </div>
      </form>
    </div>
  );
}
