import React from 'react';
import { LogIn, PlayCircle, Shield, Target, Trophy, Flag, User, Users } from 'lucide-react';
import { BoxScoreHelpList } from './ui/BoxScore';

/** One tutorial the Info page can start. App owns the tours; this page only lists them. */
export interface InfoTutorial {
  id: string;
  title: string;
  /** Where it runs, e.g. "Tracker, with a game open". */
  where: string;
  description: string;
  audience: 'everyone' | 'signedIn' | 'moderator';
  play: () => void;
}

const CONTACT_EMAIL = 'quadballreference@gmail.com';
const CONTACT_REDDIT = 'https://www.reddit.com/user/quadballreference';

const linkClass = 'text-red-600 font-bold hover:underline';

function Contact() {
  return (
    <>
      email <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>{CONTACT_EMAIL}</a> or message{' '}
      <a href={CONTACT_REDDIT} target="_blank" rel="noopener noreferrer" className={linkClass}>u/quadballreference</a> on Reddit
    </>
  );
}

/** The table of contents and the sections share these ids. Routing is hash-based, so the
 *  contents list scrolls with JavaScript instead of #anchors, which would change the route. */
const SECTIONS = [
  { id: 'info-tutorials', label: 'Tutorials' },
  { id: 'info-overview', label: 'What’s on the site' },
  { id: 'info-roles', label: 'Who can do what' },
  { id: 'info-stats', label: 'Stats' },
  { id: 'info-tracking', label: 'Tracking a game' },
  { id: 'info-add-game', label: 'Adding a game' },
  { id: 'info-fixing', label: 'Fixing mistakes' },
  { id: 'info-publishing', label: 'When stats go live' },
  { id: 'info-film', label: 'Reviewing film' },
  { id: 'info-moderators', label: 'Moderators' },
  { id: 'info-hide-stats', label: 'Hiding your stats' },
  { id: 'info-glossary', label: 'Stat glossary' },
] as const;

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="text-2xl sm:text-3xl font-extrabold border-b pb-3 text-gray-900 mb-5">{title}</h2>
      <div className="space-y-4 text-gray-700 leading-relaxed text-sm">{children}</div>
    </section>
  );
}

function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <h3 className="font-bold text-gray-900 text-base">{title}</h3>
      {children}
    </div>
  );
}

/** A glossary list: label, then definition. */
function Terms({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <ul className="space-y-2.5 text-sm text-gray-700">
      {items.map(([label, def]) => (
        <li key={label} className="flex gap-3">
          <strong className="text-gray-900 w-28 shrink-0">{label}</strong>
          <span>{def}</span>
        </li>
      ))}
    </ul>
  );
}

function GlossaryGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="font-bold text-gray-900 uppercase tracking-widest text-xs mb-3 opacity-70 border-b pb-1">{title}</h4>
      {children}
    </div>
  );
}

function TutorialCard({ t, locked, onSignIn }: { t: InfoTutorial; locked: boolean; onSignIn: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex-1">
        <h4 className="font-bold text-gray-900">{t.title}</h4>
        <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mt-0.5">{t.where}</p>
        <p className="text-sm text-gray-600 mt-2">{t.description}</p>
      </div>
      {locked ? (
        <button onClick={onSignIn} className="self-start flex items-center gap-2 px-3.5 py-1.5 border border-gray-300 hover:border-gray-400 text-gray-700 rounded-lg text-sm font-bold transition-all active:scale-95">
          <LogIn className="w-4 h-4" /> Sign in to try it
        </button>
      ) : (
        <button onClick={t.play} className="self-start flex items-center gap-2 px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold transition-all active:scale-95">
          <PlayCircle className="w-4 h-4" /> Play
        </button>
      )}
    </div>
  );
}

