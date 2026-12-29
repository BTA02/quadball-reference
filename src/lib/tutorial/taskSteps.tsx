import type { TutorialStep } from './types';

/**
 * ============================================================================
 *  TASK TUTORIALS
 * ============================================================================
 *
 * Short walkthroughs of one job each. Unlike the page tours they never start by
 * themselves: they run when someone presses Play on the Info page, which takes
 * them to the right screen first. Same step contract as `trackerSteps.tsx`
 * (see `types.ts`).
 */

/**
 * Signed in: add a game to track. Runs on the Tracker tab's game list.
 *
 *   [data-tour="add-game-button"]   "Add a game" above the list
 *   [data-tour="track-filters"]     Season / League / Division / Team filters
 *   [data-tour="track-sections"]    the Complete / Incomplete / Needs ID columns
 *   [data-tour="track-section-needsId"]
 *   [data-tour="add-game-dialog"]   the dialog, and inside it:
 *   [data-tour="add-game-link"]  [data-tour="add-game-teams"]
 *   [data-tour="add-game-event"] [data-tour="add-game-details"]
 */
export const ADD_GAME_STEPS: TutorialStep[] = [
  {
    id: 'add-game-welcome',
    target: 'body',
    placement: 'center',
    before: ctx => ctx.setAddGameOpen(false),
    title: 'Adding a game to track',
    body: (
      <>
        <p>
          Any game with a YouTube video can be tracked. If it isn't on the site yet, you can add it
          yourself; all you need is the link and the two teams.
        </p>
        <p className="text-gray-500">
          Teams, tournaments and rosters come from the moderators. If one is missing, ask them
          (see the Info page).
        </p>
      </>
    ),
  },
  {
    id: 'add-game-check',
    target: ['[data-tour="track-filters"]', '[data-tour="track-sections"]'],
    placement: 'bottom',
    title: 'Check it isn\'t here already',
    body: (
      <p>
        Narrow the list by season, league, division or team first. Two copies of one game split its
        events in half, and if you paste a video that's already here, you'll be sent to the existing
        game instead.
      </p>
    ),
  },
  {
    id: 'add-game-button',
    target: '[data-tour="add-game-button"]',
    placement: 'bottom',
    title: 'Add a game',
    body: <p>Not there? This opens the form. We'll open it for you now.</p>,
  },
  {
    id: 'add-game-link',
    target: '[data-tour="add-game-link"]',
    placement: 'bottom',
    before: ctx => ctx.setAddGameOpen(true),
    title: 'The video',
    body: (
      <p>
        Paste the YouTube link (or just its 11-character ID). Live streams and youtu.be links work
        too. If a stream holds several games, add the game you'll track.
      </p>
    ),
  },
  {
    id: 'add-game-teams',
    target: '[data-tour="add-game-teams"]',
    placement: 'bottom',
    before: ctx => ctx.setAddGameOpen(true),
    title: 'The two teams',
    body: (
      <p>
        Home and away decide which side of the scoreboard each team sits on. It doesn't have to
        match the video; anyone watching can swap sides for themselves.
      </p>
    ),
  },
  {
    id: 'add-game-event',
    target: '[data-tour="add-game-event"]',
    placement: 'top',
    before: ctx => ctx.setAddGameOpen(true),
    title: 'Where it was played',
    body: (
      <p>
        Pick the tournament if there is one; it carries the season and league along with it.
        Otherwise pick the season, or just the league. This decides which season's rosters the
        players come from, and where the game's stats are filed.
      </p>
    ),
  },
  {
    id: 'add-game-details',
    target: '[data-tour="add-game-details"]',
    placement: 'top',
    before: ctx => ctx.setAddGameOpen(true),
    title: 'Date and game',
    body: (
      <p>
        Optional, but they help people find it: the date, and which game it was, like "Pool Play 3"
        or "Semifinal".
      </p>
    ),
  },
  {
    id: 'add-game-after',
    target: '[data-tour="add-game-dialog"]',
    placement: 'auto',
    before: ctx => ctx.setAddGameOpen(true),
    title: 'Then start tracking',
    body: (
      <>
        <p>
          <strong>Add game</strong> opens it straight away, ready to record. As the person who
          added it, you can also record from the Players panel and drag players on and off.
        </p>
        <p className="text-gray-500">
          A moderator can fix the details later, and marks each team complete once its events are
          all in.
        </p>
      </>
    ),
  },
  {
    id: 'add-game-needs-id',
    target: ['[data-tour="track-section-needsId"]', '[data-tour="track-sections"]'],
    placement: 'auto',
    before: ctx => ctx.setAddGameOpen(false),
    title: 'Needs ID',
    body: (
      <p>
        Games land here while they have events with no player, or with a temp player standing in
        for someone. Open one, find the events, and say who it was to clear it.
      </p>
    ),
  },
];

/**
 * Moderators: build a roster. Runs on Manage > Rosters.
 *
 *   [data-tour="create-roster-select"]  "Add roster" button
 *   [data-tour="create-roster-list"]    rosters list + search
 *   [data-tour="create-roster-editor"]  the right-hand column (always there)
 *   [data-tour="create-quick-add"]      add-player box (a roster must be open)
 *   [data-tour="create-roster-players"] the roster's players + "Copy from" (a roster must be open)
 */
