// Shot types: how a scoring chance was taken.
//
// The recording UI has one "Miss" event with a tag (Shot, Drive or KO), and "Goal" with an
// optional tag (Shot or Drive). There is no goal-by-KO.
//
// Storage is unchanged, so no data is migrated:
//   - A miss is still stored as its legacy type, which *is* the tag:
//       shot -> Miss · Shot,  attempt -> Miss · Drive,  miss_ko -> Miss · KO
//   - A goal carries the tag in an optional `shotType` field ('shot' | 'drive'), the same way a
//     card carries its colour. Untagged goals (all older ones) stay ambiguous; never guessed.
// Read through getShotType / getMissTag rather than the raw fields.

export type ShotType = 'shot' | 'drive';
export type MissTag = 'shot' | 'drive' | 'ko';
export type MissEventType = 'shot' | 'attempt' | 'miss_ko';

export const SHOT_TYPES: ShotType[] = ['shot', 'drive'];
export const MISS_TAGS: MissTag[] = ['shot', 'drive', 'ko'];

export const SHOT_TYPE_LABELS: Record<MissTag, string> = { shot: 'Shot', drive: 'Drive', ko: 'KO' };

export const MISS_EVENT_TYPES: MissEventType[] = ['shot', 'attempt', 'miss_ko'];

const MISS_TYPE_BY_TAG: Record<MissTag, MissEventType> = { shot: 'shot', drive: 'attempt', ko: 'miss_ko' };
const TAG_BY_MISS_TYPE: Record<MissEventType, MissTag> = { shot: 'shot', attempt: 'drive', miss_ko: 'ko' };

export function isMissType(type: string | null | undefined): type is MissEventType {
  return type === 'shot' || type === 'attempt' || type === 'miss_ko';
}

/** Only goals store a `shotType`; a miss's type is its tag. */
export function isTaggableType(type: string | null | undefined): boolean {
  return type === 'goal';
}

/** The stored event type for a miss with this tag. */
export function missTypeFor(tag: MissTag): MissEventType {
  return MISS_TYPE_BY_TAG[tag];
}

/** The tag of a miss event, or null if the event isn't a miss. */
export function getMissTag(type: string | null | undefined): MissTag | null {
  return isMissType(type) ? TAG_BY_MISS_TYPE[type] : null;
}

/** Old builds of this branch wrote 'dunk'; read it as 'drive'. */
function asShotType(v: unknown): ShotType | null {
  if (v === 'shot' || v === 'drive') return v;
  if (v === 'dunk') return 'drive';
  return null;
}

/**
 * Shot or drive for a scoring chance: a goal's tag, or a missed shot / missed drive.
 * Null for untagged goals, KO misses and anything that isn't a chance.
 */
export function getShotType(e: { type?: string | null; shotType?: unknown }): ShotType | null {
  const t = (e.type || '').toLowerCase();
  if (t === 'goal') return asShotType(e.shotType);
  if (t === 'shot') return 'shot';
  if (t === 'attempt') return 'drive';
  return null;
}

/** Display label: "Goal · Drive", "Miss · KO", or null to use the event's own label. */
export function chanceLabel(e: { type?: string | null; shotType?: unknown }): string | null {
  const tag = getMissTag(e.type);
  if (tag) return `Miss · ${SHOT_TYPE_LABELS[tag]}`;
  if (e.type === 'goal') {
    const st = getShotType(e);
    return st ? `Goal · ${SHOT_TYPE_LABELS[st]}` : null;
  }
  return null;
}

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

/** Adds one event to a split. Non-chance events are ignored. */
export function addToSplit(split: ShotTypeSplit, e: { type?: string | null; shotType?: unknown }): void {
  const t = (e.type || '').toLowerCase();
  if (t === 'miss_ko') { split.koMisses++; return; }
  if (t !== 'goal' && !isMissType(t)) return;
  const st = getShotType(e);
  const isGoal = t === 'goal';
  if (st === 'shot') { if (isGoal) split.shotGoals++; else split.shotMisses++; }
  else if (st === 'drive') { if (isGoal) split.driveGoals++; else split.driveMisses++; }
  else if (isGoal) split.untaggedGoals++;
}

/** "made/taken", e.g. "2/5"; "–" when there were none. */
export function formatMadeTaken(made: number, missed: number): string {
  const taken = made + missed;
  return taken === 0 ? '–' : `${made}/${taken}`;
}
