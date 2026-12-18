import React, { useMemo, useState } from 'react';
import { Search, ArrowUpRight } from 'lucide-react';
import { computeExtendedStats } from '../lib/statsComputations';
import { onlySidesWithTrackedSubs, ClusterResult, ClusterMember } from '../lib/playerClusters';
import {
  defaultGroupResult, Group, GROUP_COLORS, GROUP_LETTERS, GROUP_LABELS, DEFAULT_MIN_MINUTES, Marker,
} from './PlaystyleClusters';
import { ScoringProfile, scoringCounts, sumCounts } from './ui/ScoringProfile';
import { cn } from './ui/StatsTable';

interface Player { id: string; firstName: string; lastName: string; [k: string]: any; }
interface GameEvent { id: string; type: string; playerId?: string; gameId?: string; [k: string]: any; }

const GROUPS: Group[] = ['quadball', 'scoring', 'beater'];

const NEEDS: Record<Group, string> = {
  quadball: `${DEFAULT_MIN_MINUTES.quadball}+ minutes as a chaser or keeper in games with tracked subs`,
  scoring: `${DEFAULT_MIN_MINUTES.scoring}+ minutes and 5+ goals, misses and assists in games where the shot/dunk tags are filled in`,
  beater: `${DEFAULT_MIN_MINUTES.beater}+ minutes as a beater in games with tracked subs`,
};

function displayName(p: Player): string {
  return [p.preferredName || p.firstName, p.lastName].filter(Boolean).join(' ');
}

