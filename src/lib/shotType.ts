// Shot type: how a scoring chance was taken, as an optional tag on the event.
//
// A goal or a miss can be a *shot* (thrown through the hoop) or a *dunk* (carried through).
// The tag lives on the event (`shotType`), the same way a card carries its colour, rather than
// as an event type of its own, so every existing count of goals and misses is unchanged.
//
// Stored events are never rewritten. Older misses are read through `getShotType`, which turns
// the legacy miss types into the tag at read time:
//   goal      -> its `shotType`, or null (untagged goals stay ambiguous; never guessed)
//   shot      -> 'shot'  (a missed shot is a missed shooting chance)
//   attempt   -> 'dunk'  (a missed attempt is a missed dunk)
//   miss_ko   -> its `shotType`, or null (a KO can stop either)
// For `shot` and `attempt` the event type is the source of truth, so a stale tag on one can't
// contradict it.

export type ShotType = 'shot' | 'dunk';

export const SHOT_TYPES: ShotType[] = ['shot', 'dunk'];

export const SHOT_TYPE_LABELS: Record<ShotType, string> = { shot: 'Shot', dunk: 'Dunk' };

/** Event types that are scoring chances, i.e. can have a shot type. */
export const SCORING_CHANCE_TYPES = ['goal', 'shot', 'attempt', 'miss_ko'] as const;

/** Event types whose shot type is stored in the `shotType` field (the others imply it). */
export const TAGGABLE_TYPES = ['goal', 'miss_ko'] as const;

export function isTaggableType(type: string | null | undefined): boolean {
  return type === 'goal' || type === 'miss_ko';
}

function asShotType(v: unknown): ShotType | null {
  return v === 'shot' || v === 'dunk' ? v : null;
}

/** The shot type of an event, converting legacy miss types. Null = unknown / not a chance. */
export function getShotType(e: { type?: string | null; shotType?: unknown }): ShotType | null {
  const t = (e.type || '').toLowerCase();
  if (t === 'shot') return 'shot';
  if (t === 'attempt') return 'dunk';
  if (t === 'goal' || t === 'miss_ko') return asShotType(e.shotType);
  return null;
}

/** The miss event type that records a missed chance of this shot type (not a KO). */
export function missTypeFor(shotType: ShotType): 'shot' | 'attempt' {
  return shotType === 'dunk' ? 'attempt' : 'shot';
}

export interface ShotTypeSplit {
  shotGoals: number;    // goals tagged shot
  shotMisses: number;   // misses that were shots (incl. KO misses tagged shot)
  dunkGoals: number;    // goals tagged dunk
  dunkMisses: number;   // misses that were dunks (incl. KO misses tagged dunk)
  untaggedGoals: number;
  untaggedKo: number;   // KO misses with no shot type
}

export function emptySplit(): ShotTypeSplit {
  return { shotGoals: 0, shotMisses: 0, dunkGoals: 0, dunkMisses: 0, untaggedGoals: 0, untaggedKo: 0 };
}

/** Adds one event to a split. Non-chance events are ignored. */
export function addToSplit(split: ShotTypeSplit, e: { type?: string | null; shotType?: unknown }): void {
  const t = (e.type || '').toLowerCase();
  if (!(SCORING_CHANCE_TYPES as readonly string[]).includes(t)) return;
  const st = getShotType(e);
  const isGoal = t === 'goal';
  if (st === 'shot') { if (isGoal) split.shotGoals++; else split.shotMisses++; }
  else if (st === 'dunk') { if (isGoal) split.dunkGoals++; else split.dunkMisses++; }
  else if (isGoal) split.untaggedGoals++;
  else split.untaggedKo++;
}

/** "made/taken", e.g. "2/5"; "–" when there were none. */
export function formatMadeTaken(made: number, missed: number): string {
  const taken = made + missed;
  return taken === 0 ? '–' : `${made}/${taken}`;
}
