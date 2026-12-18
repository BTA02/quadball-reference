/**
 * Leaders Only — the stripped-down stats view for anyone who isn't signed in.
 *
 * Quadball is a casual sport, and a leaderboard that ranks everybody also ranks
 * somebody last. A signed-out visitor gets leaderboards that publish only the top
 * slice of the field for whichever column is being sorted, every sortable column
 * locked to its "best first" direction, and no filters (narrowing the pool to one
 * team would bring the whole roster above the cut). Seeing the full field, worst
 * included, takes a Google sign-in.
 *
 * Whether it's on is decided in App.tsx from the viewer's role: on for a signed-out
 * visitor (effectiveRole 'user'), off for anyone signed in. An admin can check the
 * public view with "View As: User", and anyone can with `?leaders=on`, which only
 * ever turns the mode on.
 */

// Kept local rather than imported from the StatsTable component so this module
// stays free of UI imports. Structurally identical to StatsTable's SortDir.
type SortDir = 'asc' | 'desc';

/** Fraction of the ranked field that stays visible. */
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
  'turnovers', 'turnoversPerGame', 'turnoversPerTwenty', 'turnoversPer20', 'turnoversPer25Possessions',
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
  if (leadersOnly) return lockedSortDir(nextKey);
  if (nextKey === currentKey) return currentDir === 'asc' ? 'desc' : 'asc';
  return 'desc';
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
  if (!enabled) return rows;
  return rows.slice(0, leadersVisibleCount(rows.length));
}
