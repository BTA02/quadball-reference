import type { TutorialStep } from './types';

/**
 * ============================================================================
 *  THE FILM PAGE TUTORIAL SCRIPT
 * ============================================================================
 *
 * Runs the first time anyone opens the Film tab. Same rules as `trackerSteps.tsx`;
 * see `types.ts` for the step contract.
 *
 * ----------------------------------------------------------------------------
 *  AVAILABLE TARGETS (src/components/film/FilmReviewView.tsx)
 * ----------------------------------------------------------------------------
 *   [data-tour="film-stage"]          the video area (always there)
 *   [data-tour="film-transport"]      play / skip / mute / fullscreen bar under it
 *   [data-tour="film-tabs"]           the side panel tab bar (gone if every panel is popped out)
 *   [data-tour="film-view-<key>"]     a side panel's body, grouped or popped out:
 *                                     film (Game), markup, bookmarks, live_events, rosters, momentum
 *
 * `ctx.setFilmPanel(key)` switches the grouped tab before a step is shown.
 */
export const FILM_STEPS: TutorialStep[] = [
  {
    id: 'film-welcome',
    target: 'body',
    placement: 'center',
    title: 'Welcome to Film',
    body: (
      <>
        <p>
          Film is for watching tape together: a coach shares their screen and walks the team
          through a game, pausing, rewinding and drawing on the picture.
        </p>
        <p className="text-gray-500">
          Nothing here changes a game's events. Recording stays on the Tracker tab.
        </p>
      </>
    ),
  },
  {
    id: 'film-stage',
    target: '[data-tour="film-stage"]',
    placement: 'auto',
    showOn: 'desktop',
    title: 'Your video, or the game\'s',
    body: (
      <>
        <p>
          Open a video file from your computer, or drop one here. It plays straight from your
          disk, so seeking is instant, and nothing is uploaded.
        </p>
        <p>
          Or pick a game and play its YouTube video. YouTube is simpler, but drawing, frame steps
          and the smooth-rewind shuttle need a file.
        </p>
      </>
    ),
  },
  {
    id: 'film-game',
    target: ['[data-tour="film-view-film"]', '[data-tour="film-tabs"]'],
    placement: 'auto',
    before: ctx => ctx.setFilmPanel('film'),
    title: 'Game: link it to a game',
    body: (
      <>
        <p>Three steps, the last two optional:</p>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Open the video.</strong></li>
          <li><strong>Pick its game</strong> to bring in its events, players and score.</li>
          <li>
            <strong>Match the times</strong> (files only): tell it where the first whistle, or any
            other moment, is in your file. Use "It's where I paused" if you're already there.
          </li>
        </ul>
        <p className="text-gray-500">
          The match lasts for this browser session and never changes the game itself.
        </p>
      </>
    ),
  },
  {
    id: 'film-markup',
    target: ['[data-tour="film-view-markup"]', '[data-tour="film-tabs"]'],
    placement: 'auto',
    before: ctx => ctx.setFilmPanel('markup'),
    title: 'Markup: control and draw',
    body: (
      <>
        <p>
          Skip buttons, frame-by-frame steps, playback speed from 0.25× to 2×, and a shuttle slider
          for smooth rewinding.
        </p>
        <p>
          Draw with the pen, circle and arrow, or drop <strong>Q</strong> and <strong>B</strong>{' '}
          letter markers on the picture. Drawing pauses the video.
        </p>
        <p className="text-gray-500">
          Keys: Space play, ← → 3 seconds, , . one frame, P pen, O circle, A arrow, Z undo, C clear,
          F fullscreen.
        </p>
      </>
    ),
  },
  {
    id: 'film-bookmarks',
    target: ['[data-tour="film-view-bookmarks"]', '[data-tour="film-tabs"]'],
    placement: 'auto',
    before: ctx => ctx.setFilmPanel('bookmarks'),
    title: 'Bookmarks: moments to come back to',
    body: (
      <>
        <p>
          Press <strong>B</strong> (or the button here) to mark the current moment, and add a note.
          Click one to jump back to it.
        </p>
        <p className="text-gray-500">
          Signed in, they're saved to your account and only you can see them. Signed out, they stay
          in this browser and move into your account the next time you sign in.
        </p>
      </>
    ),
  },
  {
    id: 'film-tabs',
    target: ['[data-tour="film-tabs"]', '[data-tour="film-stage"]'],
    placement: 'auto',
    before: ctx => ctx.setFilmPanel('live_events'),
    title: 'Events, Players and Momentum',
    body: (
      <>
        <p>
          The same panels as the Tracker, following your video once a game is picked and its times
          are matched. You can still vote on events here; fixes and suggestions happen on the
          Tracker.
        </p>
        <p className="text-gray-500">
          Hover a tab and use its corner button to give it a column of its own.
        </p>
      </>
    ),
  },
  {
    id: 'film-transport',
    target: '[data-tour="film-transport"]',
    placement: 'top',
    title: 'Play controls',
    body: (
      <p>
        Play, skip 3 seconds either way, mute and fullscreen. In fullscreen the drawing tools come
        with you onto the picture. Once a game is linked, its live score sits beside this bar.
      </p>
    ),
  },
  {
    id: 'film-finish',
    target: 'body',
    placement: 'center',
    title: "That's Film",
    body: (
      <p className="text-gray-500">
        You can replay this from the <strong>Info</strong> page any time.
      </p>
    ),
  },
];
