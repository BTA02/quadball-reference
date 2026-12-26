/**
 * The one place that decides how players, teams, seasons and games are written out (Andrew, 2026-12-26).
 *
 *   Player  "A. Axtell 2"     initial, last name, jersey number: anything about a game in progress
 *           "Andrew Axtell"   full name: profiles and stat tables
 *   Team    "Heat"            scoreboard name (nickname)
 *           "Texas Hill Country Heat"
 *   Season  "2025 USQ Club"  year, league, division (if any): the order games use. Never the
 *           championship, and never the stored season name.
 *   Game    "[2026] [USQ] [Club] Diamond Cup XIV - Semifinals"
 *           year, league, division (if any), tournament - game. That order never changes; a page
 *           may drop parts it already shows another way (the year under a year filter, say).
 *           On a player's or team's page: "vs. Boom Train" over "Diamond Cup XIV - Pool Play".
 *
 * The bracketed parts are drawn as small tags by components/ui/GameName.tsx; plain-text places
 * (dropdowns, search) use the brackets.
 */
import { getScoreboardName } from './statsComputations';

interface PlayerLike { firstName?: string; lastName?: string }
interface TeamLike { name?: string; nickname?: string }

export const playerFullName = (p?: PlayerLike | null) => [p?.firstName, p?.lastName].filter(Boolean).join(' ') || 'Unknown player';

/**
 * "A. Axtell 2". `pool` is the rest of the roster: two players who would read the same get a
 * second letter ("An. Axtell").
 */
export function playerShortName(p?: PlayerLike | null, number?: string | null, pool: { player?: PlayerLike }[] = []): string {
  if (!p) return 'Unknown';
  const first = p.firstName || '';
  const last = p.lastName || '';
  const same = pool.filter(rp => rp.player && rp.player.lastName === last && (rp.player.firstName || '').charAt(0) === first.charAt(0));
  const initial = first && `${first.slice(0, same.length > 1 ? 2 : 1)}.`;
  return [initial, last, number?.trim()].filter(Boolean).join(' ') || 'Unknown';
}

export const teamFullName = (t?: TeamLike | null, fallback = 'Unknown team') => t?.name || fallback;
export const teamShortName = (t?: TeamLike | null, fallback = 'Unknown team') => (t?.name ? getScoreboardName(t) : fallback);

/** "US Quadball" -> "USQ", "Major League Quadball" -> "MLQ", "IQA" stays. */
export function leagueShortName(name: string): string {
  const words = name.trim().split(/\s+/);
  return words.length > 1 ? words.map(w => (w.length <= 3 ? w : w[0]).toUpperCase()).join('') : name;
}

/** "USQ Club", "MLQ" */
export const leagueDivisionName = (league?: string, division?: string | null) => [league && leagueShortName(league), division].filter(Boolean).join(' ');

export const seasonYear = (s?: SeasonLike | null) => s?.year || s?.name?.match(/\d{4}/)?.[0] || '';

/** "2025 USQ Club" */
export function seasonName(s: SeasonLike | null | undefined, leagues: { id: string; name: string }[], fallback = 'Unknown season'): string {
  if (!s) return fallback;
  const league = leagues.find(l => l.id === s.leagueId)?.name;
  return [seasonYear(s), leagueDivisionName(league, s.division)].filter(Boolean).join(' ') || s.name || s.id;
}

/** Newest season first, then by league and division. */
export const bySeason = (leagues: { id: string; name: string }[]) => (a: SeasonLike, b: SeasonLike) =>
  seasonYear(b).localeCompare(seasonYear(a)) || seasonName(a, leagues).localeCompare(seasonName(b, leagues));

/** The parts of a game's name, in the order they are written. */
export interface GameParts {
  year?: string;
  league?: string;
  division?: string;
  tournament?: string;
  /** The game identifier as entered: "Semifinals", "Game 1". */
  game?: string;
}

interface GameLike { seasonId?: string; tournamentId?: string; leagueId?: string; division?: string; tag?: string; date?: string }
interface SeasonLike { id: string; year?: string; name?: string; leagueId?: string; division?: string | null }
interface TournamentLike { id: string; name: string; seasonId?: string; leagueId?: string; division?: string; year?: string }

/** `year` is the season's year, so a spring 2026 USQ game is part of the 2025 season. */
export function gameParts(g: GameLike, data: { seasons: SeasonLike[]; tournaments: TournamentLike[]; leagues: { id: string; name: string }[] }): GameParts {
  const own = data.seasons.find(s => s.id === g.seasonId);
  const tournament = data.tournaments.find(t => t.id === g.tournamentId);
  const season = data.seasons.find(s => s.id === tournament?.seasonId) || own;
  const league = data.leagues.find(l => l.id === (season?.leagueId || tournament?.leagueId || g.leagueId));
  // Some games repeat the tournament in their identifier ("Space City - Game 2").
  const tag = g.tag?.trim() || '';
  const prefix = `${tournament?.name} - `;
  return {
    // The oldest games have a bare year for a season.
    year: seasonYear(season) || g.seasonId?.match(/^\d{4}$/)?.[0] || tournament?.year || g.date?.slice(0, 4) || undefined,
    league: league && leagueShortName(league.name),
    division: season?.division || tournament?.division || g.division || undefined,
    tournament: tournament?.name,
    game: (tournament && tag.startsWith(prefix) ? tag.slice(prefix.length) : tag) || undefined,
  };
}

/** The bracketed parts, minus any the page already shows. */
export const gameTags = (p: GameParts, omit: (keyof GameParts)[] = []) =>
  (['year', 'league', 'division'] as const).filter(k => p[k] && !omit.includes(k)).map(k => p[k]!);

/** "Diamond Cup XIV - Semifinals" */
export const gameEventName = (p: GameParts) => [p.tournament, p.game].filter(Boolean).join(' - ');

/** "[2026] [USQ] [Club] Diamond Cup XIV - Semifinals" */
export const gameFullName = (p: GameParts) => [...gameTags(p).map(t => `[${t}]`), gameEventName(p)].filter(Boolean).join(' ');

/** "[2025] [USQ] [Club] Diamond Cup": a tournament in a dropdown. */
export const tournamentFullName = (t: TournamentLike, data: Parameters<typeof gameParts>[1]) => gameFullName(gameParts({ tournamentId: t.id }, data));

/** Every tournament for a dropdown, newest season first. */
export const tournamentOptions = (tournaments: TournamentLike[], seasons: SeasonLike[], leagues: { id: string; name: string }[]) =>
  tournaments.map(t => ({ value: t.id, label: tournamentFullName(t, { tournaments, seasons, leagues }), year: gameParts({ tournamentId: t.id }, { tournaments, seasons, leagues }).year || '' }))
    .sort((a, b) => b.year.localeCompare(a.year) || a.label.localeCompare(b.label));

/** "Heat vs. Boom Train" */
export const matchupName = (home?: TeamLike | null, away?: TeamLike | null) => `${teamShortName(home, 'Home')} vs. ${teamShortName(away, 'Away')}`;
