import React, { useMemo, useState } from 'react';
import { CircleCheck, CircleDashed, Plus, TriangleAlert } from 'lucide-react';
import { cn } from '../lib/utils';
import { isPristineComplete, sideCompletion, type CompletionGame } from '../lib/gameCompletion';
import { matchupName, teamFullName, teamShortName, type GameParts } from '../lib/names';
import { GameName } from './ui/GameName';

interface TrackGame extends CompletionGame { id: string; homeTeamId: string; awayTeamId: string; date?: string }
interface TrackVideo { id: string; gameId: string; youtubeId: string }
interface TrackTeam { id: string; name: string; nickname?: string }

export interface TrackFilters { year: string; league: string; division: string; teamId: string }
export const NO_TRACK_FILTERS: TrackFilters = { year: '', league: '', division: '', teamId: '' };

/** What a game's events say about it. */
export interface GameProgress { events: number; needPlayer: number }

type SectionKey = 'complete' | 'incomplete' | 'needsId';
interface Row<V> { game: TrackGame; parts: GameParts; videos: V[]; progress?: GameProgress }

const SECTIONS: { key: SectionKey; title: string; hint: string; icon: React.ReactNode }[] = [
  { key: 'complete', title: 'Complete', hint: 'Both teams fully tracked', icon: <CircleCheck className="w-4 h-4 text-emerald-600" /> },
  { key: 'incomplete', title: 'Incomplete', hint: 'Not tracked yet, or part way', icon: <CircleDashed className="w-4 h-4 text-gray-400" /> },
  { key: 'needsId', title: 'Needs ID', hint: 'Has events with no player, or a temp player', icon: <TriangleAlert className="w-4 h-4 text-amber-600" /> },
];

const unique = (values: (string | undefined)[]) => [...new Set(values.filter((v): v is string => !!v))];

