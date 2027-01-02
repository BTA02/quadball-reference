// Draft events: events a machine proposed (the sports-cv auto-tracker) that an author hasn't checked.
//
// A draft is stored like any event, in the game's events array, with `draft: true`. That keeps it
// inline in the game's event feed, editable with the normal Edit form, and within the existing
// Firestore rules. The price is that every reader of the events array must leave drafts out, and
// they all do it here: `withoutDrafts` runs where events enter the app (the game listener, the
// all-games load, Recent activity), so stats, box scores, line-ups and game time never see one.
// Only the game page's feed shows them, to authors, and the Needs Updates filter lists them.
//
// Confirming a draft removes the flag (and `draftInfo`); from then on it is an ordinary event.

import { coveredBy, predictedPlayer, type PredictedSub, type Predictions, type RosterEntry } from './subPredictions';

export interface DraftInfo {
  source: string;               // what proposed it, e.g. 'auto-track'
  confidence?: number;          // 0..1, the tracker's own
  window?: [number, number];    // video seconds it must have happened in
  number?: string | null;       // the jersey number read, when no roster player matched
  starter?: boolean;            // on the field when the clock started
  importedAt: string;
}

interface Draftable { draft?: boolean | null }

export const isDraftEvent = (e: Draftable | null | undefined): boolean => !!e && e.draft === true;

/** Every event an author has confirmed (or recorded by hand). Use wherever events are read in. */
export function withoutDrafts<T extends object>(events: T[]): T[] {
  const draft = (e: T) => isDraftEvent(e as Draftable);
  return events.some(draft) ? events.filter(e => !draft(e)) : events;
}

/** A confirmed copy: the flag and the tracker's notes go; everything else stays. */
export function confirmed<T extends Draftable & { draftInfo?: unknown }>(e: T): T {
  const { draft: _d, draftInfo: _i, ...rest } = e as T & Record<string, unknown>;
  return rest as T;
}

/** The other half of a sub pair (sub_out <-> its sub_in, linked by relatedEventId), if there is one. */
export function subPartner<T extends { id: string; type: string | null; relatedEventId?: string | null }>(e: T, all: T[]): T | undefined {
  if (e.type === 'sub_out') return all.find(x => x.type === 'sub_in' && x.relatedEventId === e.id);
  if (e.type === 'sub_in' && e.relatedEventId) return all.find(x => x.id === e.relatedEventId && x.type === 'sub_out');
  return undefined;
}

export interface ImportOptions {
  teamId: { home: string; away: string };
  roster: { home: RosterEntry[]; away: RosterEntry[] };
  /** Events already in the game (confirmed and drafts): a prediction one of them accounts for is skipped. */
  existing: { type: string | null; videoTime: number; teamId?: string | null; playerId?: string | null }[];
  /** Sides whose subs are already complete on the site: their predictions are skipped. */
  skipSides: ('home' | 'away')[];
  /** Predictions that name nobody (no number read). */
  includeUnnamed: boolean;
  minConfidence: number;
}

export interface ImportPlan {
  /** Sub pairs (or single halves) to write, in time order. */
  subs: { side: 'home' | 'away'; out?: PredictedSub; in?: PredictedSub }[];
  skipped: { covered: number; completeSide: number; unnamed: number; lowConfidence: number };
}

/**
 * Which predictions become drafts. Halves of one sub are paired by team and `pair`, or by time when
 * there is none (sports-cv gives both the same t), outs and ins in order, so a pair is written as a linked sub_out + sub_in.
 */
export function planImport(p: Predictions, o: ImportOptions): ImportPlan {
  const skipped = { covered: 0, completeSide: 0, unnamed: 0, lowConfidence: 0 };
  const player = (e: PredictedSub) => predictedPlayer(e, o.roster[e.team]);
  const covered = coveredBy(p.subs, o.existing, e => o.teamId[e.team], player);
  const keep = p.subs.filter(e => {
    if (o.skipSides.includes(e.team)) { skipped.completeSide++; return false; }
    if (covered.has(e)) { skipped.covered++; return false; }
    if (!e.number && !player(e) && !o.includeUnnamed) { skipped.unnamed++; return false; }
    if ((e.confidence ?? 1) < o.minConfidence) { skipped.lowConfidence++; return false; }
    return true;
  });
  const groups = new Map<string, PredictedSub[]>();
  for (const e of keep) {
    const k = `${e.team}|${e.pair ?? e.t}|${e.starter ? 'starter' : ''}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const subs: ImportPlan['subs'] = [];
  for (const list of groups.values()) {
    const outs = list.filter(e => e.type === 'sub_out'), ins = list.filter(e => e.type === 'sub_in');
    for (let i = 0; i < Math.max(outs.length, ins.length); i++) subs.push({ side: list[0].team, out: outs[i], in: ins[i] });
  }
  subs.sort((a, b) => (a.out ?? a.in)!.t - (b.out ?? b.in)!.t);
  return { subs, skipped };
}

/** The fields a predicted half adds to a stored event. */
export function draftFields(e: PredictedSub, playerId: string | null, source: string, importedAt: string) {
  const info: DraftInfo = {
    source, importedAt,
    ...(e.confidence !== undefined ? { confidence: e.confidence } : {}),
    ...(e.window ? { window: e.window } : {}),
    ...(e.number && !playerId ? { number: e.number } : {}),
    ...(e.starter ? { starter: true } : {}),
  };
  return { playerId, draft: true as const, draftInfo: info };
}

/** Why a draft can't be confirmed in one click yet, or null when it can. `partner` is the other half of its sub. */
export function confirmBlocker(e: { type: string | null; playerId?: string | null }, partner?: { playerId?: string | null }): string | null {
  // Naming two temps as one person shows the tracker only lost sight of them for a moment.
  if (partner && e.playerId && partner.playerId === e.playerId) return 'The same player on both sides, so not a sub. Delete it.';
  if ((e.type === 'sub_in' || e.type === 'sub_out') && !e.playerId) return 'Pick the player first (Edit)';
  return null;
}
