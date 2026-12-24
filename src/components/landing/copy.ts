/**
 * Every word on the landing page, in one place so it can be edited without touching layout.
 * Images come from `npm run capture-landing`; `image` is the file name in public/landing.
 */
export interface Shot {
  image: string;
  title: string;
  body: string;
  href: string;
  alt: string;
  /** The layout doesn't exist on a phone, so there is no phone screenshot of it. */
  wideOnly?: boolean;
}

export const HERO = {
  title: 'Quadball stats, tied to the video they came from',
  body: 'Watch a game and the numbers keep up with it. Every goal, turnover and catch on this site is tagged to the second it happened, so you can check any stat against the tape.',
  primary: 'Browse the stats',
  secondary: 'Watch a game',
};

export const WATCH = {
  title: 'One game, set up how you like it',
  body: 'Keep it to a single panel, or pull panels out until the whole game is in front of you.',
  shots: [
    {
      image: 'watch-events', title: 'Events', href: '#/tracker',
      body: 'A running log of the game. Tap any event to jump the video there.',
      alt: 'Track page with the video panel beside the event log',
    },
    {
      image: 'watch-players', title: 'Players', href: '#/tracker',
      body: 'Who is on the pitch right now, by position, with their line so far.',
      alt: 'Track page with both teams’ on-pitch lineups beside the video panel',
    },
    {
      image: 'watch-momentum', title: 'Momentum', href: '#/tracker',
      body: 'The score as a race, with runs, lead changes and dodgeball control.',
      alt: 'Track page with a score-over-time chart beside the video panel',
    },
    {
      image: 'watch-multiview', title: 'Side by side', href: '#/tracker',
      body: 'Give panels their own space and see the lineup, chart and log together.',
      alt: 'Track page with players, momentum and events panels open at once',
      wideOnly: true,
    },
  ] as Shot[],
};

export const STATS = {
  title: 'Numbers for every position',
  body: 'Quadball, dodgeball and flag play each get their own tables, because they are different jobs.',
  shots: [
    {
      image: 'stats-quadball', title: 'Quadball', href: '#/stats',
      body: 'Goals, assists, shooting, turnovers and plus/minus for chasers and keepers.',
      alt: 'Quadball leaderboard sorted by points',
    },
    {
      image: 'stats-dodgeball', title: 'Dodgeball', href: '#/stats?sport=beaters',
      body: 'Beaters rated as pairs, solo or by team: control time and what happened during it.',
      alt: 'Beater pairs table with control time and plus/minus',
    },
    {
      image: 'stats-flag', title: 'Flag', href: '#/stats?sport=seekers',
      body: 'Catches, catch rate, and how long each one took from the release.',
      alt: 'Seeker table with catches and average catch time',
    },
    {
      image: 'stats-profile', title: 'Player pages', href: '#/stats',
      body: 'Season totals and a game log for every player. Pick a name in any table.',
      alt: 'A player page with season stats and a game log',
    },
  ] as Shot[],
};

export const RECORD = {
  title: 'Help tag a game',
  body: 'Hit a button when something happens and the moment is saved against the video. Fill in who did it while play rolls on, then save.',
  shot: {
    image: 'watch-record', title: 'Record', href: '#/tracker',
    body: 'Events wait in a queue until you save them, so you can fix the player or the time first.',
    alt: 'Track page with the Record panel open and a goal ready to save',
  } as Shot,
  points: [
    { title: 'Start anywhere', body: 'Tag ten minutes of one game if that is all you have time for. Someone else can pick it up.' },
    { title: 'Get corrected, not deleted', body: 'Anyone can vote on an event or suggest a fix, with no account needed.' },
    { title: 'Publish a side at a time', body: 'Once a team’s events are finished, its stats count, even if the other side isn’t done.' },
  ],
};

export const CLOSING = {
  title: 'Got a game on YouTube?',
  body: 'Sign in with Google to start tagging. Reading the stats never needs an account.',
  button: 'Sign in with Google',
};

/**
 * Real moments from one USQ game, played from YouTube itself (an embed, never a copy of the
 * footage). Heat vs Boom Train, Space City Game 1: the same small-tournament USQ game the
 * Watch previews use. Times are the events' video times in that game's stats; each clip starts
 * a little before the event and stops just after. No player names: the stats are the point.
 */
export interface Clip {
  youtubeId: string;
  /** The event's video time, in seconds. */
  at: number;
  /** Seconds of lead-in before the event, and run-out after it. */
  before: number;
  after: number;
  title: string;
  body: string;
}

export const CLIPS = {
  title: 'Every stat has a moment on the tape',
  body: 'These are three of the events behind the numbers, played straight from the game video. Pick one and it starts a few seconds before the play.',
  game: 'Texas Hill Country Heat vs Boom Train · Space City, Game 1 · USQ',
  clips: [
    { youtubeId: '3yNE_TuWfwI', at: 295, before: 12, after: 6, title: 'Goal', body: 'Heat’s first goal of the game, tagged to the second it went through the hoop.' },
    { youtubeId: '3yNE_TuWfwI', at: 817, before: 10, after: 28, title: 'Two goals in 23 seconds', body: 'A Heat run. Both goals count in the scorers’ lines and the momentum chart.' },
    { youtubeId: '3yNE_TuWfwI', at: 2227, before: 15, after: 8, title: 'Flag catch', body: 'Boom Train’s seeker ends the flag runner’s day. 35 points, and the catch time on the Flag table.' },
  ] as Clip[],
};