export const BUILD_ROSTER_STEPS: TutorialStep[] = [
  {
    id: 'roster-welcome',
    target: 'body',
    placement: 'center',
    before: ctx => ctx.setCreateTab('rosters'),
    title: 'Building a roster',
    body: (
      <p>
        A roster is one team in one season. Games pull their player lists from it, so a game can
        only name players who are on the roster for that season.
      </p>
    ),
  },
  {
    id: 'roster-find',
    target: '[data-tour="create-roster-list"]',
    placement: 'right',
    before: ctx => ctx.setCreateTab('rosters'),
    title: 'Find it, or add it',
    body: (
      <p>
        Search by team, league or season, and click a roster to open it. If it isn't there,{' '}
        <strong>Add roster</strong> asks for the team and season; if that roster already exists, it
        just opens.
      </p>
    ),
  },
  {
    id: 'roster-copy',
    target: ['[data-tour="create-roster-players"]', '[data-tour="create-roster-editor"]'],
    placement: 'left',
    before: ctx => ctx.setCreateTab('rosters'),
    title: 'Start from last season',
    body: (
      <p>
        Once a roster is open, <strong>Copy from</strong> (top right of its player list) brings
        over everyone from the team's previous season, with their numbers. Players already on the
        roster are left alone. Then add and remove the changes.
      </p>
    ),
  },
  {
    id: 'roster-add',
    target: ['[data-tour="create-quick-add"]', '[data-tour="create-roster-editor"]'],
    placement: 'left',
    before: ctx => ctx.setCreateTab('rosters'),
    title: 'Add players one by one',
    body: (
      <>
        <p>
          Type a name, pick the existing player, add a jersey number, press Enter. Always pick an
          existing player if they've played before; that's what joins their history across teams
          and seasons.
        </p>
        <p className="text-gray-500">
          Nobody matches? Choose <strong>Create new player</strong> and type a first and last name.
          Click a number on the roster to change it.
        </p>
      </>
    ),
  },
  {
    id: 'roster-finish',
    target: 'body',
    placement: 'center',
    title: 'Done',
    body: (
      <p>
        Open games pick up roster changes straight away. Taking someone off a roster, or deleting
        one, is for the admin.
      </p>
    ),
  },
];

/**
 * Moderators: wrap up a tracked game. Runs on an open game in the Tracker.
 *
 *   [data-tour="events-feed"]        the Events panel
 *   [data-tour="events-filter"]      its filter dropdown (Needs Updates)
 *   [data-tour="events-tools"]       density, suggestion inbox, + suggest missing event
 *   [data-tour="tracking-complete"]  the per-team completion selects
 */
export const WRAP_UP_STEPS: TutorialStep[] = [
  {
    id: 'wrap-welcome',
    target: 'body',
    placement: 'center',
    before: ctx => { ctx.setIsExpandedLayout(false); ctx.setRightPanelTab('live_events'); ctx.setEventsHeaderExpanded(true); },
    title: 'Wrapping up a game',
    body: (
      <p>
        A team's stats only count on the Stats page once a moderator marks that team complete. Before
        you do, three quick checks.
      </p>
    ),
  },
  {
    id: 'wrap-needs-updates',
    target: ['[data-tour="events-filter"]', '[data-tour="events-feed"]'],
    placement: 'left',
    before: ctx => { ctx.setRightPanelTab('live_events'); ctx.setEventsHeaderExpanded(true); },
    title: '1. Nothing left half-done',
    body: (
      <p>
        Choose <strong>Needs Updates</strong> here to list events missing a tag, a player or a
        position, and fix each with its Edit button. Temp players count too: name them from the
        Players panel.
      </p>
    ),
  },
  {
    id: 'wrap-suggestions',
    target: ['[data-tour="events-tools"]', '[data-tour="events-feed"]'],
    placement: 'left',
    before: ctx => { ctx.setRightPanelTab('live_events'); ctx.setEventsHeaderExpanded(true); },
    title: '2. Settle the suggestions',
    body: (
      <>
        <p>
          When anyone has suggested a fix, removal or missing event, an inbox with a count appears
          here. Accept or reject each one; accepting applies the change.
        </p>
        <p className="text-gray-500">
          Events with a lot of ✕ votes are worth a second look too.
        </p>
      </>
    ),
  },
  {
    id: 'wrap-complete',
    target: ['[data-tour="tracking-complete"]', '[data-tour="events-feed"]'],
    placement: 'left',
    before: ctx => { ctx.setRightPanelTab('live_events'); ctx.setEventsHeaderExpanded(true); },
    title: '3. Mark each team complete',
    body: (
      <>
        <p>
          Each team is marked on its own, so one side can be published while the other is still
          being tracked.
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Complete</strong>: every event and every sub is in.</li>
          <li>
            <strong>Complete (No Subs)</strong>: the plays are all in but subs weren't tracked.
            Goals, assists and the like count; anything that depends on who was on the pitch
            (minutes, plus/minus) will be thin, and RAPM, CVA and BVA leave the game out.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'wrap-finish',
    target: 'body',
    placement: 'center',
    title: 'Published',
    body: (
      <p>
        With one team complete the game counts under <strong>With Partial Games</strong> on the
        Stats page; with both, under <strong>Complete Games</strong>, the default. Setting a team
        back to Not Complete takes its stats down again.
      </p>
    ),
  },
];
