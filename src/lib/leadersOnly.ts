/**
 * Leaders Only — the public (signed-out) Stats view.
 *
 * Quadball is a casual sport, and a public stats page shouldn't double as a list
 * of everyone's bad numbers. For now (2026-12) a signed-out visitor gets the normal
 * Stats page (sorting both ways, filters, search) with the negative player columns
 * left out (LEADERS_HIDDEN_COLUMNS) and no Quadball Advanced tab. The page carries
 * no sign of the mode. Two stricter pieces are built but parked: trimming to the
 * top slice of the field (LEADERS_TRIM) and locking sorts to best-first
 * (LEADERS_LOCK_SORT). Seeing everything takes a Google sign-in.
 *
 * Whether it's on is decided in App.tsx from the viewer's role: on for a signed-out
 * visitor (effectiveRole 'user'), off for anyone signed in. An admin can check the
 * public view with "View As: User", and anyone can with `?leaders=on`, which only
 * ever turns the mode on.
 */

// Kept local rather than imported from the StatsTable component so this module
// stays free of UI imports. Structurally identical to StatsTable's SortDir.
type SortDir = 'asc' | 'desc';

/**
 * Whether Leaders Only trims the tables to the top slice of the field. Parked for
 * now (2026-12): the public view hides the negative columns instead (see
 * LEADERS_HIDDEN_COLUMNS) and lists everyone. Flip this to bring the trim and its
 * frosted veil back; nothing else needs to change.
 */
export const LEADERS_TRIM = false;

/**
 * Whether Leaders Only pins every sortable column to its best-first direction.
 * Parked for now (2026-12): with the negative columns hidden, sorting works both
 * ways as usual. Flip this to bring the lock back.
 */
export const LEADERS_LOCK_SORT = false;

/**
 * Player columns a signed-out visitor never sees: misses, turnovers, shooting %, and the
 * off-pitch / relative plus-minus ratios. Team tables keep every column. The
 * Quadball Advanced tab is hidden outright in the views.
 */
export const LEADERS_HIDDEN_COLUMNS: ReadonlySet<string> = new Set([
  // Box Score
  'missTotal', 'shotMisses', 'attempts', 'missKo', 'turnovers', 'turnoverValue',
  'shotPct', 'shotPctShot', 'shotPctDunk', // S%, Ss%, Sd%
  // Rate Score
  'turnoversPerGame', 'turnoversPerTwenty', 'turnoversPer25Possessions',
  // Plus/Minus (Quadball) and Pairs/Solo (Dodgeball)
  'offPlusMinusRatio', 'relPlusMinusRatio',
]);

/** True when `key` is a player column Leaders Only hides. */
export function leadersHidesColumn(key: string, leadersOnly: boolean): boolean {
  return leadersOnly && LEADERS_HIDDEN_COLUMNS.has(key);
}

/** Fraction of the ranked field that stays visible (when LEADERS_TRIM is on). */
export const LEADERS_TOP_FRACTION = 0.1;

/**
 * Floor on the published rows. Ten percent of a 30-player pool is three names,
 * which is a podium, not a leaderboard.
 */
export const LEADERS_MIN_ROWS = 10;

const TRUTHY = new Set(['1', 'true', 'on', 'yes']);

/**
 * `?leaders=on` forces the mode on for this page load, for anyone, signed in or
 * not: a quick way to see the public view without signing out. It deliberately
 * only turns the mode ON: a parameter that could turn it off would be a public
 * bypass of the whole feature, so `?leaders=off` does nothing.
 */
export const LEADERS_ONLY_FORCED = (() => {
  if (typeof window === 'undefined') return false;
  try {
    const value = new URLSearchParams(window.location.search).get('leaders');
    return value !== null && TRUTHY.has(value.trim().toLowerCase());
  } catch {
    return false;
  }
})();

export type StatPolarity = 'higher' | 'lower' | 'neutral';

