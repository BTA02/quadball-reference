// Event tags: `specificEventType` refines an event without a new event type.
//
// Recorded today:
//   goal  + optional tag 'shot' | 'dunk'           (untagged = unknown; never guessed)
//   shot  + tag 'shot' | 'drive'                   (a missed chance, shown as "Miss")
// Goal Dunk and Miss Drive are deliberately different: a dunk (back cut, good placement)
// needn't come from a drive. Goals tagged 'drive' (recorded briefly before this) read as 'dunk'.
//
// Older data used separate event types for misses. They are never rewritten in the database;
// `toTagged` converts them when they are read:
//   attempt          -> shot + 'drive'
//   miss_ko          -> shot + 'drive'   (no KO tag any more, Andrew 2026-12-18: a KO miss is a missed drive)
//   shot + 'ko'      -> shot + 'drive'   (same; stored KO tags are converted here, not in the DB)
//   shot (no tag)    -> shot, untagged (null): shown with no pill, counted only in the M total
// Read events through these helpers rather than looking at `type` / `specificEventType` raw.

import { needsPlayer } from './tempPlayers';

export type GoalTag = 'shot' | 'dunk';
export type ShotTag = 'shot' | 'drive';
export type EventTag = GoalTag | ShotTag;

export const GOAL_TAGS: GoalTag[] = ['shot', 'dunk'];
export const SHOT_TAGS: ShotTag[] = ['shot', 'drive'];

export const TAG_LABELS: Record<EventTag, string> = { shot: 'Shot', dunk: 'Dunk', drive: 'Drive' };

/** The tags an event type takes ([] for one that takes none). */
export function tagsFor(type: string | null | undefined): EventTag[] {
  return type === 'goal' ? GOAL_TAGS : type === 'shot' ? SHOT_TAGS : [];
}

/** Legacy event types that the converter folds into `shot`. Never written any more. */
export const LEGACY_SHOT_TYPES = ['attempt', 'miss_ko'] as const;

interface TaggableLike { type?: string | null; specificEventType?: unknown }

/** Event types that take a tag. */
export function isTaggedType(type: string | null | undefined): boolean {
  return type === 'goal' || type === 'shot';
}

function asGoalTag(v: unknown): GoalTag | null {
  if (v === 'shot' || v === 'dunk') return v;
  return v === 'drive' ? 'dunk' : null;
}

function asShotTag(v: unknown): ShotTag | null {
  if (v === 'ko') return 'drive'; // KO tags are no longer used: a miss by KO is a missed drive
  return v === 'shot' || v === 'drive' ? v : null;
}

/** The converter: an event's type and tag in today's model. */
export function toTagged(e: TaggableLike): { type: string; specificEventType: EventTag | null } {
  const t = (e.type || '').toLowerCase();
  const raw = e.specificEventType;
  if (t === 'attempt') return { type: 'shot', specificEventType: 'drive' };
  if (t === 'miss_ko') return { type: 'shot', specificEventType: 'drive' };
  // An untagged miss stays untagged (never guess); it used to read as 'shot', which showed a
  // Shot pill in the game UI while the stats counted it as untagged.
  if (t === 'shot') return { type: 'shot', specificEventType: asShotTag(raw) };
  if (t === 'goal') return { type: 'goal', specificEventType: asGoalTag(raw) };
  return { type: e.type || '', specificEventType: null };
}

/**
 * A miss recorded with no tag: a stored `shot` whose specificEventType is missing or unknown.
 * `toTagged` reads these with tag null; stats that need real tags (Ms, Ss%) count them apart.
 * Legacy attempt / miss_ko are tagged by their type, so they are not untagged.
 */
export function isUntaggedMiss(e: TaggableLike): boolean {
  return (e.type || '').toLowerCase() === 'shot' && asShotTag(e.specificEventType) === null;
}

/** True for any missed chance: a Shot, or a legacy attempt / miss_ko. */
export function isShotEvent(e: TaggableLike): boolean {
  return toTagged(e).type === 'shot';
}

