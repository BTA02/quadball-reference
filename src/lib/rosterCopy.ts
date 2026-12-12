/** Finding the roster that "copy from previous season" should pull from. */

interface RosterLike {
  id: string;
  teamId: string;
  seasonId: string;
}

interface SeasonLike {
  id: string;
  name?: string;
  leagueId?: string;
  division?: string | null;
  year?: string;
}

/** Seasons imported from the legacy data carry their year only in the name ("Fall 2016"). */
function seasonYear(season: SeasonLike | undefined): number | null {
  const match = String(season?.year || '').match(/\d{4}/) || String(season?.name || '').match(/\d{4}/);
  return match ? parseInt(match[0], 10) : null;
}

/**
 * The same team's most recent roster from an earlier year, or null if there isn't one.
 *
 * A team that skipped a year falls back to the last year it played. Where a team has rosters in
 * several competitions, the one in the target's own league (then division) wins.
 */
export function findPreviousRoster<R extends RosterLike>(
  target: RosterLike | undefined,
  rosters: R[],
  seasons: SeasonLike[],
): R | null {
  if (!target) return null;
  const seasonById = new Map(seasons.map(s => [s.id, s]));
  const targetSeason = seasonById.get(target.seasonId);
  const targetYear = seasonYear(targetSeason);
  if (!targetSeason || targetYear === null) return null;

  const affinity = (season: SeasonLike) => {
    if ((season.leagueId || '') !== (targetSeason.leagueId || '')) return 0;
    return (season.division || '') === (targetSeason.division || '') ? 2 : 1;
  };

  let best: { roster: R; affinity: number; year: number } | null = null;
  for (const roster of rosters) {
    if (roster.teamId !== target.teamId) continue;
    const season = seasonById.get(roster.seasonId);
    const year = seasonYear(season);
    if (!season || year === null || year >= targetYear) continue;
    const candidate = { roster, affinity: affinity(season), year };
    if (
      !best ||
      candidate.affinity > best.affinity ||
      (candidate.affinity === best.affinity && candidate.year > best.year)
    ) {
      best = candidate;
    }
  }
  return best?.roster ?? null;
}
