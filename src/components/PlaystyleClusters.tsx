import React, { useMemo, useState } from 'react';
import { Info, Download } from 'lucide-react';
import {
  computeExtendedStats,
  computeAdvancedStats,
  computeBeaterActivityStats,
} from '../lib/statsComputations';
import { toTagged } from '../lib/eventTags';
import {
  clusterPlayers, clusterVerdict, onlySidesWithTrackedSubs, ClusterInputRow, ClusterResult, ClusterMember,
  QUADBALL_CLUSTER_FEATURES, BEATER_CLUSTER_FEATURES, SCORING_CLUSTER_FEATURES,
  QUADBALL_ARCHETYPES, SCORING_ARCHETYPES,
} from '../lib/playerClusters';
import { cn, StatsTabSelector, StatsTabButton } from './ui/StatsTable';

interface Player { id: string; firstName: string; lastName: string; [k: string]: any; }
interface GameEvent { id: string; type: string; playerId?: string; [k: string]: any; }

export type Group = 'quadball' | 'scoring' | 'beater';

// Categorical slots in fixed order (dataviz reference palette); shapes double-encode the
// group, since past three colours a scatter can't rely on hue alone.
export const GROUP_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
export const GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function Marker({ shape, x, y, r, fill, stroke = '#fff' }: { shape: number; x: number; y: number; r: number; fill: string; stroke?: string }) {
  const sw = 1.5;
  switch (shape % 6) {
    case 1: return <rect x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} rx={1.5} fill={fill} stroke={stroke} strokeWidth={sw} />;
    case 2: return <path d={`M${x},${y - r * 1.1} L${x + r},${y + r * 0.75} L${x - r},${y + r * 0.75} Z`} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />;
    case 3: return <path d={`M${x},${y - r * 1.15} L${x + r * 1.05},${y} L${x},${y + r * 1.15} L${x - r * 1.05},${y} Z`} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />;
    case 4: return <path d={`M${x},${y + r * 1.1} L${x + r},${y - r * 0.75} L${x - r},${y - r * 0.75} Z`} fill={fill} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />;
    case 5: return <path d={`M${x - r * 0.35},${y - r} h${r * 0.7} v${r * 0.65} h${r * 0.65} v${r * 0.7} h${-r * 0.65} v${r * 0.65} h${-r * 0.7} v${-r * 0.65} h${-r * 0.65} v${-r * 0.7} h${r * 0.65} Z`} fill={fill} stroke={stroke} strokeWidth={sw} />;
    default: return <circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={sw} />;
  }
}

/** Diverging fill for a z-score: blue above the pool, orange below, gray at average. */
function zFill(z: number): string {
  const t = Math.max(-1, Math.min(1, z / 1.5));
  const a = Math.abs(t);
  if (a < 0.08) return '#f3f4f6';
  const [r, g, b] = t > 0 ? [37, 125, 224] : [244, 114, 48];
  return `rgba(${r},${g},${b},${(0.12 + 0.6 * a).toFixed(2)})`;
}

function playerName(p: any): string {
  return p.playerName || [p.preferredName || p.firstName, p.lastName].filter(Boolean).join(' ');
}

// Same rule as the quadball archetype lists: anyone ever tagged chaser/keeper (or never
// tagged at all) is a quadball player; pure beaters/seekers stay out.
function positionsByPlayer(events: GameEvent[]): Map<string, Set<string>> {
  const m = new Map<string, Set<string>>();
  for (const e of events) {
    if (!e.playerId) continue;
    if (!m.has(e.playerId)) m.set(e.playerId, new Set());
    const s = m.get(e.playerId)!;
    if (e.position) s.add(e.position);
    const t = (e.type || '').toLowerCase();
    if (t === 'goal' || t === 'assist' || t === 'shot' || t === 'attempt') s.add('chaser');
    if (t.includes('beater') || t.includes('dodgeball')) s.add('beater');
    if (t === 'flag_catch') s.add('seeker');
  }
  return m;
}

