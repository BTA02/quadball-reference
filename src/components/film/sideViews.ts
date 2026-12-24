// "Side views": the panels that sit to the right of the video on the Track and Watch pages.
//
// Every side view is listed here once, with the pages it is allowed on. The Track page's four
// (Events, Record, Players, Momentum) still render from App.tsx's own tab model, so this list is
// the catalogue to pick from, not yet the thing Track renders from. The Watch page renders
// strictly from this list: adding a key to a view's `pages` is how it becomes available there
// (it also needs a body in FilmReviewView).
//
// The Track-only views need a game's recorded events and a YouTube player to sync against.
// A downloaded file names its game and clip start (see filmSource.ts), so allowing them on
// Watch later is a matter of mapping file time to YouTube time, not of guessing the game.

export type SidePage = 'track' | 'watch';

export type SideViewKey =
  | 'live_events'
  | 'record'
  | 'rosters'
  | 'momentum'
  | 'film'
  | 'markup'
  | 'bookmarks';

export interface SideViewDef {
  key: SideViewKey;
  label: string;
  /** One line on what it is for, shown in the Watch page's side view picker. */
  blurb: string;
  pages: SidePage[];
}

export const SIDE_VIEWS: SideViewDef[] = [
  { key: 'live_events', label: 'Events', blurb: 'The game’s event log, synced to the video.', pages: ['track', 'watch'] },
  { key: 'record', label: 'Record', blurb: 'Log new events at the current video time.', pages: ['track'] },
  { key: 'rosters', label: 'Players', blurb: 'Both rosters, with who is on pitch.', pages: ['track'] },
  { key: 'momentum', label: 'Momentum', blurb: 'Score over time.', pages: ['track'] },
  // Watch page order: Events comes after the Watch-only views.
  { key: 'film', label: 'Film', blurb: 'Pick a game, get its download command, open the file.', pages: ['watch'] },
  { key: 'markup', label: 'Markup', blurb: 'Skip, frame step, smooth rewind, and draw on the video.', pages: ['watch'] },
  { key: 'bookmarks', label: 'Bookmarks', blurb: 'Mark moments to come back to, with a note.', pages: ['watch'] },
];

export const sideViewsFor = (page: SidePage): SideViewDef[] => SIDE_VIEWS.filter(v => v.pages.includes(page));