/**
 * The old stat bucket a Shot falls in: 'shot' (shooting miss, or untagged), 'attempt' (missed
 * drive) or 'miss_ko'. Lets the existing shots / attempts / missKo counters keep working on new data.
 */
export function missBucket(e: TaggableLike): 'shot' | 'attempt' | 'miss_ko' | null {
  const { type, specificEventType } = toTagged(e);
  if (type !== 'shot') return null;
  // Never 'miss_ko' any more (KO reads as Drive), so the stats' missKo counters stay at 0.
  return specificEventType === 'drive' ? 'attempt' : 'shot';
}

/**
 * Display name for a tagged event: 'Goal', or 'Miss' for a Shot (a missed chance). The tag is
 * shown beside it as a pill (eventTag + components/ui/TagPill), not inside the name.
 * Null for events that take no tag.
 */
export function taggedLabel(e: TaggableLike): string | null {
  const { type } = toTagged(e);
  if (type === 'shot') return 'Miss';
  if (type === 'goal') return 'Goal';
  return null;
}

/** The event's tag after conversion, or null (untagged goal or miss, or an event that takes none). */
export function eventTag(e: TaggableLike): EventTag | null {
  return toTagged(e).specificEventType;
}

/** Pill colour per tag (Tailwind background class). */
export const TAG_COLORS: Record<EventTag, string> = {
  shot: 'bg-orange-500',
  dunk: 'bg-sky-600',
  drive: 'bg-violet-500',
};

export interface ShotTypeSplit {
  shotGoals: number;    // goals tagged Shot
  shotMisses: number;   // misses tagged Shot
  dunkGoals: number;    // goals tagged Dunk
  driveMisses: number;  // misses tagged Drive (stored KO tags and legacy miss_ko included)
  untaggedGoals: number;
  untaggedMisses: number;
}

export function emptySplit(): ShotTypeSplit {
  return { shotGoals: 0, shotMisses: 0, dunkGoals: 0, driveMisses: 0, untaggedGoals: 0, untaggedMisses: 0 };
}

/** Adds one event to a split. Events other than goals and misses are ignored. */
export function addToSplit(split: ShotTypeSplit, e: TaggableLike): void {
  const { type, specificEventType: tag } = toTagged(e);
  if (type === 'goal') {
    if (tag === 'shot') split.shotGoals++;
    else if (tag === 'dunk') split.dunkGoals++;
    else split.untaggedGoals++;
  } else if (type === 'shot') {
    if (tag === 'drive') split.driveMisses++;
    else if (tag === 'shot') split.shotMisses++;
    else split.untaggedMisses++;
  }
}

/** needsUpdate's answer when a player is what's missing; the feed draws that as an alert. */
export const NEEDS_PLAYER = 'Needs player';

/**
 * Why a recorded event still needs work, or null when it looks complete. Drives the author-only
 * "Needs updates" filter in the game's event feed. Covers:
 *   - a goal or miss with no tag (untagged, shown as ? in the stats)
 *   - a goal or miss with no player
 *   - a sub in with no player or no position
 *   - a draft (proposed by the auto-tracker, not checked yet), whatever else it has
 * Legacy attempt / miss_ko count as tagged; pins and other events are never flagged.
 */
export function needsUpdate(e: TaggableLike & { playerId?: string | null; position?: string | null; draft?: boolean | null }): string | null {
  if (e.draft === true) return 'Draft: check and confirm';
  const raw = (e.type || '').toLowerCase();
  const { type, specificEventType } = toTagged(e);
  if (needsPlayer(e)) return NEEDS_PLAYER;
  if (type === 'goal' || type === 'shot') {
    const name = type === 'goal' ? 'goal' : 'miss';
    if (!specificEventType) return `Untagged ${name}`;
    return null;
  }
  if (raw === 'sub_in' && !e.position) return 'Sub in with no position';
  return null;
}

/** "made/taken", e.g. "2/5"; "–" when there were none. */
export function formatMadeTaken(made: number, missed: number): string {
  const taken = made + missed;
  return taken === 0 ? '–' : `${made}/${taken}`;
}