export function buildQuadballRows(events: GameEvent[], players: Player[], games: any[], filters: any): ClusterInputRow[] {
  const ext = computeExtendedStats(events as any, players as any, games as any, filters);
  const keeper = computeAdvancedStats(events as any, players as any, games as any, { ...filters, position: 'keeper' });
  const keeperMin = new Map(keeper.map(k => [k.playerId, k.minutesPlayed]));
  const adv = new Map(computeAdvancedStats(events as any, players as any, games as any, filters).map(a => [a.playerId, a]));
  const pos = positionsByPlayer(events);

  // Pool scoring rate for shrinking small-sample SC% (5 pseudo-attempts at the pool rate).
  let pg = 0, pa = 0;
  ext.forEach(s => { pg += s.goals; pa += s.goals + (s.missTotal ?? (s.shots + s.attempts + s.missKo)); });
  const poolSc = pa > 0 ? pg / pa : 0.5;

  // Dunk share, from tagged goals only.
  const dunks = new Map<string, { d: number; t: number }>();
  for (const e of events) {
    if (e.type !== 'goal' || !e.playerId) continue;
    const tag = toTagged(e as any).specificEventType;
    if (tag !== 'dunk' && tag !== 'shot') continue;
    const c = dunks.get(e.playerId) || { d: 0, t: 0 };
    c.t++; if (tag === 'dunk') c.d++;
    dunks.set(e.playerId, c);
  }

  return ext
    .filter(s => {
      const p = pos.get(s.playerId);
      return !p || p.size === 0 || p.has('chaser') || p.has('keeper') || (!p.has('beater') && !p.has('seeker'));
    })
    .map(s => {
      const min = s.minutesPlayed || 0;
      const per20 = (v: number) => min > 0 ? (v / min) * 20 : 0;
      const misses = s.missTotal ?? (s.shots + s.attempts + s.missKo);
      const dk = dunks.get(s.playerId);
      const a = adv.get(s.playerId);
      return {
        id: s.playerId,
        name: playerName(s),
        minutes: min,
        values: {
          g20: per20(s.goals),
          a20: per20(s.assists),
          m20: per20(misses),
          sc: 100 * (s.goals + 5 * poolSc) / (s.goals + misses + 5),
          to20: per20(a?.turnovers ?? 0),
          usg: s.usgPct,
          kpr: min > 0 ? 100 * Math.min(1, (keeperMin.get(s.playerId) || 0) / min) : 0,
          mpg: s.gamesPlayed > 0 ? min / s.gamesPlayed : 0,
          ortg: s.oRtg,
          drtg: s.dRtg,
          pm20: per20(s.plusMinus),
          dunk: dk && dk.t >= 3 ? 100 * dk.d / dk.t : null,
        },
      };
    });
}

/**
 * Games where the shot/dunk and shot/drive tags can be trusted: at least 8 goals + misses,
 * and 80% or more of them tagged. In other games an untagged goal could be either kind.
 */
export function taggedGameIds(events: GameEvent[]): Set<string> {
  const tot = new Map<string, { all: number; tagged: number }>();
  for (const e of events) {
    const { type, specificEventType } = toTagged(e as any);
    if (type !== 'goal' && type !== 'shot') continue;
    const c = tot.get(e.gameId) || { all: 0, tagged: 0 };
    c.all++;
    if (specificEventType) c.tagged++;
    tot.set(e.gameId, c);
  }
  const ids = new Set<string>();
  tot.forEach((c, id) => { if (c.all >= 8 && c.tagged / c.all >= 0.8) ids.add(id); });
  return ids;
}