/** One analysis (Chasers & Keepers, Scoring Styles or Beaters) seen from one player. */
function StyleCard({ group, result, playerId, onPlayerSelect }: {
  group: Group; result: ClusterResult | null; playerId: string; onPlayerSelect?: (id: string) => void;
}) {
  const me = result?.members.find(m => m.id === playerId);
  if (!result || !me) {
    return (
      <div className="border border-gray-200 rounded-lg p-3 space-y-1">
        <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{GROUP_LABELS[group]}</div>
        <div className="text-xs text-gray-500">Not in this pool. It needs {NEEDS[group]}.</div>
      </div>
    );
  }
  const profile = result.profiles[me.cluster];
  const name = profile.archetype ? profile.archetype.name : profile.suggestedName;
  // Their own stats, strongest first: what makes this player this player.
  const traits = result.features.map((f, j) => ({ f, j, z: me.z[j] })).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  // Closest players in the same stat space, whatever group they landed in.
  const similar = result.members
    .filter(m => m.id !== me.id)
    .map(m => ({ m, d: Math.sqrt(m.z.reduce((s, v, j) => s + (v - me.z[j]) ** 2, 0)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);
  const typical = profile.members.findIndex(m => m.id === me.id);
  return (
    <div className="border border-gray-200 rounded-lg p-3 space-y-2.5">
      <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">{GROUP_LABELS[group]}</div>
      <div className="flex items-start gap-2">
        <svg width={14} height={14} className="mt-0.5 shrink-0"><Marker shape={me.cluster} x={7} y={7} r={5.5} fill={GROUP_COLORS[me.cluster]} /></svg>
        <div className="min-w-0">
          <div className="font-bold text-gray-900 text-sm leading-tight">{name}</div>
          <div className="text-[11px] text-gray-500" title={profile.archetype?.description}>
            Group {GROUP_LETTERS[me.cluster]} of {result.k} · {profile.size} players ·{' '}
            {me.silhouette < 0 ? 'borderline, close to another group' : typical < Math.ceil(profile.size / 3) ? 'a typical member' : 'a member'}
          </div>
          {profile.archetype && <div className="text-[11px] text-gray-600 mt-0.5">{profile.archetype.description}</div>}
        </div>
      </div>
      <div className="space-y-1">
        {traits.map(({ f, j, z }) => {
          const raw = me.raw[j];
          const w = Math.min(100, Math.abs(z) / 2 * 100);
          return (
            <div key={f.key} className="flex items-center gap-2 text-[11px]" title={`${f.name}. Pool average ${f.format ? f.format(result.poolMeans[j]) : result.poolMeans[j].toFixed(2)}`}>
              <span className="w-[4.5rem] font-mono text-gray-500 whitespace-nowrap">{f.label}</span>
              <span className="w-12 text-right font-mono text-gray-900">{raw == null ? '–' : f.format ? f.format(raw) : raw.toFixed(2)}</span>
              <div className="flex-1 h-2 bg-gray-100 rounded-full relative">
                <div className="absolute top-0 h-2 rounded-full" style={{ width: `${w / 2}%`, left: z >= 0 ? '50%' : `${50 - w / 2}%`, background: z >= 0 ? '#257de0' : '#f47230' }} />
                <div className="absolute left-1/2 top-[-2px] w-px h-3 bg-gray-300" />
              </div>
              <span className="w-28 text-gray-600 truncate">{Math.abs(z) < 0.5 ? 'about average' : z > 0 ? f.high : f.low}</span>
            </div>
          );
        })}
      </div>
      <div className="text-[11px] text-gray-500 pt-1 border-t border-gray-100">
        Plays most like{' '}
        {similar.map(({ m }, i) => (
          <span key={m.id}>
            {i > 0 && (i === similar.length - 1 ? ' and ' : ', ')}
            <button onClick={() => onPlayerSelect?.(m.id)} className="text-blue-600 hover:underline">{m.name}</button>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The Lists page's Player Profile tab: pick a player, see where each playstyle analysis puts
 * them and why, with their Scoring Profile (shot vs drive chances) underneath.
 */
export default function PlayerStyleProfile({
  players, events: completeEvents, games: completeGames, widerPools, filters, search, hiddenPlayerIds, onPlayerSelect,
}: {
  players: Player[]; events: GameEvent[]; games: any[]; filters: any; search: string;
  widerPools?: Record<'public' | 'all', { events: GameEvent[]; games: any[] }>;
  hiddenPlayerIds: Set<string>;
  onPlayerSelect?: (id: string) => void;
}) {
  // Same pool as the Playstyle Groups tab's default: every game, sides with tracked subs.
  const baseEvents = widerPools ? widerPools.all.events : completeEvents;
  const games = widerPools ? widerPools.all.games : completeGames;
  const events = useMemo(() => onlySidesWithTrackedSubs(baseEvents).events, [baseEvents]);

  const results = useMemo(() => {
    const out = {} as Record<Group, ClusterResult | null>;
    GROUPS.forEach(g => { out[g] = defaultGroupResult(g, events, players, games, filters); });
    return out;
  }, [events, players, games, filters]);

  // Anyone in at least one analysis can be picked; opted-out players can't.
  const pickable = useMemo(() => {
    const m = new Map<string, ClusterMember>();
    GROUPS.forEach(g => results[g]?.members.forEach(x => { if (!hiddenPlayerIds.has(x.id) && !m.has(x.id)) m.set(x.id, x); }));
    return Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [results, hiddenPlayerIds]);

  const [query, setQuery] = useState(search);
  const [selected, setSelected] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const matches = q ? pickable.filter(m => m.name.toLowerCase().includes(q)) : [];
  // A single exact-enough hit opens straight away.
  const activeId = selected ?? (matches.length === 1 ? matches[0].id : null);
  const player = activeId ? players.find(p => p.id === activeId) : null;
  const inGroups = GROUPS.filter(g => activeId && results[g]?.members.some(m => m.id === activeId));
  const outGroups = GROUPS.filter(g => !inGroups.includes(g));

  // Scoring Profile: this player's tagged chances, and everyone in the same games for the ticks.
  const scoring = useMemo(() => {
    if (!activeId) return null;
    const theirGames = new Set(baseEvents.filter(e => e.playerId === activeId).map(e => e.gameId));
    const ev = baseEvents.filter(e => theirGames.has(e.gameId));
    const gs = games.filter(g => theirGames.has(g.id));
    const stats = computeExtendedStats(ev as any, players as any, gs as any, filters);
    const mine = stats.find(s => s.playerId === activeId);
    if (!mine) return null;
    return { counts: scoringCounts(mine), field: sumCounts(stats.map(scoringCounts)) };
  }, [activeId, baseEvents, games, players, filters]);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h3 className="font-bold text-gray-800">Player Profile</h3>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
          <input
            type="text" placeholder={`Find a player (${pickable.length} profiled)`} value={query} autoFocus
            onChange={e => { setQuery(e.target.value); setSelected(null); }}
            className="w-full pl-8 pr-3 py-2 rounded-lg text-sm outline-none bg-white text-gray-800 border border-gray-200 focus:ring-1 focus:ring-blue-500/50 focus:border-blue-500/50"
          />
          {q && !selected && matches.length > 1 && (
            <div className="absolute z-20 mt-1 w-full max-h-72 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg py-1">
              {matches.slice(0, 30).map(m => (
                <button key={m.id} onClick={() => { setSelected(m.id); setQuery(m.name); }}
                  className="w-full text-left px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50">{m.name}</button>
              ))}
            </div>
          )}
        </div>
      </div>

      {!player ? (
        <div className="py-10 text-center text-sm text-gray-500 space-y-3">
          <p>{q && matches.length === 0 ? 'No profiled player matches that name.' : 'Search a player to see which playstyle groups they fall in, and why.'}</p>
          {!q && (
            <div className="flex flex-wrap justify-center gap-1.5 max-w-3xl mx-auto">
              {pickable.map(m => (
                <button key={m.id} onClick={() => { setSelected(m.id); setQuery(m.name); }}
                  className="text-xs px-2 py-0.5 rounded-full border border-gray-200 text-gray-600 hover:border-gray-400 hover:text-gray-900">{m.name}</button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <div className="text-2xl font-black text-gray-900 tracking-tight">{displayName(player)}</div>
            <button onClick={() => onPlayerSelect?.(player.id)} className="text-xs text-gray-500 hover:text-gray-900 inline-flex items-center gap-1">
              Player page <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className={cn('grid gap-3 md:grid-cols-2', inGroups.length >= 3 && 'xl:grid-cols-3')}>
            {inGroups.map(g => (
              <StyleCard key={g} group={g} result={results[g]} playerId={player.id}
                onPlayerSelect={id => { setSelected(id); setQuery(pickable.find(m => m.id === id)?.name || ''); }} />
            ))}
          </div>
          {outGroups.length > 0 && (
            <div className="text-[11px] text-gray-500">
              {outGroups.map(g => <div key={g}>Not in {GROUP_LABELS[g]}: it needs {NEEDS[g]}.</div>)}
            </div>
          )}
          {scoring && <ScoringProfile counts={scoring.counts} field={scoring.field} />}
          <p className="text-[11px] text-gray-400">
            Groups use each Playstyle Groups view at its defaults (all games, sides with tracked subs, auto group count). Bars are this player against everyone in that pool, in standard deviations; blue is above average, orange below.
          </p>
        </>
      )}
    </div>
  );
}