export function InfoPage({ tutorials, isSignedIn, canModerate, onSignIn }: {
  tutorials: InfoTutorial[];
  isSignedIn: boolean;
  canModerate: boolean;
  onSignIn: () => void;
}) {
  const groups: { audience: InfoTutorial['audience']; title: string; note: string; icon: React.ReactNode }[] = [
    { audience: 'everyone', title: 'For everyone', note: 'The two working pages start their tour by themselves the first time you open them.', icon: <Users className="w-4 h-4" /> },
    { audience: 'signedIn', title: 'Signed in', note: isSignedIn ? 'Things you can do with a Google sign-in.' : 'Sign in with Google to record events and add games.', icon: <User className="w-4 h-4" /> },
    { audience: 'moderator', title: 'Moderators', note: 'Manage starts its tour by itself the first time; the rest only run from here.', icon: <Shield className="w-4 h-4" /> },
  ];

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white rounded-xl shadow-sm border p-5 sm:p-8 space-y-12">
        <header className="space-y-4">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-gray-900">How Quadball Reference works</h1>
          <p className="text-gray-600">
            Stats here come from people watching game video and recording what happens, play by play. This page covers every
            part of the site: start with a tutorial, or jump to a section.
          </p>
          <nav aria-label="On this page" className="flex flex-wrap gap-2">
            {SECTIONS.map(s => (
              <button key={s.id} onClick={() => scrollTo(s.id)} className="px-2.5 py-1 rounded-full border border-gray-200 text-xs font-semibold text-gray-600 hover:border-red-300 hover:text-red-700">
                {s.label}
              </button>
            ))}
          </nav>
        </header>

        {/* ---------------------------------------------------------------- Tutorials */}
        <section id="info-tutorials" className="scroll-mt-20 space-y-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900">Play a tutorial</h2>
            <p className="text-sm text-gray-600 mt-1">
              Each one takes you to the right page and points at the real buttons. Leave any time with Skip or Esc, and come
              back here to play it again.
            </p>
          </div>
          {groups.filter(g => g.audience !== 'moderator' || canModerate).map(g => {
            const list = tutorials.filter(t => t.audience === g.audience);
            if (!list.length) return null;
            return (
              <div key={g.audience} className="rounded-2xl bg-red-50/50 border border-red-100 p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="flex items-center gap-2 font-extrabold text-gray-900">{g.icon} {g.title}</h3>
                  <p className="text-xs text-gray-500 mt-0.5">{g.note}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {list.map(t => <TutorialCard key={t.id} t={t} locked={g.audience === 'signedIn' && !isSignedIn} onSignIn={onSignIn} />)}
                </div>
              </div>
            );
          })}
        </section>

        {/* ---------------------------------------------------------------- Overview */}
        <Section id="info-overview" title="What’s on the site">
          <ul className="space-y-2 list-disc pl-5">
            <li><strong>Stats</strong>: leaderboards for players and teams, for quadball (chasers and keepers), dodgeball (beaters) and the flag (seekers). Click any name for that player’s or team’s page.</li>
            <li><strong>Tracker</strong>: every game with a video. Open one to watch it with its events alongside, and, signed in, to record events yourself.</li>
            <li><strong>Film</strong>: a film-session player for coaches and teams. Play a file from your computer or a game’s YouTube video, draw on it, step frame by frame and bookmark moments.</li>
            <li><strong>Info</strong>: this page.</li>
          </ul>
          <p>
            Press <kbd className="bg-gray-100 px-1.5 py-0.5 rounded border border-gray-200 text-xs">Ctrl</kbd>/<kbd className="bg-gray-100 px-1.5 py-0.5 rounded border border-gray-200 text-xs">⌘</kbd> + <kbd className="bg-gray-100 px-1.5 py-0.5 rounded border border-gray-200 text-xs">K</kbd> anywhere to search for a player, team or game.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Roles */}
        <Section id="info-roles" title="Who can do what">
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-gray-200 rounded-lg">
              <thead className="bg-gray-50 text-left">
                <tr>
                  <th className="p-2.5 font-bold text-gray-900 w-40">Who</th>
                  <th className="p-2.5 font-bold text-gray-900">Can</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 align-top">
                <tr>
                  <td className="p-2.5 font-semibold">Anyone</td>
                  <td className="p-2.5">Browse every stat, watch any game with its events, vote on events, suggest fixes, and use Film. No account needed.</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold">Signed in with Google</td>
                  <td className="p-2.5">All of that, plus: see every stat column, record events, edit or delete your own events, and add games. Your events count as soon as you save them.</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold">Moderators</td>
                  <td className="p-2.5">All of that, plus: the Manage tab (games, teams, rosters, tournaments, players), marking a team’s tracking complete, accepting or rejecting suggestions, and editing anyone’s events.</td>
                </tr>
                <tr>
                  <td className="p-2.5 font-semibold">Admin</td>
                  <td className="p-2.5">Deleting things, seasons and leagues, granting moderator access, and hiding players from the stat pages.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            Your account is shown as a user number (top right), never your name or email. If a moderator needs to find something you
            recorded, open the account menu and use <strong>Copy your ID</strong>.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Stats */}
        <Section id="info-stats" title="Stats">
          <Sub title="The three tabs">
            <p>
              <strong>Quadball</strong> covers chasers and keepers, with Box Score, Rate Score, Plus/Minus, Advanced and Team tables.{' '}
              <strong>Dodgeball</strong> covers beaters, as Pairs (time two beaters spent on together), Solo, and Team.{' '}
              <strong>Flag</strong> covers seekers. The ⓘ button on a table explains its columns, and the{' '}
              <button onClick={() => scrollTo('info-glossary')} className={linkClass}>glossary</button> below has all of them.
            </p>
          </Sub>
          <Sub title="Which games count">
            <p>
              A game’s stats go live team by team, once a moderator marks that team’s tracking complete (see{' '}
              <button onClick={() => scrollTo('info-publishing')} className={linkClass}>When stats go live</button>). The switch next to the tabs picks which games you see:
            </p>
            <ul className="space-y-1.5 list-disc pl-5">
              <li><strong>Complete Games</strong> (the default): both teams marked complete.</li>
              <li><strong>With Partial Games</strong>: adds games where one team is complete. Only that team’s players get stat lines; the other side is there only as the opponent.</li>
              <li><strong>All Stats</strong>: every game with any events, finished or not, both teams as tracked so far. Handy for seeing your own entries straight away.</li>
            </ul>
            <p>Seasons from 2020 and earlier aren’t included.</p>
          </Sub>
          <Sub title="Filters">
            <p>
              <strong>Filters</strong> narrows by season, league, tournament and team, and by position (chasers or keepers only), whether the flag was
              on the pitch, a minimum number of games, or a name. <strong>Separate Control</strong> splits quadball player stats into time with and
              without dodgeball control. A season is the season year, not the calendar year: USQ’s 2025 season includes games played in spring 2026.
            </p>
          </Sub>
          <Sub title="Signed out vs. signed in">
            <p id="leaders-only">
              Signed out, the player tables leave out the unflattering columns (misses, turnovers, scoring percentages and the off-field and relative
              plus/minus ratios) and the Advanced tab. Team tables are complete either way. Sign in to see everything.
            </p>
          </Sub>
          <Sub title="Player pages, team pages and box scores">
            <ul className="space-y-1.5 list-disc pl-5">
              <li><strong>Player page</strong>: season stats for each position they’ve played, a game log (pick a season), career history by league and season, and a game timeline showing when they were on the pitch. Click a stretch on the timeline to watch that moment.</li>
              <li><strong>Team page</strong>: a game log by season with team ratings, and its history by league and season.</li>
              <li><strong>Box score</strong>: a single game’s score, a by-phase breakdown (before the flag, flag on pitch, after), each team’s box score and beater pairs, and <strong>Watch Video</strong>. Box scores show every event recorded for the game, whether or not it’s marked complete.</li>
            </ul>
            <p>Player and team pages follow the same Complete / Partial / All switch and filters as the Stats page.</p>
          </Sub>
        </Section>

        {/* ---------------------------------------------------------------- Tracking */}
        <Section id="info-tracking" title="Tracking a game">
          <Sub title="Finding a game">
            <p>The <strong>Tracker</strong> tab lists every game with a video, grouped by tournament, in three columns:</p>
            <ul className="space-y-1.5 list-disc pl-5">
              <li><strong>Complete</strong>: both teams fully tracked, subs included.</li>
              <li><strong>Incomplete</strong>: not started, in progress, one team done, or both done but missing subs.</li>
              <li><strong>Needs ID</strong>: has events with no player, or with a temp player standing in for someone. Good places to help out.</li>
            </ul>
          </Sub>
          <Sub title="The game page">
            <p>
              The video sits on the left with the live score and skip buttons under it; the score is worked out from the recorded events, not read off
              the video. On the right are tabs:
            </p>
            <ul className="space-y-1.5 list-disc pl-5">
              <li><strong>Events</strong>: everything recorded, in video order. <strong>Now</strong> jumps to the current moment, and the filter shows one team, possessions and scoring, or (signed in) <strong>Needs Updates</strong>: events missing a tag, player or position.</li>
              <li><strong>Record</strong> (signed in): the buttons for logging events.</li>
              <li><strong>Players</strong>: who’s on the pitch by position, with live goals, assists and plus/minus, plus beaters’ control time and seekers’ time on.</li>
              <li><strong>Momentum</strong>: the score difference over time and the game’s biggest runs. Click to jump the video.</li>
            </ul>
            <p>
              On a wide screen, the corner button on a tab gives it a column of its own. <strong>Swap sides</strong>, on the scoreboard, flips which team
              shows on which side, just for you.
            </p>
          </Sub>
          <Sub title="Recording">
            <p>
              Press an event button and it’s stamped at the current video time, then waits in the <strong>Pending Events Queue</strong> so you can pick the
              player and nudge the time before saving. Partial tracking is welcome; you don’t have to do a whole game, or both teams. Accuracy matters more than
              coverage.
            </p>
            <ul className="space-y-1.5 list-disc pl-5">
              <li><strong>Possessions.</strong> Every possession ends in a goal, a miss or a turnover. Goals and misses always get a player. Only name a player on a turnover when it was clearly theirs; a team turnover still counts in team stats.</li>
              <li><strong>Subs.</strong> Sub everyone in before the first whistle, then log changes as they happen. <strong>+ Next</strong> on a sub card logs a whole line change at one timestamp, which is close enough.</li>
              <li><strong>Control.</strong> Mark dodgeball control each time it changes sides. It has no player: who’s “responsible” for control is too tangled to call.</li>
              <li><strong>Pins.</strong> Not sure what happened? Drop a pin and come back to it. Pins and unsaved pending events are kept in your browser only.</li>
            </ul>
          </Sub>
          <Sub title="Temp players">
            <p>
              Can’t tell who it was, or they aren’t on the roster? Pick <strong>+ Temp player</strong> (Temp A, Temp B…) and record as normal. Later, open the
              temp and choose <strong>Who is it?</strong> to move their events to the real player. A temp’s events count toward team stats but get no row on the
              leaderboards, and the game sits in Needs ID until they’re named. If the player isn’t on the roster yet, a moderator has to add them.
            </p>
          </Sub>
          <p>
            On a game you added yourself, or as a moderator, the Players tab is a second way to record: click a name for quick actions, or drag players
            between positions and the bench to sub.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Adding a game */}
        <Section id="info-add-game" title="Adding a game">
          <p>
            Signed in, use <strong>Add a game</strong> at the top of the Tracker tab. You need the YouTube link, the two teams, and where it was played: a
            tournament if there is one, or else a season or league. The date and the game’s name (“Pool Play 3”, “Final”) are optional but help people
            find it.
          </p>
          <p>
            Search the list first. If the video is already on the site you’ll be taken to that game instead of making a second copy. The game opens as
            soon as it’s added, ready to record.
          </p>
          <p>
            Teams, tournaments and rosters are set up by moderators. If one you need is missing, ask a moderator (see{' '}
            <button onClick={() => scrollTo('info-moderators')} className={linkClass}>Moderators</button>), and use temp players in the meantime.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Fixing */}
        <Section id="info-fixing" title="Fixing mistakes">
          <p>Nothing waits for approval, so the record is kept right by everyone watching. On any event, anyone can:</p>
          <ul className="space-y-1.5 list-disc pl-5">
            <li><strong>Vote</strong> with ✓ (accurate) or ✕ (not). Press the same one again to take your vote back.</li>
            <li><strong>Suggest a fix</strong> (speech bubble): say what the event should be.</li>
            <li><strong>Suggest a removal</strong> (circle-slash): pick the closest reason, like a duplicate or something that didn’t happen.</li>
          </ul>
          <p>
            The <strong>+</strong> at the top of the Events tab suggests a missing event; open the panel’s header with the arrow if you don’t see it.
            Moderators accept or reject suggestions; accepting applies the change. If you recorded an event yourself, you can just edit or delete it.
            Suggestions are made on the Tracker; Film lets you vote only.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Publishing */}
        <Section id="info-publishing" title="When stats go live">
          <p>
            Every event counts as soon as it’s saved, and shows straight away under <strong>All Stats</strong>. The default Stats view waits for a
            moderator to mark each team’s tracking done, from the Events tab’s header:
          </p>
          <ul className="space-y-1.5 list-disc pl-5">
            <li><strong>Complete</strong>: every event and every sub for that team is in.</li>
            <li><strong>Complete (No Subs)</strong>: every play is in but subs weren’t tracked. Counting stats are fine; anything built on who was on the pitch is thin, and RAPM, CVA and BVA leave the game out.</li>
          </ul>
          <p>
            Each team is marked separately, so whoever tracked one side can have it published without waiting for the other. One team complete puts
            the game under With Partial Games; both, under Complete Games. So when you finish a team, let a moderator know.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Film */}
        <Section id="info-film" title="Reviewing film">
          <p>
            <strong>Film</strong> is for film sessions: a coach shares their screen and walks the team through a game. It plays a video file from your
            computer, or a game’s YouTube video. A file makes seeking instant and unlocks drawing, frame steps and the smooth-rewind shuttle; nothing is
            uploaded.
          </p>
          <ul className="space-y-1.5 list-disc pl-5">
            <li><strong>Game</strong>: open the video, pick its game, and (for a file) say where the first whistle or another moment is, so the game’s events, players, momentum and score follow your file. That lasts for your browser session and never changes the game.</li>
            <li><strong>Markup</strong>: skip and frame buttons, speeds from 0.25× to 2×, the shuttle, and pen, circle, arrow and Q/B markers for drawing on the picture.</li>
            <li><strong>Bookmarks</strong>: moments to come back to, with notes. Signed in, they’re saved to your account and only you can see them; signed out, they stay in your browser and move to your account when you sign in.</li>
          </ul>
          <p className="text-gray-500">
            Keys: Space or K play/pause, ← → (J L) 3 seconds, , . one frame, P pen, O circle, A arrow, V pointer, Z undo, C clear, B bookmark, F fullscreen.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Moderators */}
        <Section id="info-moderators" title="Moderators">
          <p>
            Moderators look after the shared setup everyone else picks from (teams, rosters, tournaments, players), tidy up games, settle suggestions, and
            mark teams complete so their stats publish. All of it lives on the <strong>Manage</strong> tab, in the account menu.
          </p>
          <p>
            To become one, or to ask for a missing team, tournament or roster, <Contact />. For moderator access, include your user ID: sign in, open the
            account menu (top right) and choose <strong>Copy your ID</strong>. Access is tied to that ID, not to an email address.
          </p>
        </Section>

        {/* ---------------------------------------------------------------- Hiding stats */}
        <Section id="info-hide-stats" title="Hiding your stats">
          <p>
            If you’d rather not appear on the stat pages, we’ll take you off them, no questions asked. You don’t need an account: <Contact /> with the
            name you play under and the team(s) you played for, so we hide the right person.
          </p>
          <p>Once you’re hidden:</p>
          <ul className="space-y-1.5 list-disc pl-5">
            <li>You’re left off every leaderboard on the Stats page, the Lists, and search.</li>
            <li>Your player page shows that your stats aren’t public.</li>
            <li>
              Your events stay in the games they belong to, so team and league totals still add up and nothing has to be re-tracked. That means your name
              can still appear in a single game’s box score and its event log.
            </li>
          </ul>
          <p>Changed your mind? Ask the same way and you’ll be back.</p>
        </Section>

        {/* ---------------------------------------------------------------- Glossary */}
        <Section id="info-glossary" title="Stat glossary">
          <Sub title="How time and possessions are counted">
            <Terms items={[
              ['Minutes', 'Game-clock time on the pitch. Clock stoppages don’t count. “/20” stats are per 20 of the player’s own minutes on the pitch.'],
              ['Possession', 'A new possession starts each time a goal, miss or turnover is logged for the other team. “/25” stats and ratings are per 25 of their team’s possessions that started while they were on.'],
              ['With / W/O', 'With Separate Control on, quadball player stats split into time when their team had dodgeball control (With) and didn’t (W/O).'],
            ]} />
          </Sub>

          <div className="space-y-6 pt-2">
            <h3 className="text-xl font-bold text-emerald-800 flex items-center gap-2"><Trophy className="w-5 h-5" /> Quadball (chasers and keepers)</h3>
            <GlossaryGroup title="Box Score (+ shows the tag columns)">
              <BoxScoreHelpList className="space-y-2.5 text-sm text-gray-700" itemClassName="flex gap-3" labelClassName="text-gray-900 w-28 shrink-0" sep="" />
            </GlossaryGroup>
            <GlossaryGroup title="Rate Score">
              <Terms items={[
                ['MIN/G', 'Minutes on the pitch per game.'],
                ['G/G, A/G, PTS/G, TO/G', 'Goals, assists, points (goals + assists) and turnovers per game.'],
                ['…/20', 'The same, per 20 minutes on the pitch.'],
                ['…/25', 'The same, per 25 of their team’s possessions while they were on.'],
              ]} />
            </GlossaryGroup>
            <GlossaryGroup title="Plus/Minus">
              <Terms items={[
                ['+', 'Goals their team scored while they were on the pitch.'],
                ['−', 'Goals their team conceded while they were on the pitch.'],
                ['+/−', '+ minus −.'],
                ['+:−', '+ divided by −. ∞ if they never conceded.'],
                ['Off+:−', 'Their team’s +:− in the same games while they were off the pitch.'],
                ['REL +:−', '+:− minus Off+:−. Above 0 means their team does better with them on.'],
              ]} />
            </GlossaryGroup>
            <GlossaryGroup title="Advanced (signed in)">
              <Terms items={[
                ['ORTG', 'Offensive rating: team goals per 25 team possessions while they were on.'],
                ['DRTG', 'Defensive rating: goals conceded per 25 opponent possessions while they were on. Lower is better.'],
                ['NET', 'ORTG minus DRTG.'],
                ['RAPM', 'Regularized Adjusted Plus-Minus: their estimated effect on goal difference per 100 possessions, after accounting for every teammate and opponent on the pitch with them. Only games with both teams complete, subs included, count.'],
                ['CVA', 'Chaser Value Added: goal difference per 20 minutes on the pitch compared with an average chaser or keeper, adjusted for how much of that time their team had dodgeball control. Only fully tracked games count.'],
                ['EPR', 'Empty Possession Rate: share of their team’s possessions (while they were on) that ended in a turnover before any shot or drive. Lower is better.'],
                ['fEPR', 'Forced Empty Possession Rate: the same for the opponent’s possessions. Higher is better.'],
                ['USG%', 'Usage: (goals + assists + missed shots + turnovers) ÷ team possessions while they were on.'],
                ['GmSc', 'Game Score per 20 minutes on the pitch: plus/minus, plus credit for goals and assists, minus penalties for missed shots, turnovers and fouls.'],
              ]} />
            </GlossaryGroup>
            <GlossaryGroup title="Team">
              <Terms items={[
                ['G, A', 'Team goals and assists.'],
                ['Ms, Md, M', 'Missed shots, missed drives, and all misses.'],
                ['TO', 'All team turnovers, including those with no player named.'],
                ['…/G', 'Per game. PTS = goals + assists.'],
                ['ORTG, DRTG', 'Goals scored and conceded per 25 possessions.'],
                ['NET', 'ORTG minus DRTG.'],
              ]} />
            </GlossaryGroup>
          </div>

          <div className="space-y-6 pt-2">
            <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2"><Target className="w-5 h-5" /> Dodgeball (beaters)</h3>
            <GlossaryGroup title="Pairs and Solo (pairs count only time both were on together)">
              <Terms items={[
                ['GP', 'Games played (together, for a pair).'],
                ['+, −', 'Goals scored and conceded while on the pitch.'],
                ['+/−', 'Goal difference while on the pitch.'],
                ['CTRL', 'Minutes their team had dodgeball control while they were on.'],
                ['TOT', 'Total minutes on the pitch.'],
                ['CTRL%', 'CTRL ÷ TOT.'],
                ['+:−, Off+:−, REL +:−', 'As on the Quadball Plus/Minus tab.'],
                ['RAPM', 'Estimated effect on goal difference per 100 possessions, comparing beater lineups on both sides at once.'],
                ['EPR, fEPR', 'Empty and forced-empty possession rates while on the pitch.'],
                ['BVA', 'Beater Value Added: goal difference per 20 minutes on the pitch compared with an average beater (or pair), adjusted for dodgeball control.'],
              ]} />
            </GlossaryGroup>
            <GlossaryGroup title="Team">
              <Terms items={[
                ['CTRL', 'Minutes the team had dodgeball control.'],
                ['TOT', 'Total game-clock minutes.'],
                ['CTRL%', 'Share of game time with control.'],
                ['CTRL/G', 'Control minutes per game.'],
                ['Opp CTRL%', 'The rest of the game time (100 − CTRL%), including any time with no control logged.'],
              ]} />
            </GlossaryGroup>
          </div>

          <div className="space-y-6 pt-2">
            <h3 className="text-xl font-bold text-yellow-700 flex items-center gap-2"><Flag className="w-5 h-5" /> Flag (seekers)</h3>
            <GlossaryGroup title="Seekers">
              <Terms items={[
                ['GP', 'Games played as seeker.'],
                ['CTH', 'Flag catches.'],
                ['OpCTH', 'Catches by the other team while they were seeking.'],
                ['C%', 'Catches ÷ games played as seeker.'],
                ['MIN/G', 'Minutes seeking per game.'],
                ['AVG CTH', 'Average game-clock time from coming on to making the catch.'],
                ['FROM REL', 'Average time from the flag’s release to the catch.'],
                ['CTRL%', 'Share of their seeking time that their team had dodgeball control.'],
                ['DIFF', 'Average score margin, in points, just before their catches.'],
                ['GWC', 'Game-winning catches: catches that took their team to the set score.'],
              ]} />
            </GlossaryGroup>
          </div>
        </Section>
      </div>
    </div>
  );
}