export function buildScoringRows(events: GameEvent[], players: Player[], games: any[], filters: any): ClusterInputRow[] {
  const ids = taggedGameIds(events);
  const ev = events.filter(e => ids.has(e.gameId));
  const gs = games.filter(g => ids.has(g.id));
  const counts = new Map<string, { gs: number; gd: number; ms: number; md: number }>();
  for (const e of ev) {
    if (!e.playerId) continue;
    const { type, specificEventType: tag } = toTagged(e as any);
    if (type !== 'goal' && type !== 'shot') continue;
    const c = counts.get(e.playerId) || { gs: 0, gd: 0, ms: 0, md: 0 };
    if (type === 'goal' && tag === 'shot') c.gs++;
    if (type === 'goal' && tag === 'dunk') c.gd++;
    if (type === 'shot' && tag === 'shot') c.ms++;
    if (type === 'shot' && tag === 'drive') c.md++; // old KO tags read as Drive
    counts.set(e.playerId, c);
  }
  const rows = buildQuadballRows(ev, players, gs, filters);
  const zero = { gs: 0, gd: 0, ms: 0, md: 0 };
  // Pool rates the shares are shrunk toward.
  let tGs = 0, tGd = 0, tMs = 0, tMd = 0, tA = 0;
  rows.forEach(r => {
    const c = counts.get(r.id) || zero;
    tGs += c.gs; tGd += c.gd; tMs += c.ms; tMd += c.md; tA += (r.values.a20 ?? 0) * r.minutes / 20;
  });
  const shrink = (x: number, n: number, p: number) => 100 * (x + 4 * p) / (n + 4);
  const rate = (x: number, n: number) => n > 0 ? x / n : 0.5;
  const pShot = rate(tGs + tMs, tGs + tGd + tMs + tMd);
  const pAst = rate(tA, tA + tGs + tGd);
  const pDrv = rate(tGd, tGd + tMd);
  const pSht = rate(tGs, tGs + tMs);
  return rows.map(r => {
    const c = counts.get(r.id) || zero;
    const a = (r.values.a20 ?? 0) * r.minutes / 20;
    const chances = c.gs + c.gd + c.ms + c.md;
    const per20 = (v: number) => r.minutes > 0 ? (v / r.minutes) * 20 : 0;
    return {
      ...r,
      chances: chances + a,
      values: {
        shotShare: shrink(c.gs + c.ms, chances, pShot),
        astShare: shrink(a, a + c.gs + c.gd, pAst),
        driveFin: shrink(c.gd, c.gd + c.md, pDrv),
        shotFin: shrink(c.gs, c.gs + c.ms, pSht),
        vol20: per20(chances + a),
        gs20: per20(c.gs), gd20: per20(c.gd), ms20: per20(c.ms), md20: per20(c.md),
        a20: r.values.a20, to20: r.values.to20, usg: r.values.usg, kpr: r.values.kpr,
      },
    };
  })
    // A style needs something to read: at least 5 goals, misses and assists in tagged games.
    .filter(r => r.chances >= 5)
    .map(({ chances, ...r }) => r);
}

export function buildBeaterRows(events: GameEvent[], players: Player[], games: any[], filters: any): ClusterInputRow[] {
  return computeBeaterActivityStats(events as any, players as any, games as any, filters).map(b => ({
    id: b.playerId,
    name: playerName(b),
    minutes: b.totalMinutes,
    values: {
      ctrl: b.controlPct,
      chg: b.controlChangesPerMin,
      evt: b.eventsPerMin,
      pmw: b.plusMinusPerMinWith,
      pmn: b.plusMinusPerMinWithout,
      mpg: b.gamesPlayed > 0 ? b.totalMinutes / b.gamesPlayed : 0,
      bva: b.bva,
    },
  }));
}

export const DEFAULT_MIN_MINUTES: Record<Group, number> = { quadball: 30, scoring: 20, beater: 20 };
export const GROUP_LABELS: Record<Group, string> = { quadball: 'Chasers & Keepers', scoring: 'Scoring Styles', beater: 'Beaters' };

/** The tab's default run for one group (default stats, auto k), for the Player Profile tab. */
export function defaultGroupResult(group: Group, events: GameEvent[], players: Player[], games: any[], filters: any): ClusterResult | null {
  const rows = (group === 'quadball' ? buildQuadballRows(events, players, games, filters)
    : group === 'scoring' ? buildScoringRows(events, players, games, filters)
      : buildBeaterRows(events, players, games, filters)).filter(r => r.minutes >= DEFAULT_MIN_MINUTES[group]);
  const defs = group === 'quadball' ? QUADBALL_CLUSTER_FEATURES : group === 'scoring' ? SCORING_CLUSTER_FEATURES : BEATER_CLUSTER_FEATURES;
  const templates = group === 'quadball' ? QUADBALL_ARCHETYPES : group === 'scoring' ? SCORING_ARCHETYPES : [];
  return clusterPlayers(rows, defs.filter(f => f.defaultOn), 'auto', 7, templates);
}

