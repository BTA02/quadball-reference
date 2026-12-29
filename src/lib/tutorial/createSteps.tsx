import type { TutorialStep } from './types';

/**
 * ============================================================================
 *  THE MANAGE (MODERATOR) TUTORIAL SCRIPT
 * ============================================================================
 *
 * Runs the first time a moderator opens the Manage tab. Same rules as the game
 * tracker script in `trackerSteps.tsx` — see `types.ts` for the full step
 * contract.
 *
 * ----------------------------------------------------------------------------
 *  AVAILABLE TARGETS
 * ----------------------------------------------------------------------------
 *   [data-tour="create-tabs"]          the Manage section bar
 *   [data-tour="create-roster-select"] Rosters' "Add roster" button
 *   [data-tour="create-roster-list"]   Rosters list + search
 *   [data-tour="create-quick-add"]     Add player to roster box (needs a roster picked)
 *   [data-tour="create-team-list"]     Teams list + search
 *   [data-tour="create-team-form"]     Teams' "Add team" button
 *   [data-tour="create-player-list"]   Players list + search
 *   [data-tour="create-player-form"]   Players' "Add player" button
 *   [data-tour="create-game-list"]     Games list + search
 *   [data-tour="create-game-form"]     Games' "Add game" button
 *
 * Use `target: 'body'` with `placement: 'center'` for a card with no anchor.
 *
 * ----------------------------------------------------------------------------
 *  NOTE ON PLACEHOLDER COPY
 * ----------------------------------------------------------------------------
 * The wording below is scaffolding so the flow can be walked end to end.
 * Replace it.
 */
export const CREATE_STEPS: TutorialStep[] = [
  {
    id: 'create-welcome',
    target: 'body',
    placement: 'center',
    title: 'Welcome to the moderator tools',
    body: (
      <>
        <p>
          The Manage tab is where the things everyone else picks from get made: games, teams,
          rosters, tournaments and players. Authors can only choose from what exists here.
        </p>
        <p className="text-gray-500">
          Because this is shared scaffolding, a mistake here shows up in every game that uses it.
          Worth a minute to see how the pieces fit.
        </p>
      </>
    ),
  },
  {
    id: 'create-tabs',
    target: '[data-tour="create-tabs"]',
    placement: 'bottom',
    title: 'Five sections, one way of working',
    body: (
      <>
        <p>
          A <strong>game</strong> attaches a video to two <strong>teams</strong>; a{' '}
          <strong>roster</strong> ties <strong>players</strong> to a team for one season; a{' '}
          <strong>tournament</strong> groups games.
        </p>
        <p>
          Every section works the same: search the list, <strong>+ Add</strong> at the top right,
          and <strong>Edit</strong> on any row to change it.
        </p>
        <p className="text-gray-500">
          Rosters is the section you'll live in; the others are mostly one-offs.
        </p>
      </>
    ),
  },
  {
    id: 'create-team-list',
    target: '[data-tour="create-team-list"]',
    placement: 'auto',
    before: ctx => ctx.setCreateTab('teams'),
    title: 'Check whether the team already exists',
    body: (
      <p>
        Every team on the site, searchable by name, league or division. Start here rather than at
        the form — a duplicate team splits one club's history across two records, and merging them
        back together afterwards is a chore.
      </p>
    ),
  },
  {
    id: 'create-team-form',
    target: '[data-tour="create-team-form"]',
    placement: 'bottom',
    before: ctx => ctx.setCreateTab('teams'),
    title: 'Adding one that is genuinely new',
    body: (
      <p>
        <strong>Add team</strong> asks for a name, league and division. What you type is what every
        author picks from forever after, so spell it the way the league does.
      </p>
    ),
  },
  {
    id: 'create-player-list',
    target: '[data-tour="create-player-list"]',
    placement: 'auto',
    before: ctx => ctx.setCreateTab('players'),
    title: 'Search before you create',
    body: (
      <p>
        Every player already known to the site, searchable. A player exists once globally and gets
        attached to rosters season by season, so look here first — the same person appearing twice
        is the most common mess to clean up.
      </p>
    ),
  },
  {
    id: 'create-player-form',
    target: '[data-tour="create-player-form"]',
    placement: 'bottom',
    before: ctx => ctx.setCreateTab('players'),
    title: 'Adding someone new',
    body: (
      <p>
        <strong>Add player</strong> takes the legal or roster name first; that's what official rosters will match
        against. <strong>Preferred first name</strong> and <strong>nickname</strong> are optional
        and are what actually gets shown around the site, so put the name people know them by
        there rather than bending the legal name.
      </p>
    ),
  },
  {
    id: 'create-roster-select',
    target: '[data-tour="create-roster-select"]',
    placement: 'bottom',
    before: ctx => ctx.setCreateTab('rosters'),
    title: 'A roster is a team plus a season',
    body: (
      <p>
        <strong>Add roster</strong> asks for the team and the season. If that roster already exists,
        it opens instead. Keeping them per-season is what lets someone's history follow them as
        they move between teams.
      </p>
    ),
  },
  {
    id: 'create-roster-list',
    target: '[data-tour="create-roster-list"]',
    placement: 'right',
    before: ctx => ctx.setCreateTab('rosters'),
    title: 'Or jump to one that exists',
    body: (
      <p>
        Every roster already built, searchable by team or season, so "outlaws", "college" and
        "2026" all narrow the list. Click one to open it.
      </p>
    ),
  },
  {
    id: 'create-quick-add',
    // The quick-add box only exists once a roster is open.
    target: ['[data-tour="create-quick-add"]', '[data-tour="create-roster-editor"]'],
    placement: 'left',
    before: ctx => ctx.setCreateTab('rosters'),
    title: 'Filling the roster',
    body: (
      <>
        <p>
          Start typing a name and matching players appear. Pick one, add their jersey number, and
          they're on the roster. If nobody matches, the dropdown offers{' '}
          <strong>Create new player</strong> so you don't have to leave for the Players tab.
        </p>
        <p className="text-gray-500">
          It's built for the keyboard — type, pick, number, enter, repeat.
        </p>
      </>
    ),
  },
  {
    id: 'create-game-form',
    target: '[data-tour="create-game-form"]',
    placement: 'bottom',
    before: ctx => ctx.setCreateTab('games'),
    title: 'Adding a game',
    body: (
      <p>
        <strong>Add game</strong> takes a YouTube link and the two teams. Anyone signed in can also
        add a game from the Tracker tab; this list is where you fix one up afterwards with{' '}
        <strong>Edit</strong>, e.g. a wrong tournament or date.
      </p>
    ),
  },
  {
    id: 'create-finish',
    target: 'body',
    placement: 'center',
    title: "That's the tools",
    body: (
      <>
        <p>
          Rough order for a new event: add any missing teams, build each roster for the season,
          then add the games. After that it's authors' work, and yours again when a team is done:
          marking it complete is what publishes its stats.
        </p>
        <p className="text-gray-500">
          The Info page has this tour plus shorter ones for building a roster and wrapping up a
          game.
        </p>
      </>
    ),
  },
];
