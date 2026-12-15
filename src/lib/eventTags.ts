// Event tags: `specificEventType` refines an event without a new event type.
//
// Recorded today:
//   goal  + optional tag 'shot' | 'drive'          (untagged = unknown; never guessed)
//   shot  + tag 'shot' | 'drive' | 'ko'            (a Shot is a missed chance)
//
// Older data used separate event types for misses. They are never rewritten in the database;
// `toTagged` converts them when they are read:
//   attempt          -> shot + 'drive'
//   miss_ko          -> shot + 'ko'
//   shot (no tag)    -> shot + 'shot'
// Read events through these helpers rather than looking at `type` / `specificEventType` raw.

export type GoalTag = 'shot' | 'drive';
export type ShotTag = 'shot' | 'drive' | 'ko';
export type EventTag = ShotTag;

export const GOAL_TAGS: GoalTag[] = ['shot', 'drive'];
export const SHOT_TAGS: ShotTag[] = ['shot', 'drive', 'ko'];

export const TAG_LABELS: Record<EventTag, string> = { shot: 'Shot', drive: 'Drive', ko: 'KO' };

/** Legacy event types that the converter folds into `shot`. Never written any more. */
export const LEGACY_SHOT_TYPES = ['attempt', 'miss_ko'] as const;

interface TaggableLike { type?: string | null; specificEventType?: unknown }

/** Event types that take a tag. */
export function isTaggedType(type: string | null | undefined): boolean {
  return type === 'goal' || type === 'shot';
}

function asGoalTag(v: unknown): GoalTag | null {
  return v === 'shot' || v === 'drive' ? v : null;
}

function asShotTag(v: unknown): ShotTag | null {
  return v === 'shot' || v === 'drive' || v === 'ko' ? v : null;
}

/** The converter: an event's type and tag in today's model. */
export function toTagged(e: TaggableLike): { type: string; specificEventType: EventTag | null } {
  const t = (e.type || '').toLowerCase();
  const raw = e.specificEventType;
  if (t === 'attempt') return { type: 'shot', specificEventType: 'drive' };
  if (t === 'miss_ko') return { type: 'shot', specificEventType: 'ko' };
  if (t === 'shot') return { type: 'shot', specificEventType: asShotTag(raw) || 'shot' };
  if (t === 'goal') return { type: 'goal', specificEventType: asGoalTag(raw) };
  return { type: e.type || '', specificEventType: null };
}

/** True for any missed chance: a Shot, or a legacy attempt / miss_ko. */
export function isShotEvent(e: TaggableLike): boolean {
  return toTagged(e).type === 'shot';
}

/**
 * The old stat bucket a Shot falls in: 'shot' (shooting miss), 'attempt' (missed drive) or
 * 'miss_ko'. Lets the existing shots / attempts / missKo counters keep working on new data.
 */
export function missBucket(e: TaggableLike): 'shot' | 'attempt' | 'miss_ko' | null {
  const { type, specificEventType } = toTagged(e);
  if (type !== 'shot') return null;
  return specificEventType === 'drive' ? 'attempt' : specificEventType === 'ko' ? 'miss_ko' : 'shot';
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

/** The event's tag after conversion, or null (untagged goal, or an event that takes none). */
export function eventTag(e: TaggableLike): EventTag | null {
  return toTagged(e).specificEventType;
}

/** Pill colour per tag (Tailwind background class). */
export const TAG_COLORS: Record<EventTag, string> = {
  shot: 'bg-orange-500',
  drive: 'bg-violet-500',
  ko: 'bg-fuchsia-600',
};

export interface ShotTypeSplit {
  shotGoals: number;
  shotMisses: number;
  driveGoals: number;
  driveMisses: number;
  untaggedGoals: number;
  koMisses: number;
}

export function emptySplit(): ShotTypeSplit {
  return { shotGoals: 0, shotMisses: 0, driveGoals: 0, driveMisses: 0, untaggedGoals: 0, koMisses: 0 };
}

/** Adds one event to a split. Events other than goals and shots are ignored. */
export function addToSplit(split: ShotTypeSplit, e: TaggableLike): void {
  const { type, specificEventType: tag } = toTagged(e);
  if (type === 'goal') {
    if (tag === 'shot') split.shotGoals++;
    else if (tag === 'drive') split.driveGoals++;
    else split.untaggedGoals++;
  } else if (type === 'shot') {
    if (tag === 'drive') split.driveMisses++;
    else if (tag === 'ko') split.koMisses++;
    else split.shotMisses++;
  }
}

/** "made/taken", e.g. "2/5"; "–" when there were none. */
export function formatMadeTaken(made: number, missed: number): string {
  const taken = made + missed;
  return taken === 0 ? '–' : `${made}/${taken}`;
}
