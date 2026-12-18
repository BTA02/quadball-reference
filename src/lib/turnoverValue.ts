// Turnover Value: a player's turnovers, counting the ones that only partly belong to them.
//
//   turnover assigned to the player           1
//   team turnover (no player) while on field  1/6
//   miss (Shot / Drive / KO tag)              league rate at which that kind of miss loses the ball
//
// The miss rates are measured, not guessed: after each miss, the next goal / miss / turnover /
// takeaway in the game says who had the ball. If it's the other team, the miss turned it over;
// if it's the shooting team (another miss, a goal, or their own turnover later), they kept it.
// Only games where at least one side is marked complete are used: older imported games skip
// turnovers, which makes a miss look like it was kept (40% vs 71% on the same tag mix).

import { isTeamComplete, type CompletionGame } from './gameCompletion';

interface RateEvent { gameId: string; type: string; videoTime: number; playerId?: string | null; teamId?: string | null; specificEventType?: unknown; draft?: boolean }
interface RateGame extends CompletionGame { id: string }

export type MissKind = 'shot' | 'drive' | 'ko' | 'untagged';

export interface MissTurnoverRates {
  /** Fraction (0-1) of misses of each kind whose next possession event belongs to the other team. */
  shot: number; drive: number; ko: number;
  /** All misses together; used for untagged misses. */
  all: number;
  /** Sample sizes behind each rate. */
  n: Record<'shot' | 'drive' | 'ko' | 'all', number>;
}

/** A team turnover with no player is shared by everyone on the field. */
export const TEAM_TURNOVER_SHARE = 1 / 6;

// Used until there is data to measure (and as a floor for tiny samples it isn't).
const FALLBACK = 0.7;

function missKind(e: RateEvent): MissKind | null {
  const t = (e.type || '').toLowerCase();
  if (t === 'attempt') return 'drive';
  if (t === 'miss_ko') return 'ko';
  if (t !== 'shot') return null;
  const s = e.specificEventType;
  return s === 'shot' || s === 'drive' || s === 'ko' ? s : 'untagged';
}

const POSSESSION_TYPES = new Set(['goal', 'shot', 'attempt', 'miss_ko', 'turnover', 'takeaway']);

const cache = new WeakMap<object, MissTurnoverRates>();

export function computeMissTurnoverRates(events: RateEvent[], games: RateGame[]): MissTurnoverRates {
  const hit = cache.get(events);
  if (hit) return hit;

  const gameById = new Map(games.map(g => [g.id, g]));
  const byGame = new Map<string, RateEvent[]>();
  for (const e of events) {
    if (e.draft) continue;
    const g = gameById.get(e.gameId);
    if (!g || !(isTeamComplete(g, g.homeTeamId) || isTeamComplete(g, g.awayTeamId))) continue;
    let list = byGame.get(e.gameId);
    if (!list) byGame.set(e.gameId, list = []);
    list.push(e);
  }

  const lost = { shot: 0, drive: 0, ko: 0, all: 0 };
  const n = { shot: 0, drive: 0, ko: 0, all: 0 };
  for (const evs of byGame.values()) {
    const playerTeam = new Map<string, string>();
    for (const e of evs) if (e.playerId && e.teamId) playerTeam.set(e.playerId, e.teamId);
    const team = (e: RateEvent) => e.teamId || (e.playerId ? playerTeam.get(e.playerId) : undefined);
    const seq = evs
      .filter(e => POSSESSION_TYPES.has((e.type || '').toLowerCase()) && team(e))
      .sort((a, b) => a.videoTime - b.videoTime);
    seq.forEach((e, i) => {
      const kind = missKind(e);
      const next = seq[i + 1];
      if (!kind || !next) return;
      const turned = team(next) !== team(e) ? 1 : 0;
      n.all++; lost.all += turned;
      if (kind !== 'untagged') { n[kind]++; lost[kind] += turned; }
    });
  }

  const rate = (k: keyof typeof n) => (n[k] > 0 ? lost[k] / n[k] : FALLBACK);
  const rates: MissTurnoverRates = { shot: rate('shot'), drive: rate('drive'), ko: rate('ko'), all: rate('all'), n };
  cache.set(events, rates);
  return rates;
}

export function turnoverValue(
  s: { turnovers: number; teamUnassignedTurnoversOn: number; shotMisses: number; untaggedMisses: number; attempts: number; missKo: number },
  r: MissTurnoverRates,
): number {
  const v = s.turnovers
    + s.teamUnassignedTurnoversOn * TEAM_TURNOVER_SHARE
    + s.shotMisses * r.shot
    + s.attempts * r.drive
    + s.missKo * r.ko
    + s.untaggedMisses * r.all;
  return Math.round(v * 10) / 10;
}

/** "Shot 73%, Drive 63%, KO 67%" for help text. */
export function describeRates(r: MissTurnoverRates): string {
  const p = (x: number) => `${Math.round(x * 100)}%`;
  return `Shot ${p(r.shot)}, Drive ${p(r.drive)}, KO ${p(r.ko)}, untagged ${p(r.all)}`;
}
