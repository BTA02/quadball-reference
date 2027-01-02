import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { connectOnfield, onfieldOrigin, type LinkSide, type OnfieldHello } from '../lib/onfieldLink';
import { parsePredictions } from '../lib/subPredictions';
import { buildImport, type DraftImport, type GameEventsDoc, type ImportSide } from '../lib/draftImport';
import { withoutDrafts } from '../lib/draftEvents';
import { gameFullName, matchupName, playerShortName, teamFullName, teamShortName, type GameParts } from '../lib/names';
import { ImportPreview } from './ImportPreview';

// Read as the page loads: the app shortens the address to a bare #/onfield before this view first
// shows. Kept for the session so a reload still finds its way back.
const openedFrom = onfieldOrigin(window.location.hash);
if (openedFrom) sessionStorage.setItem('qr_onfield', openedFrom);

interface GameRow { id: string; seasonId: string; homeTeamId: string; awayTeamId: string; homeCompletion?: string | null; awayCompletion?: string | null; date?: string }
interface VideoRow { id: string; youtubeId: string; gameId: string; title: string }
type TeamRow = { id: string; name: string; nickname?: string; [k: string]: any };
type PlayerRow = { id: string; firstName?: string; lastName?: string };

interface LoadedGame { video: VideoRow; now: GameEventsDoc; sides: { home: ImportSide; away: ImportSide }; link: { home: LinkSide; away: LinkSide }; clock: [number | null, number | null] }