/**
 * Columns where a *smaller* number is the better result. Only keys where zero
 * genuinely means "did well" belong here — see NEUTRAL_STATS for the ones where
 * zero is really "no data".
 */
const LOWER_IS_BETTER = new Set([
  'minus', 'offMinus',
  'turnovers', 'turnoverValue', 'turnoversPerGame', 'turnoversPerTwenty', 'turnoversPer20', 'turnoversPer25Possessions',
  'missKo', 'missTotal', 'missesPerTwenty',
  'fouls', 'foulsPer20',
  'dRtg', 'iDRTG',
  'epr',
  'goalsAgainst',
  'opponentCatches',
  'oppControlPct',
]);

/**
 * Columns with no "good" direction. Either they're context rather than merit, or
 * a low value is the no-data sentinel (a seeker with no catches has
 * avgTimeToCatch === 0, and sorting ascending would crown them the fastest
 * catcher in the league). In Leaders Only these can't be sorted at all: either
 * direction would rank somebody worst-first, and sorting by name would publish an
 * arbitrary alphabetical slice of the field rather than its leaders.
 */
const NEUTRAL_STATS = new Set([
  'avgTimeToCatch', 'avgTimeFromRelease',
  'avgPointDiff',
  'offPlusMinusRatio', 'offPlus', 'offPlusMinus', 'onOffDt',
  'controlDependencyDelta', 'controlChangesPerMin', 'eventsPerMin',
  'playerName', 'teamName', 'firstName', 'lastName',
]);

/** Strips the `:with` / `:without` suffix that split control columns sort by. */
function baseKey(sortKey: string): string {
  return String(sortKey).replace(/:(with|without)$/, '');
}

export function statPolarity(sortKey: string): StatPolarity {
  const key = baseKey(sortKey);
  if (NEUTRAL_STATS.has(key)) return 'neutral';
  if (LOWER_IS_BETTER.has(key)) return 'lower';
  return 'higher';
}

/** The direction that puts the best performers first. */
export function bestFirstDir(sortKey: string): SortDir {
  return statPolarity(sortKey) === 'lower' ? 'asc' : 'desc';
}

/** The direction Leaders Only pins a column to, or null if the column is neutral. */
export function lockedSortDir(sortKey: string): SortDir | null {
  const polarity = statPolarity(sortKey);
  if (polarity === 'neutral') return null;
  return polarity === 'lower' ? 'asc' : 'desc';
}

/**
 * Shared click-to-sort behaviour. In Leaders Only a column with a good direction
 * always snaps to it, and a neutral column ignores the click (null: leave the sort
 * as it is). Otherwise it's the usual toggle.
 */
export function resolveSortDir(
  nextKey: string,
  currentKey: string,
  currentDir: SortDir,
  leadersOnly: boolean
): SortDir | null {
  if (leadersOnly && LEADERS_LOCK_SORT) return lockedSortDir(nextKey);
  if (nextKey === currentKey) return currentDir === 'asc' ? 'desc' : 'asc';
  return 'desc';
}

/** The direction a fresh sort on `sortKey` starts in. */
export function seedSortDir(sortKey: string, leadersOnly: boolean): SortDir {
  return leadersOnly && LEADERS_LOCK_SORT ? bestFirstDir(sortKey) : 'desc';
}

/** How many rows of a ranked field of `total` stay visible. */
export function leadersVisibleCount(total: number): number {
  if (total <= 0) return 0;
  return Math.min(total, Math.max(LEADERS_MIN_ROWS, Math.ceil(total * LEADERS_TOP_FRACTION)));
}

/**
 * Trim a ranked list to its published leaders. Pass `enabled` false and the list
 * comes back untouched, so callers don't need to branch.
 */
export function leadersSlice<T>(rows: T[], enabled: boolean): T[] {
  if (!enabled || !LEADERS_TRIM) return rows;
  return rows.slice(0, leadersVisibleCount(rows.length));
}