export default function PlaystyleClusters({
  players, events: completeEvents, games: completeGames, widerPools, filters, search, hiddenPlayerIds, onPlayerSelect,
}: {
  players: Player[]; events: GameEvent[]; games: any[]; filters: any; search: string;
  widerPools?: Record<'public' | 'all', { events: GameEvent[]; games: any[] }>;
  hiddenPlayerIds: Set<string>;
  onPlayerSelect?: (id: string) => void;
}) {
  const [group, setGroup] = useState<Group>('quadball');
  const canWiden = !!widerPools;
  const [scope, setScope] = useState<'full' | 'public' | 'all'>(canWiden ? 'all' : 'full');
  const scopedEvents = scope !== 'full' && widerPools ? widerPools[scope].events : completeEvents;
  const subsTracked = useMemo(() => onlySidesWithTrackedSubs(scopedEvents), [scopedEvents]);
  const events = subsTracked.events;
  const games = scope !== 'full' && widerPools ? widerPools[scope].games : completeGames;
  const [minMinutes, setMinMinutes] = useState<Record<Group, number>>(DEFAULT_MIN_MINUTES);
  const [kChoice, setKChoice] = useState<number | 'auto'>('auto');
  const [showHelp, setShowHelp] = useState(false);
  const featureDefs = group === 'quadball' ? QUADBALL_CLUSTER_FEATURES : group === 'scoring' ? SCORING_CLUSTER_FEATURES : BEATER_CLUSTER_FEATURES;
  const templates = group === 'quadball' ? QUADBALL_ARCHETYPES : group === 'scoring' ? SCORING_ARCHETYPES : [];
  const [enabled, setEnabled] = useState<Record<Group, Set<string>>>(() => ({
    quadball: new Set(QUADBALL_CLUSTER_FEATURES.filter(f => f.defaultOn).map(f => f.key)),
    scoring: new Set(SCORING_CLUSTER_FEATURES.filter(f => f.defaultOn).map(f => f.key)),
    beater: new Set(BEATER_CLUSTER_FEATURES.filter(f => f.defaultOn).map(f => f.key)),
  }));
  const [hover, setHover] = useState<ClusterMember | null>(null);

  const allRows = useMemo(
    () => group === 'quadball' ? buildQuadballRows(events, players, games, filters)
      : group === 'scoring' ? buildScoringRows(events, players, games, filters)
        : buildBeaterRows(events, players, games, filters),
    [group, events, players, games, filters]
  );
  const taggedCount = useMemo(() => group === 'scoring' ? taggedGameIds(events).size : 0, [group, events]);
  const rows = useMemo(() => allRows.filter(r => r.minutes >= minMinutes[group]), [allRows, minMinutes, group]);
  const features = useMemo(() => featureDefs.filter(f => enabled[group].has(f.key)), [featureDefs, enabled, group]);

  // Opted-out players stay in the pool (so everyone else's groups don't move) and come off the display.
  const result: ClusterResult | null = useMemo(() => clusterPlayers(rows, features, kChoice, 7, templates), [rows, features, kChoice, templates]);
  const verdict = result ? clusterVerdict(result) : null;
  const visible = (m: ClusterMember) => !hiddenPlayerIds.has(m.id);
  const q = search.trim().toLowerCase();
  const matches = (m: ClusterMember) => q !== '' && m.name.toLowerCase().includes(q);

  const toggleFeature = (key: string) => setEnabled(prev => {
    const s = new Set(prev[group]);
    if (s.has(key)) s.delete(key); else s.add(key);
    return { ...prev, [group]: s };
  });

  const downloadCsv = () => {
    if (!result) return;
    const head = ['player', 'group', 'minutes', 'typicality_distance', 'silhouette', 'pc1', 'pc2', ...result.features.map(f => f.label)];
    const lines = [head.join(',')];
    result.members.filter(visible).forEach(m => lines.push([
      `"${m.name.replace(/"/g, '""')}"`, GROUP_LETTERS[m.cluster], m.minutes.toFixed(1), m.distance.toFixed(3), m.silhouette.toFixed(3),
      m.x.toFixed(3), m.y.toFixed(3), ...m.raw.map(v => v == null ? '' : v.toFixed(3)),
    ].join(',')));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `playstyle-groups-${group}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // ── Scatter geometry ──
  const W = 640, H = 440, PAD = { l: 44, r: 16, t: 16, b: 44 };
  const xs = result?.members.map(m => m.x) ?? [0];
  const ys = result?.members.map(m => m.y) ?? [0];
  const xMin = Math.min(...xs), xMax = Math.max(...xs), yMin = Math.min(...ys), yMax = Math.max(...ys);
  const sx = (v: number) => PAD.l + ((v - xMin) / ((xMax - xMin) || 1)) * (W - PAD.l - PAD.r);
  const sy = (v: number) => H - PAD.b - ((v - yMin) / ((yMax - yMin) || 1)) * (H - PAD.t - PAD.b);
  const axisLabel = (i: number) => {
    if (!result) return '';
    const ax = result.axes[i];
    const top = ax.loadings.map((w, j) => ({ w, j })).sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 3)
      .filter(t => Math.abs(t.w) >= 0.25)
      .map(t => `${t.w > 0 ? 'more' : 'less'} ${result.features[t.j].label}`);
    return `${top.join(', ')} (${Math.round(ax.varianceShare * 100)}% of the spread)`;
  };

  return (
    <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-bold text-gray-800">Playstyle Groups</h3>
          <button onClick={() => setShowHelp(!showHelp)} className="p-1 text-gray-400 hover:text-red-600 transition-colors bg-white border border-gray-200 rounded-md" title="How this is computed">
            <Info className="w-3.5 h-3.5" />
          </button>
        </div>
        <StatsTabSelector>
          <StatsTabButton isFirst active={group === 'quadball'} onClick={() => { setGroup('quadball'); setKChoice('auto'); }} label="Chasers & Keepers" activeClass="bg-emerald-600 text-white" />
          <StatsTabButton active={group === 'scoring'} onClick={() => { setGroup('scoring'); setKChoice('auto'); }} label="Scoring Styles" activeClass="bg-emerald-600 text-white" />
          <StatsTabButton active={group === 'beater'} onClick={() => { setGroup('beater'); setKChoice('auto'); }} label="Beaters" activeClass="bg-neutral-900 text-white" />
        </StatsTabSelector>
      </div>

      {showHelp && (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 text-xs text-gray-700 space-y-2">
          <p className="font-semibold">How the groups are found</p>
          <p className="opacity-80">No archetypes are defined up front. Each qualifying player becomes a row of the stats ticked below, all as rates (per 20 minutes, percentages, minutes per game) so a player's minutes don't decide their group. Every stat is z-scored against the pool, so each one counts equally, and <strong>k-means</strong> splits the pool into the number of groups picked. A group's <strong>traits</strong> are the stats where its average sits furthest from the pool's average, in standard deviations.</p>
          <p className="opacity-80"><strong>Is it real?</strong> Two checks, because with this few players k-means will always return groups. <strong>Separation</strong> (silhouette, -1 to 1) is compared with the same score on shuffled data, where every stat column is shuffled on its own: same spreads, no real playstyles. <strong>Holds up</strong> is bootstrap stability: resample the players 40 times, regroup, and measure how well each group is found again (0 to 1; about 0.75 or more is a solid group, under 0.5 is not).</p>
          <p className="opacity-80">The map squeezes all the stats into two directions (principal components); the axis titles say which stats each direction is made of. Players near their group's centre are listed first. A ~ marks a borderline player who sits about as close to another group.</p>
          <p className="opacity-80"><strong>Names.</strong> Each named archetype (Shooter, Dunker, Slasher, Off-ball cutter...) is a direction: which stats should be high and which low. A group takes the name its centre points closest to (cosine match, 50% or more, each name used once); otherwise it's described by its two strongest traits. <strong>Scoring Styles</strong> uses the shot/dunk goal tags and shot/drive miss tags, so it only counts games where at least 80% of goals and misses are tagged, and players with at least 5 goals, misses and assists there. Its default stats are mixes (what share of chances are shots, what share of output is assists, finishing % on drives and on shots) plus one volume stat, so a busy player and a quiet one with the same habits land together.</p>
          <p className="opacity-60 italic"> Games: All (the default here) uses every game with tracked events, so a half-tracked game can undercount someone; With Partial keeps games with at least one side marked complete and counts only that side; Complete matches the other lists on this page. Per-minute stats need real minutes, so a team's side of a game counts only if its subs were tracked (10+ sub-ins: the lineup plus a few real subs); otherwise its starters look like they played the whole video with almost no events.</p>
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1 rounded-lg px-3 py-1.5 bg-white border border-gray-200">
          <span className="text-xs text-gray-400 font-medium">Min Minutes:</span>
          <input
            type="number" min="0" value={minMinutes[group]}
            onChange={e => setMinMinutes(prev => ({ ...prev, [group]: parseInt(e.target.value) || 0 }))}
            className="w-14 p-0.5 bg-transparent border-none text-xs text-gray-700 outline-none"
          />
        </div>
        {canWiden && (
          <StatsTabSelector>
            <StatsTabButton isFirst active={scope === 'all'} onClick={() => setScope('all')} label="All" activeClass="bg-gray-900 text-white" />
            <StatsTabButton active={scope === 'public'} onClick={() => setScope('public')} label="With Partial" activeClass="bg-gray-900 text-white" />
            <StatsTabButton active={scope === 'full'} onClick={() => setScope('full')} label="Complete" activeClass="bg-gray-900 text-white" />
          </StatsTabSelector>
        )}
        <span className="text-xs text-gray-400 font-mono" title={`${subsTracked.droppedSides} team-games left out because their subs weren't tracked`}>
          {rows.length} qualified players &bull; {subsTracked.keptSides} team-games with tracked subs
          {group === 'scoring' && <> &bull; {taggedCount} games with tags</>}
        </span>
        <button onClick={downloadCsv} disabled={!result} className="ml-auto flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800 border border-gray-200 rounded-lg px-2.5 py-1.5 disabled:opacity-40">
          <Download className="w-3.5 h-3.5" /> CSV
        </button>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 mr-1">Stats used</span>
        {featureDefs.map(f => {
          const on = enabled[group].has(f.key);
          return (
            <button key={f.key} onClick={() => toggleFeature(f.key)} title={f.name}
              className={cn('text-[11px] font-mono px-2 py-0.5 rounded-full border transition-colors',
                on ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-400 border-gray-200 hover:text-gray-700')}>
              {f.label}
            </button>
          );
        })}
      </div>

      {!result ? (
        <div className="text-sm text-gray-500 p-6 text-center">Need at least 6 qualifying players and 2 stats to look for groups.</div>
      ) : (
        <>
          {/* How many groups */}
          <div className="grid md:grid-cols-[auto_1fr] gap-4 items-start">
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">How many groups</div>
              <div className="flex items-end gap-1.5">
                <button onClick={() => setKChoice('auto')}
                  className={cn('text-[11px] px-2 py-1 rounded-md border h-fit', kChoice === 'auto' ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-500 border-gray-200')}>
                  Auto
                </button>
                {result.kScores.map(s => {
                  const h = (v: number) => Math.max(2, Math.round(Math.max(0, v) * 90));
                  const active = s.k === result.k;
                  return (
                    <button key={s.k} onClick={() => setKChoice(s.k)} className={cn('flex flex-col items-center gap-1 px-1.5 pt-1 pb-0.5 rounded-md border', active ? 'border-gray-900 bg-gray-50' : 'border-transparent hover:bg-gray-50')}
                      title={`${s.k} groups: separation ${s.silhouette.toFixed(2)} vs ${s.noise.toFixed(2)} on shuffled data`}>
                      <div className="flex items-end gap-0.5 h-[46px]">
                        <div style={{ height: h(s.silhouette) }} className="w-2.5 rounded-t-[3px] bg-gray-800" />
                        <div style={{ height: h(s.noise) }} className="w-2.5 rounded-t-[3px] bg-gray-300" />
                      </div>
                      <span className={cn('text-[11px] font-mono', active ? 'text-gray-900 font-bold' : 'text-gray-500')}>{s.k}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-3 text-[10px] text-gray-500">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-gray-800" />real data</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-gray-300" />shuffled</span>
              </div>
            </div>
            {verdict && (
              <div className={cn('rounded-lg border p-3 text-xs',
                verdict.level === 'strong' ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : verdict.level === 'some' ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-gray-50 border-gray-200 text-gray-700')}>
                <div className="font-semibold mb-0.5">
                  {result.k} groups: separation {result.silhouette.toFixed(2)} (shuffled data: {result.kScores.find(s => s.k === result.k)!.noise.toFixed(2)})
                </div>
                {verdict.text}
              </div>
            )}
          </div>

          {/* Map + legend */}
          <div className="grid lg:grid-cols-[minmax(0,640px)_1fr] gap-4 items-start">
            <div className="relative border border-gray-200 rounded-lg bg-white">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" onMouseLeave={() => setHover(null)}>
                <line x1={PAD.l} x2={W - PAD.r} y1={sy(0)} y2={sy(0)} stroke="#e5e7eb" />
                <line y1={PAD.t} y2={H - PAD.b} x1={sx(0)} x2={sx(0)} stroke="#e5e7eb" />
                <text x={(PAD.l + W - PAD.r) / 2} y={H - 14} textAnchor="middle" className="fill-gray-500" fontSize={11}>→ {axisLabel(0)}</text>
                <text transform={`translate(14 ${(PAD.t + H - PAD.b) / 2}) rotate(-90)`} textAnchor="middle" className="fill-gray-500" fontSize={11}>→ {axisLabel(1)}</text>
                {result.members.filter(visible).map(m => {
                  const hit = matches(m);
                  return (
                    <g key={m.id} onMouseEnter={() => setHover(m)} onClick={() => onPlayerSelect?.(m.id)} style={{ cursor: 'pointer' }}
                      opacity={q && !hit ? 0.25 : 1}>
                      <circle cx={sx(m.x)} cy={sy(m.y)} r={11} fill="transparent" />
                      <Marker shape={m.cluster} x={sx(m.x)} y={sy(m.y)} r={hit || hover?.id === m.id ? 7 : 5} fill={GROUP_COLORS[m.cluster]} />
                      {hit && <text x={sx(m.x) + 9} y={sy(m.y) + 4} fontSize={11} className="fill-gray-800 font-semibold">{m.name}</text>}
                    </g>
                  );
                })}
              </svg>
              {hover && (
                <div className="absolute pointer-events-none bg-white border border-gray-200 shadow-md rounded-md px-2.5 py-1.5 text-xs"
                  style={{ left: `${(sx(hover.x) / W) * 100}%`, top: `${(sy(hover.y) / H) * 100}%`, transform: 'translate(10px, -110%)' }}>
                  <div className="font-semibold text-gray-900">{hover.name}</div>
                  <div className="text-gray-500">Group {GROUP_LETTERS[hover.cluster]} · {Math.round(hover.minutes)} min{hover.silhouette < 0 ? ' · borderline' : ''}</div>
                  <div className="font-mono text-[10px] text-gray-600 mt-0.5">
                    {result.features.slice(0, 6).map((f, j) => (
                      <span key={f.key} className="mr-2">{f.label} {hover.raw[j] == null ? '–' : (f.format ? f.format(hover.raw[j]!) : hover.raw[j]!.toFixed(2))}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Trait heatmap */}
            <div className="border border-gray-200 rounded-lg overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-100">
                    <th className="px-2 py-1.5 text-left text-[10px] uppercase tracking-wider text-slate-600 font-semibold">Group</th>
                    {result.features.map(f => (
                      <th key={f.key} title={f.name} className="px-1.5 py-1.5 text-[10px] uppercase tracking-wider text-slate-600 font-semibold whitespace-nowrap">{f.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-gray-100">
                    <td className="px-2 py-1.5 text-[10px] uppercase tracking-wider text-gray-500 font-semibold whitespace-nowrap">Pool avg</td>
                    {result.features.map((f, j) => (
                      <td key={f.key} className="px-1.5 py-1.5 text-center font-mono text-gray-600">{f.format ? f.format(result.poolMeans[j]) : result.poolMeans[j].toFixed(2)}</td>
                    ))}
                  </tr>
                  {result.profiles.map(p => (
                    <tr key={p.index} className="border-b border-gray-100 last:border-0">
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <svg width={12} height={12}><Marker shape={p.index} x={6} y={6} r={4.5} fill={GROUP_COLORS[p.index]} /></svg>
                          <span className="font-bold text-gray-800">{GROUP_LETTERS[p.index]}</span>
                          <span className="text-gray-400">({p.size})</span>
                        </span>
                      </td>
                      {result.features.map((f, j) => (
                        <td key={f.key} className="px-1.5 py-1.5 text-center font-mono text-gray-800 border-l-2 border-white"
                          style={{ background: zFill(p.meanZ[j]) }}
                          title={`${f.name}: ${p.meanZ[j] >= 0 ? '+' : ''}${p.meanZ[j].toFixed(2)} SD vs the pool`}>
                          {f.format ? f.format(p.meanRaw[j]) : p.meanRaw[j].toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center gap-3 px-2 py-1.5 text-[10px] text-gray-500 border-t border-gray-100">
                <span className="flex items-center gap-1"><span className="w-3 h-2.5 rounded-sm" style={{ background: zFill(1.5) }} />well above pool</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2.5 rounded-sm" style={{ background: zFill(0) }} />about average</span>
                <span className="flex items-center gap-1"><span className="w-3 h-2.5 rounded-sm" style={{ background: zFill(-1.5) }} />well below</span>
              </div>
            </div>
          </div>

          {/* Group cards */}
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
            {result.profiles.map(p => {
              const shown = p.members.filter(visible);
              return (
                <div key={p.index} className="border border-gray-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <svg width={14} height={14}><Marker shape={p.index} x={7} y={7} r={5.5} fill={GROUP_COLORS[p.index]} /></svg>
                      <div>
                        <div className="font-bold text-gray-900 text-sm leading-tight">Group {GROUP_LETTERS[p.index]}: {p.archetype ? p.archetype.name : p.suggestedName}</div>
                        <div className="text-[11px] text-gray-500" title={p.archetype?.description}>
                          {p.size} players{p.archetype ? ` · matches ${p.archetype.name} ${Math.round(p.archetype.match * 100)}% · traits: ${p.suggestedName}` : ' · no named archetype fits'}
                        </div>
                      </div>
                    </div>
                    <span className={cn('text-[10px] font-semibold rounded-full px-2 py-0.5 border whitespace-nowrap',
                      p.stability >= 0.75 ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : p.stability >= 0.5 ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-gray-50 text-gray-500 border-gray-200')}
                      title="Bootstrap stability: how well this group is found again when the players are resampled (0 to 1)">
                      holds up {p.stability.toFixed(2)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {p.traits.slice(0, 3).map(t => {
                      const f = result.features[t.feature];
                      const w = Math.min(100, Math.abs(t.z) / 2 * 100);
                      return (
                        <div key={f.key} className="flex items-center gap-2 text-[11px]" title={f.name}>
                          <span className="w-40 text-gray-700 truncate">{t.z > 0 ? f.high : f.low}</span>
                          <span className="w-20 font-mono text-gray-400 whitespace-nowrap">{f.label}</span>
                          <div className="flex-1 h-2 bg-gray-100 rounded-full relative">
                            <div className="absolute top-0 h-2 rounded-full" style={{ width: `${w / 2}%`, left: t.z >= 0 ? '50%' : `${50 - w / 2}%`, background: t.z >= 0 ? '#257de0' : '#f47230' }} />
                            <div className="absolute left-1/2 top-[-2px] w-px h-3 bg-gray-300" />
                          </div>
                          <span className="w-10 text-right font-mono text-gray-600">{t.z >= 0 ? '+' : ''}{t.z.toFixed(1)}</span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="text-[11px] leading-relaxed text-gray-600">
                    {shown.map((m, i) => (
                      <span key={m.id}>
                        {i > 0 && ', '}
                        <button onClick={() => onPlayerSelect?.(m.id)}
                          className={cn('hover:underline', matches(m) ? 'bg-amber-100 text-amber-900 font-semibold rounded px-0.5' : i < 3 ? 'text-blue-700 font-medium' : 'text-blue-600')}
                          title={`${Math.round(m.minutes)} min${m.silhouette < 0 ? ' · borderline' : ''}`}>
                          {m.name}{m.silhouette < 0 ? ' ~' : ''}
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