const clockText = (t: number) => {
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t % 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`;
};

/**
 * The page onfield opens (#/onfield). It does one of two things, whichever onfield asked for:
 * pick the game a film belongs to and hand over its rosters, or take the subs onfield found and
 * write them into that game as drafts. See lib/onfieldLink for how the two windows talk.
 */
export function OnfieldView({ games, videos, teams, players, loaded, describeGame, allowed, userId, onSignIn, onImport, onOpenGame }: {
  games: GameRow[]; videos: VideoRow[]; teams: TeamRow[]; players: PlayerRow[];
  loaded: boolean;
  describeGame: (g: any) => GameParts;
  /** Moderators and the admin: rosters and drafts are theirs to handle. */
  allowed: boolean;
  userId: string;
  onSignIn: () => void;
  onImport: (gameId: string, plan: (now: GameEventsDoc) => DraftImport) => Promise<DraftImport | null>;
  onOpenGame: (video: VideoRow) => void;
}) {
  const [origin] = useState(() => openedFrom || sessionStorage.getItem('qr_onfield') || null);
  const [hello, setHello] = useState<OnfieldHello | null>(null);
  const [videoId, setVideoId] = useState('');
  const [search, setSearch] = useState('');
  const [game, setGame] = useState<LoadedGame | null>(null);
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState<{ text: string; video: VideoRow } | null>(null);
  const [busy, setBusy] = useState(false);
  const [skipComplete, setSkipComplete] = useState(true);
  const [includeUnnamed, setIncludeUnnamed] = useState(true);
  const wire = useRef<ReturnType<typeof connectOnfield> | null>(null);
  const hasOpener = !!origin && !!window.opener;

  useEffect(() => {
    if (!hasOpener) return;
    wire.current = connectOnfield(origin!, h => { setHello(h); setDone(null); });
    return () => wire.current?.stop();
  }, [origin, hasOpener]);

  const teamById = useMemo(() => new Map(teams.map(t => [t.id, t])), [teams]);
  const rows = useMemo(() => videos.flatMap(v => {
    const g = games.find(x => x.id === v.gameId);
    if (!g) return [];
    const match = matchupName(teamById.get(g.homeTeamId), teamById.get(g.awayTeamId));
    return [{ video: v, game: g, match, label: gameFullName(describeGame(g)) }];
  }), [videos, games, teamById, describeGame]);

  // The linked game when sending; otherwise the one whose YouTube video this film came from.
  useEffect(() => {
    if (!hello || !rows.length) return;
    const own = rows.find(r => r.video.id === hello.linkedVideoId) || rows.find(r => hello.youtubeId && r.video.youtubeId === hello.youtubeId);
    if (own) setVideoId(own.video.id);
  }, [hello, rows]);

  const picked = rows.find(r => r.video.id === videoId);
  useEffect(() => {
    setGame(null); setProblem('');
    if (!picked || !allowed || !players.length) return;
    let off = false;
    const roster = async (teamId: string) => {
      const found = await getDocs(query(collection(db, 'rosters'), where('teamId', '==', teamId), where('seasonId', '==', picked.game.seasonId)));
      if (found.empty) return [];
      const list = (await getDocs(collection(db, 'rosters', found.docs[0].id, 'players'))).docs.map(d => {
        const { playerId, number } = d.data() as { playerId: string; number: string };
        return { playerId, number: number || '', player: players.find(p => p.id === playerId) };
      });
      return list.map(r => ({ playerId: r.playerId, number: r.number, name: playerShortName(r.player, null, list) }));
    };
    void (async () => {
      try {
        const g = picked.game;
        const [home, away, snap] = await Promise.all([roster(g.homeTeamId), roster(g.awayTeamId), getDoc(doc(db, 'gameEvents', g.id))]);
        if (off) return;
        const now: GameEventsDoc = { events: snap.data()?.events || [], temps: snap.data()?.tempPlayers || [] };
        const mine = withoutDrafts(now.events).filter(e => e.videoId === picked.video.id);
        const times = (type: string) => mine.filter(e => e.type === type).map(e => e.videoTime);
        const side = (id: string, list: typeof home, completion: string | null | undefined, color: string) => {
          const t = teamById.get(id);
          return {
            drafts: { id, name: teamShortName(t), subsComplete: completion === 'complete', roster: list } as ImportSide,
            link: { id, name: teamFullName(t), short: teamShortName(t), color, roster: list.map(r => ({ id: r.playerId, name: r.name, number: r.number })) } as LinkSide,
          };
        };
        const ht = teamById.get(g.homeTeamId), at = teamById.get(g.awayTeamId);
        const h = side(g.homeTeamId, home, g.homeCompletion, ht?.colorPrimaryDark || ht?.colorPrimary || '#dc2626');
        const a = side(g.awayTeamId, away, g.awayCompletion, at?.colorPrimaryLight || at?.colorLight || '#2563eb');
        const starts = times('gameStart'), ends = times('gameEnd');
        setGame({
          video: picked.video, now, sides: { home: h.drafts, away: a.drafts }, link: { home: h.link, away: a.link },
          clock: [starts.length ? Math.min(...starts) : null, ends.length ? Math.max(...ends) : null],
        });
      } catch (error) {
        console.error('onfield: loading the game failed', error);
        if (!off) setProblem("Couldn't load that game's rosters. Check your connection and try again.");
      }
    })();
    return () => { off = true; };
  }, [picked?.video.id, allowed, players]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsed = useMemo(() => {
    if (hello?.mode !== 'send') return null;
    try { return parsePredictions(hello.predictions); } catch { return null; }
  }, [hello]);
  const build = (now: GameEventsDoc) => buildImport(parsed!, {
    now, video: { id: game!.video.id, gameId: game!.video.gameId }, userId, sides: game!.sides, skipComplete, includeUnnamed,
  });
  const preview = useMemo(() => (parsed && game && parsed.videoId === game.video.id ? build(game.now) : null), [parsed, game, skipComplete, includeUnnamed]); // eslint-disable-line react-hooks/exhaustive-deps

  const link = () => {
    if (!game || !picked) return;
    wire.current?.send({
      type: 'link', gameId: picked.game.id, videoId: game.video.id, youtubeId: game.video.youtubeId, title: `${picked.match}, ${picked.label}`,
      clockStart: game.clock[0], clockEnd: game.clock[1], home: game.link.home, away: game.link.away,
    });
    setDone({ text: `onfield now has the ${game.link.home.short} and ${game.link.away.short} rosters. You can close this window.`, video: game.video });
  };
  const write = async () => {
    if (!game) return;
    setBusy(true);
    const r = await onImport(game.video.gameId, build);
    setBusy(false);
    if (!r) return;
    wire.current?.send({ type: 'sent', count: r.added.length });
    setDone({ text: `${r.added.length} draft events are in the game. They count in no stats until you confirm them.`, video: game.video });
  };

  const q = search.trim().toLowerCase();
  const shown = q ? rows.filter(r => `${r.match} ${r.label} ${r.video.title}`.toLowerCase().includes(q)).slice(0, 30) : [];
  const primary = 'rounded-lg px-4 min-h-10 text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50';

  let body;
  if (!hasOpener) body = <p>Open this page from onfield, with its <b>Website</b> button. It can't be used on its own.</p>;
  else if (!loaded) body = <p>Loading…</p>;
  else if (!allowed) body = (
    <>
      <p>Rosters and drafts need a moderator account.</p>
      <button onClick={onSignIn} className={primary}>Sign in</button>
    </>
  );
  else if (!hello) body = <p>Waiting for onfield. Keep its tab open.</p>;
  else if (done) body = (
    <>
      <p>{done.text}</p>
      <div className="flex gap-2">
        {hello.mode === 'send' && <button onClick={() => onOpenGame(done.video)} className={primary}>Open the game and check them</button>}
        <button onClick={() => window.close()} className="rounded-lg px-4 min-h-10 text-sm font-bold border border-gray-300 hover:bg-gray-50">Close this window</button>
      </div>
    </>
  );
  else body = (
    <>
      <div>
        <p className="text-xs text-gray-500">Film in onfield</p>
        <p className="font-semibold text-gray-900">{hello.title}</p>
      </div>
      {picked && (
        <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
          <p className="text-xs text-gray-500">{hello.mode === 'send' ? 'Goes into' : picked.video.youtubeId === hello.youtubeId ? 'Matched by its YouTube video' : 'Game'}</p>
          <p className="font-bold text-gray-900">{picked.match}</p>
          <p className="text-sm text-gray-600">{picked.label}</p>
          {game && (
            <p className="mt-1 text-sm text-gray-600">
              {[game.link.home, game.link.away].map(s => `${s.short}: ${s.roster.length} players`).join(', ')}
            </p>
          )}
          {game && hello.mode === 'link' && game.clock[0] === null && (
            <p className="mt-1 text-sm text-amber-700">No Start Clock event yet. Record one on Track, then link again, if you want onfield to fill in the starters.</p>
          )}
        </div>
      )}
      {hello.mode === 'link' && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{picked ? 'Not this game?' : 'Which game is it?'}</span>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by team or tournament" className="rounded border border-gray-300 px-3 min-h-10" />
        </label>
      )}
      {hello.mode === 'link' && q && (
        <ul className="max-h-72 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
          {shown.map(r => (
            <li key={r.video.id}>
              <button onClick={() => { setVideoId(r.video.id); setSearch(''); }} className="w-full text-left px-3 py-2 hover:bg-gray-50">
                <span className="block text-sm font-semibold">{r.match}</span>
                <span className="block text-xs text-gray-500">{r.label}</span>
              </button>
            </li>
          ))}
          {!shown.length && <li className="px-3 py-2 text-sm text-gray-500">No game matches that.</li>}
        </ul>
      )}
      {problem && <p className="text-sm text-red-700">{problem}</p>}
      {picked && !game && !problem && <p className="text-sm text-gray-500">Loading the rosters…</p>}
      {hello.mode === 'link' && game && <button onClick={link} className={primary}>Link this game</button>}
      {hello.mode === 'send' && game && (preview
        ? <ImportPreview preview={preview} sides={game.sides} formatTime={clockText} skipComplete={skipComplete} onSkipComplete={setSkipComplete}
            includeUnnamed={includeUnnamed} onIncludeUnnamed={setIncludeUnnamed} busy={busy} onWrite={() => void write()} />
        : <p className="text-sm text-red-700">These results aren't for this game. Link the game again in onfield.</p>)}
      {hello.mode === 'send' && !picked && <p className="text-sm text-red-700">The linked game is no longer on the site. Link the film again in onfield.</p>}
    </>
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-lg p-4 sm:p-8 flex flex-col gap-4 text-gray-800">
        <h2 className="text-2xl font-bold text-gray-900">{hello?.mode === 'send' ? 'Send drafts from onfield' : 'Link a game to onfield'}</h2>
        {body}
      </div>
    </div>
  );
}