/** The Track tab's front page: every game with a video, in three sections, grouped by tournament. */
export function TrackGames<V extends TrackVideo>({ games, videos, teams, describeGame, progress, progressLoaded, filters, onFiltersChange, onOpen, onAddGame, onSignIn }: {
  games: TrackGame[];
  videos: V[];
  teams: TrackTeam[];
  describeGame: (g: any) => GameParts;
  progress: Map<string, GameProgress>;
  /** False until events have loaded; until then nothing can be called Needs ID. */
  progressLoaded: boolean;
  filters: TrackFilters;
  onFiltersChange: (f: TrackFilters) => void;
  onOpen: (video: V) => void;
  /** Signed in: opens the Add a game dialog. */
  onAddGame?: () => void;
  /** Signed out: the same button asks them to sign in instead. */
  onSignIn?: () => void;
}) {
  // Phones show one section at a time; wider screens show all three.
  const [phoneSection, setPhoneSection] = useState<SectionKey>('complete');
  const teamById = useMemo(() => new Map(teams.map(t => [t.id, t])), [teams]);

  const rows = useMemo<Row<V>[]>(() => {
    const byGame = new Map<string, V[]>();
    // The stored lists hold a few games and videos twice; the later entry has more filled in.
    new Map(videos.map(v => [v.id, v])).forEach(v => byGame.set(v.gameId, [...(byGame.get(v.gameId) || []), v]));
    return [...new Map(games.map(g => [g.id, g])).values()].filter(g => byGame.has(g.id)).map(game => ({
      game, parts: describeGame(game), videos: byGame.get(game.id)!, progress: progress.get(game.id),
    }));
  }, [games, videos, describeGame, progress]);

  const passes = (r: Row<V>, skip?: keyof TrackFilters) =>
    (skip === 'year' || !filters.year || r.parts.year === filters.year)
    && (skip === 'league' || !filters.league || r.parts.league === filters.league)
    && (skip === 'division' || !filters.division || r.parts.division === filters.division)
    && (skip === 'teamId' || !filters.teamId || r.game.homeTeamId === filters.teamId || r.game.awayTeamId === filters.teamId);
  // Each dropdown lists only what the other filters leave.
  const optionsFor = (key: 'year' | 'league' | 'division') => unique(rows.filter(r => passes(r, key)).map(r => r.parts[key])).sort();
  const teamOptions = unique(rows.filter(r => passes(r, 'teamId')).flatMap(r => [r.game.homeTeamId, r.game.awayTeamId]))
    .map(id => ({ value: id, label: teamFullName(teamById.get(id)) })).sort((a, b) => a.label.localeCompare(b.label));
  const asOptions = (values: string[]) => values.map(v => ({ value: v, label: v }));

  const sections = useMemo(() => {
    const out: Record<SectionKey, Row<V>[]> = { complete: [], incomplete: [], needsId: [] };
    rows.filter(r => passes(r)).forEach(r => {
      out[r.progress?.needPlayer ? 'needsId' : isPristineComplete(r.game) ? 'complete' : 'incomplete'].push(r);
    });
    return out;
  }, [rows, filters]);

  const select = (key: keyof TrackFilters, label: string, all: string, options: { value: string; label: string }[]) => (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-xs font-semibold text-gray-500">{label}</span>
      <select
        value={filters[key]}
        onChange={e => onFiltersChange({ ...filters, [key]: e.target.value })}
        className="w-full bg-white border border-gray-300 rounded-lg px-2.5 py-2 text-sm"
      >
        <option value="">{all}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );

  return (
    <div className="flex flex-col gap-4 pb-8">
      {(onAddGame || onSignIn) && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-gray-500 min-w-0">Pick a game to watch or track. Not here yet? Add it.</p>
          <button
            type="button"
            data-tour="add-game-button"
            onClick={onAddGame || onSignIn}
            title={onAddGame ? 'Add a game from its YouTube video' : 'Sign in to add a game'}
            className="shrink-0 flex items-center gap-1.5 px-3 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" /> {onAddGame ? 'Add a game' : 'Sign in to add a game'}
          </button>
        </div>
      )}
      <div data-tour="track-filters" className="grid grid-cols-2 md:grid-cols-[1fr_1fr_1fr_2fr_auto] gap-3 items-end">
        {select('year', 'Season', 'All seasons', asOptions(optionsFor('year').reverse()))}
        {select('league', 'League', 'All leagues', asOptions(optionsFor('league')))}
        {select('division', 'Division', 'All divisions', asOptions(optionsFor('division')))}
        {select('teamId', 'Team', 'All teams', teamOptions)}
        {Object.values(filters).some(Boolean) && (
          <button
            type="button"
            onClick={() => onFiltersChange(NO_TRACK_FILTERS)}
            className="px-3 py-2 text-sm font-semibold text-red-600 rounded-lg hover:bg-red-50"
          >
            Clear
          </button>
        )}
      </div>

      <div className="lg:hidden flex rounded-lg border border-gray-300 bg-white overflow-hidden" role="tablist">
        {SECTIONS.map(s => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={phoneSection === s.key}
            onClick={() => setPhoneSection(s.key)}
            className={cn('flex-1 px-1 py-2 text-xs font-semibold', phoneSection === s.key ? 'bg-gray-800 text-white' : 'text-gray-600')}
          >
            {s.title} {sections[s.key].length}
          </button>
        ))}
      </div>

      <div data-tour="track-sections" className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {SECTIONS.map(s => (
          <section key={s.key} data-section={s.key} data-tour={`track-section-${s.key}`} className={cn(phoneSection !== s.key && 'max-lg:hidden', 'min-w-0 bg-white border border-gray-200 rounded-xl overflow-hidden flex flex-col max-h-[75vh] lg:max-h-none lg:h-[calc(100vh-14rem)] lg:min-h-96')}>
            <header className="px-4 py-3 border-b border-gray-200 shrink-0">
              <h2 className="flex items-center gap-2 text-base font-bold text-gray-900">
                {s.icon} {s.title}
                <span className="ml-auto text-sm font-semibold text-gray-500 tabular-nums">{sections[s.key].length}</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">{s.hint}</p>
            </header>
            <div className="overflow-y-auto custom-scrollbar flex-1 min-h-0">
              {sections[s.key].length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-gray-500">
                  {s.key === 'needsId' && !progressLoaded ? 'Checking events…' : 'No games here.'}
                </p>
              ) : groupByTournament(sections[s.key]).map(group => (
                <div key={group.key}>
                  <h3 className="sticky top-0 z-10 px-4 py-1.5 bg-gray-50 border-b border-gray-200 text-xs font-bold text-gray-800 flex">
                    <GameName parts={{ ...group.parts, tournament: group.parts.tournament || 'No tournament', game: undefined }} omit={filters.year ? ['year'] : undefined} />
                  </h3>
                  {group.rows.flatMap(r => r.videos.map((video, i) => (
                    <GameRow key={video.id} row={r} video={video} part={r.videos.length > 1 ? i + 1 : 0} section={s.key} known={progressLoaded} teamById={teamById} onOpen={() => onOpen(video)} />
                  )))}
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Tournament blocks, newest season first, then newest games; games inside by date, then name. */
function groupByTournament<V>(rows: Row<V>[]) {
  const groups = new Map<string, { key: string; parts: GameParts; rows: Row<V>[]; latest: string }>();
  for (const r of rows) {
    const { year, league, division, tournament } = r.parts;
    const key = [year, league, division, tournament].join('|');
    const group = groups.get(key) || { key, parts: r.parts, rows: [], latest: '' };
    group.rows.push(r);
    if ((r.game.date || '') > group.latest) group.latest = r.game.date!;
    groups.set(key, group);
  }
  for (const g of groups.values()) {
    g.rows.sort((a, b) => (b.game.date || '').localeCompare(a.game.date || '')
      || (a.parts.game || '').localeCompare(b.parts.game || '', undefined, { numeric: true }));
  }
  return [...groups.values()].sort((a, b) =>
    (b.parts.year || '').localeCompare(a.parts.year || '')
    || b.latest.localeCompare(a.latest)
    || Number(!!b.parts.tournament) - Number(!!a.parts.tournament)
    || a.key.localeCompare(b.key));
}

function GameRow<V extends TrackVideo>({ row, video, part, section, known, teamById, onOpen }: {
  row: Row<V>; video: V; part: number; section: SectionKey; known: boolean; teamById: Map<string, TrackTeam>; onOpen: () => void;
}) {
  const { game, parts, progress } = row;
  const home = teamById.get(game.homeTeamId);
  const away = teamById.get(game.awayTeamId);
  const doneTeams = (['home', 'away'] as const).filter(side => sideCompletion(game, side) !== 'none')
    .map(side => teamShortName(side === 'home' ? home : away));

  let status = '';
  if (section === 'needsId') status = `${progress!.needPlayer} event${progress!.needPlayer === 1 ? '' : 's'}`;
  else if (section === 'incomplete') {
    status = doneTeams.length === 2 ? 'Missing subs'
      : doneTeams.length === 1 ? `${doneTeams[0]} done`
        : !known ? '' : progress?.events ? 'In progress' : 'Not started';
  }
  const detail = [parts.game, part ? `Video ${part}` : '', game.date && new Date(`${game.date}T12:00:00`).toLocaleDateString()].filter(Boolean).join(' · ');

  return (
    <button type="button" onClick={onOpen} className="w-full px-4 py-2 flex items-center gap-3 text-left border-b border-gray-100 hover:bg-gray-50">
      <img
        src={`https://img.youtube.com/vi/${video.youtubeId}/mqdefault.jpg`}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        className="w-14 h-8 rounded bg-gray-800 object-cover shrink-0"
      />
      <span className="flex-1 min-w-0">
        <span className="block truncate text-sm font-bold text-gray-900" title={`${teamFullName(home)} vs. ${teamFullName(away)}`}>{matchupName(home, away)}</span>
        {detail && <span className="block truncate text-xs text-gray-500">{detail}</span>}
      </span>
      {status && (
        <span className={cn('shrink-0 text-xs font-semibold', section === 'needsId' ? 'inline-flex items-center gap-1 text-amber-800' : status === 'Not started' ? 'text-gray-400' : 'text-gray-600')}>
          {section === 'needsId' && <TriangleAlert className="w-3.5 h-3.5" />}{status}
        </span>
      )}
    </button>
  );
}
