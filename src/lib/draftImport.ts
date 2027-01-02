// Turning a tracker's output into a game's draft events. Used by the Record tab's file import and
// by the onfield page, so both follow the same rules:
//
//   - Somebody already named in the tracker (or whose shirt number matches the roster) goes in as
//     that player. Everybody else becomes a temp player, one per person, so naming a temp later
//     moves all of that person's drafts at once.
//   - Importing again replaces the drafts of the last import that nobody has confirmed. Names
//     given on the site since then are kept.
//   - Anything a confirmed event already covers is left out.

import { draftFields, isDraftEvent, planImport, type ImportPlan } from './draftEvents';
import { predictedPlayer, type PredictedSub, type Predictions, type RosterEntry, type Side } from './subPredictions';
import { isTempPlayerId, newTempPlayer, refersTo, withoutUnusedAutoTemps, type TempPlayer } from './tempPlayers';
import type { GameEvent } from '../App';

export interface ImportSide { id: string; name: string; subsComplete: boolean; roster: RosterEntry[] }
export interface GameEventsDoc { events: GameEvent[]; temps: TempPlayer[] }

export interface DraftImport {
  next: GameEventsDoc;
  added: GameEvent[];
  newTemps: TempPlayer[];
  /** Unconfirmed drafts of an earlier import that this one takes the place of, and their temps. */
  replaced: GameEvent[];
  droppedTemps: TempPlayer[];
  plan: ImportPlan;
}

export function buildImport(p: Predictions, o: {
  now: GameEventsDoc;
  video: { id: string; gameId: string };
  userId: string;
  sides: Record<Side, ImportSide>;
  skipComplete: boolean;
  includeUnnamed: boolean;
}): DraftImport {
  const { sides, video } = o;
  const replaced = o.now.events.filter(e => isDraftEvent(e) && e.videoId === video.id && e.draftInfo?.source === p.source);
  const gone = new Set(replaced.map(e => e.id));
  const kept = o.now.events.filter(e => !gone.has(e.id));
  const key = (e: PredictedSub) => `${e.team}|${e.person}`;

  // Who the site already says somebody is: the event this same prediction became last time, now
  // carrying a name (given to its temp since) or confirmed on a temp that is still in use.
  const temps = withoutUnusedAutoTemps(o.now.temps, kept);
  const droppedTemps = o.now.temps.filter(t => !temps.includes(t));
  const same = (x: { type: string | null }, y: { type: string | null }, a: number, b: number) => x.type === y.type && Math.abs(a - b) < 1;
  const before = (e: PredictedSub): string | null => {
    const near = o.now.events.filter(x => x.videoId === video.id && x.teamId === sides[e.team].id && x.playerId && same(x, e, x.videoTime, e.t));
    const exact = near.filter(x => Math.abs(x.videoTime - e.t) < 0.05);
    // Several subs in the same second can't be told apart, so nothing is guessed then.
    const rivals = p.subs.filter(y => y.team === e.team && same(y, e, y.t, e.t));
    const hit = exact.length === 1 && rivals.filter(y => Math.abs(y.t - e.t) < 0.05).length === 1 ? exact[0]
      : near.length === 1 && rivals.length === 1 ? near[0] : null;
    return hit?.playerId ?? null;
  };
  const named = new Map<string, string>();
  const tempFor = new Map<string, string>();
  for (const e of p.subs) {
    if (!e.person || named.has(key(e)) || predictedPlayer(e, sides[e.team].roster)) continue;
    const id = before(e);
    if (id && !isTempPlayerId(id)) named.set(key(e), id);
    else if (id && temps.some(t => t.id === id)) tempFor.set(key(e), id);
  }
  const subs = p.subs.map(e => (e.person && named.has(key(e)) ? { ...e, playerId: named.get(key(e)) } : e));

  const plan = planImport({ ...p, subs }, {
    teamId: { home: sides.home.id, away: sides.away.id },
    roster: { home: sides.home.roster, away: sides.away.roster },
    existing: kept.filter(e => e.videoId === video.id && e.status !== 'rejected'),
    skipSides: o.skipComplete ? (['home', 'away'] as const).filter(s => sides[s].subsComplete) : [],
    includeUnnamed: o.includeUnnamed,
    minConfidence: 0,
  });

  const newTemps: TempPlayer[] = [];
  const who = (e: PredictedSub): string | null => {
    const real = predictedPlayer(e, sides[e.team].roster);
    if (real || !e.person) return real;
    const k = key(e);
    if (!tempFor.has(k)) {
      const t: TempPlayer = { ...newTempPlayer([...temps, ...newTemps], sides[e.team].id, e.number || ''), auto: true };
      newTemps.push(t);
      tempFor.set(k, t.id);
    }
    return tempFor.get(k)!;
  };

  const at = new Date().toISOString();
  const make = (e: PredictedSub, relatedEventId: string | null) => ({
    id: crypto.randomUUID(), videoId: video.id, gameId: video.gameId, userId: o.userId, type: e.type, videoTime: e.t, gameTime: null,
    createdAt: at, votes: 0, upvotes: 0, downvotes: 0, upvoterIds: [], downvoterIds: [], status: 'unverified',
    teamId: sides[e.team].id, subPlayerId: null, relatedEventId, position: e.position ?? null, color: null,
    ...draftFields(e, who(e), p.source, at),
  }) as unknown as GameEvent;

  const added: GameEvent[] = [];
  for (const s of plan.subs) {
    const out = s.out && make(s.out, null);
    const inn = s.in && make(s.in, out?.id ?? null);
    for (const e of [out, inn]) if (e) added.push(e);
  }
  const used = newTemps.filter(t => added.some(e => refersTo(e, t.id)));
  return { next: { events: [...kept, ...added], temps: [...temps, ...used] }, added, newTemps: used, replaced, droppedTemps, plan };
}

/** What an import is about to do, in the words both import screens show. */
export function importSummary(r: DraftImport, sides: Record<Side, ImportSide>) {
  const per = (s: Side) => r.added.filter(e => e.teamId === sides[s].id).length;
  return {
    events: r.added.length,
    starters: r.added.filter(e => e.draftInfo?.starter).length,
    named: r.added.filter(e => e.playerId && !isTempPlayerId(e.playerId)).length,
    temps: r.newTemps.length,
    home: per('home'), away: per('away'),
    replaced: r.replaced.length,
    skipped: r.plan.skipped,
  };
}
