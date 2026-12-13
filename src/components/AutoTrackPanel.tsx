import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cpu, Download, ListPlus, Loader2, MapPin, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  guessLeftTeam, helperCancel, helperJobs, helperResult, helperStart, parseResults, stretchOf,
  type FoundEvent, type HelperJob, type HelperRequest, type HelperResult,
} from '../lib/trackingHelper';
import { coveredBy, parsePredictions, playerFor, watchFrom, type PredictedSub, type Predictions, type RosterEntry } from '../lib/subPredictions';

interface TeamInfo { id: string; name: string; names: (string | undefined)[] }
interface Tagged { type: string | null; videoTime: number; teamId?: string | null; playerId?: string | null }
export interface QueueableGame { request: HelperRequest; tagged: boolean }

interface Props {
  game: { videoId: string; gameId: string; youtubeId: string; title: string };
  /** Other games live in the same upload, so the helper must be told which stretch is this one. */
  sharedUpload: boolean;
  home: TeamInfo; away: TeamInfo;
  saved: Tagged[]; drafts: Tagged[];
  now: () => number; seek: (t: number) => void; formatTime: (t: number) => string;
  onDraft: (found: { type: 'goal' | 'flag_catch'; t: number; teamId: string }[]) => void;
  onSaveClock: (found: { type: 'gameStart' | 'gamePause'; t: number }[]) => Promise<void>;
  otherGames: () => Promise<QueueableGame[]>;
  tracks: HelperResult['tracks']; onTracks: (tracks: HelperResult['tracks']) => void;
  roster: { home: RosterEntry[]; away: RosterEntry[] };
  onDraftSubs: (found: { type: 'sub_in' | 'sub_out'; t: number; teamId: string; playerId: string | null }[]) => void;
  onPin: (times: number[]) => void;
}

// Seconds. Operators can put a goal up more than a minute late, and each tag only accounts for one goal.
const SAME = 90;
const USED = 'qr_tracking_helper';
const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 min-h-9 text-xs font-bold transition-colors disabled:opacity-50';
const primary = `${button} bg-gray-900 text-white hover:bg-gray-700`, quiet = `${button} border border-gray-300 bg-white text-gray-700 hover:bg-gray-50`;

/** Admin only. Sends this game to the tracking helper and turns what it finds into drafts to check. */
export default function AutoTrackPanel(props: Props) {
  const { game, sharedUpload, home, away, saved, drafts, formatTime } = props;
  // undefined: not looked yet. Looking makes the browser ask about local network access, so wait for a click.
  const [jobs, setJobs] = useState<HelperJob[] | null | undefined>(undefined);
  const [result, setResult] = useState<HelperResult | null>(null);
  const [players, setPlayers] = useState(true);
  const [stretch, setStretch] = useState<{ from?: number; to?: number }>({});
  const known = stretchOf(saved, sharedUpload);
  const from = 'from' in stretch ? stretch.from : known.from, to = 'to' in stretch ? stretch.to : known.to;
  const [left, setLeft] = useState<'home' | 'away' | null>(null);
  const [ignored, setIgnored] = useState<FoundEvent[]>([]);
  const [others, setOthers] = useState<QueueableGame[] | null>(null);
  const [subs, setSubs] = useState<Predictions | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const job = jobs?.find(j => j.videoId === game.videoId);
  const busy = jobs?.some(j => j.state === 'waiting' || j.state === 'working') ?? false;

  const show = useCallback((r: HelperResult | null) => {
    setResult(r); setIgnored([]);
    if (r?.scoreboard) setLeft(guessLeftTeam(r.scoreboard.labels, home.names, away.names));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home.id, away.id]);

  const look = async () => {
    const found = await helperJobs();
    setJobs(found);
    if (!found) return;
    localStorage.setItem(USED, '1');
    show(await helperResult(game.videoId));
  };
  // Once it has worked on this computer, don't make them press Open on every game.
  useEffect(() => { if (localStorage.getItem(USED)) void look(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => void helperJobs().then(setJobs), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    if (job?.state === 'done') void helperResult(game.videoId).then(show);
  }, [job?.state, game.videoId, show]);

  const request: HelperRequest = { ...game, from, to, players };
  const needsStretch = sharedUpload && (from === undefined || to === undefined);
  const badStretch = to !== undefined && to - (from ?? 0) < 30;
  const start = async (requests: HelperRequest[]) => {
    try { await helperStart(requests); setJobs(await helperJobs()); setOthers(null); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'The helper is not answering.'); }
  };
  const downloadJob = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify([request], null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `track-${game.videoId}.json`; a.click();
    URL.revokeObjectURL(url);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    // Substitutions predicted by the sports-cv tracker (cv/FORMAT.md), or the helper's own results.
    try {
      const predicted = parsePredictions(text);
      if (predicted) {
        if (predicted.videoId !== game.videoId) toast.error('Those predictions are for a different video. Open that game and load them there.');
        else { setSubs(predicted); toast.success(`Loaded ${predicted.subs.length} predicted substitution events`); }
        return;
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : "Couldn't read that predictions file."); return; }
    try {
      const mine = parseResults(text).find(r => r.videoId === game.videoId);
      if (mine) show(mine); else toast.error('That file is for a different game. Open that game and load it there.');
    } catch { toast.error("That isn't a results file from the helper or a predictions file."); }
  };

  const teamOf = useCallback((side: 0 | 1 | null) => (left === null || side === null ? null : (side === 0) === (left === 'home') ? home : away), [left, home, away]);
  const goals = useMemo(() => {
    const used = new Set<Tagged>();
    const all = (result?.scoreboard?.events ?? []).filter(e => e.side !== null);
    return all.map(e => {
      const team = teamOf(e.side);
      const match = [...saved, ...drafts].filter(x => !used.has(x) && x.type === e.type && x.teamId === team?.id && Math.abs(x.videoTime - e.t) <= SAME)
        .sort((a, b) => Math.abs(a.videoTime - e.t) - Math.abs(b.videoTime - e.t))[0];
      if (match) used.add(match);
      return { e, team, known: !!match };
    });
  }, [result, saved, drafts, teamOf]);
  const fresh = goals.filter(g => !g.known && !ignored.includes(g.e));
  // A half-merged clock would corrupt game time, so it's all or nothing.
  const clock = saved.some(e => e.type === 'gameStart') ? [] : (result?.scoreboard?.events ?? []).filter(e => e.side === null);
  const add = (list: typeof fresh) => props.onDraft(list.flatMap(({ e, team }) => (team ? [{ type: e.type as 'goal' | 'flag_catch', t: e.t, teamId: team.id }] : [])));

  return (
    <section className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-3 flex flex-col gap-3 text-xs text-gray-700">
      <div className="flex items-center gap-2">
        <Cpu className="w-4 h-4 text-gray-500 shrink-0" />
        <h4 className="font-bold text-sm text-gray-900">Auto-track</h4>
        {jobs === undefined && <button onClick={() => void look()} className={`${primary} ml-auto`}>Open</button>}
      </div>

      {jobs === null && (
        <div className="flex flex-col gap-2">
          <p>The tracking helper isn't running on this computer. Start it with <b>cv/helper/start.cmd</b>, then try again. If the browser asks about your local network, allow it.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void look()} className={primary}>Try again</button>
            <button onClick={downloadJob} disabled={needsStretch || badStretch} className={quiet}><Download className="w-3.5 h-3.5" /> Job for another computer</button>
            <button onClick={() => fileRef.current?.click()} className={quiet}><Upload className="w-3.5 h-3.5" /> Load results</button>
          </div>
        </div>
      )}
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={e => { void upload(e.target.files?.[0]); e.target.value = ''; }} />

      {jobs !== undefined && (!job || job.state === 'done' || job.state === 'failed') && (
        <div className="flex flex-col gap-2">
          {job?.state === 'failed' && <p className="text-red-700">{job.error}</p>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {([['Start', from, 'from'], ['End', to, 'to']] as const).map(([name, value, key]) => (
              <span key={name} className="inline-flex items-center gap-1.5">
                {name}: <b className="font-mono">{value === undefined ? (name === 'Start' ? 'beginning' : 'end') : formatTime(value)}</b>
                <button onClick={() => setStretch(s => ({ ...s, [key]: props.now() }))} className="underline min-h-7">use video time</button>
                {value !== undefined && <button onClick={() => setStretch(s => ({ ...s, [key]: undefined }))} aria-label={`Clear ${name.toLowerCase()}`} className="p-1"><X className="w-3 h-3" /></button>}
              </span>
            ))}
          </div>
          {needsStretch && <p className="text-amber-800">This upload has more than one game in it. Set where this one starts and ends.</p>}
          {badStretch && <p className="text-amber-800">The end has to be at least 30 seconds after the start.</p>}
          {jobs && (
            <>
              <label className="inline-flex items-center gap-2"><input type="checkbox" checked={players} onChange={e => setPlayers(e.target.checked)} /> Follow the players too (slower)</label>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => void start([request])} disabled={needsStretch || badStretch} className={primary}><Cpu className="w-3.5 h-3.5" /> {result ? 'Run again' : 'Run on this computer'}</button>
                <button onClick={() => void props.otherGames().then(setOthers)} className={quiet}><ListPlus className="w-3.5 h-3.5" /> Queue more games</button>
              </div>
            </>
          )}
        </div>
      )}
      {others && <GamePicker games={others} players={players} onClose={() => setOthers(null)} onStart={start} />}

      {!!jobs?.length && (
        <ul className="flex flex-col gap-1.5">
          {jobs.filter(j => j.state !== 'done' || j.videoId !== game.videoId).map(j => (
            <li key={j.videoId} className="rounded border border-gray-200 bg-white px-2 py-1.5">
              <div className="flex items-center gap-2">
                {j.state === 'working' && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                <span className="truncate font-semibold">{j.title || j.videoId}</span>
                <span className="ml-auto shrink-0">{j.state === 'working' ? `${j.stage} ${Math.round(j.progress * 100)}%` : j.state === 'failed' ? 'Failed' : j.stage}</span>
                {j.state !== 'done' && <button aria-label="Remove" onClick={() => void helperCancel(j.videoId).then(helperJobs).then(setJobs)} className="p-1"><X className="w-3 h-3" /></button>}
              </div>
              {j.state === 'working' && <div className="mt-1 h-1 rounded bg-gray-200"><div className="h-full rounded bg-gray-900" style={{ width: `${j.progress * 100}%` }} /></div>}
            </li>
          ))}
        </ul>
      )}

      {result && !result.scoreboard && <p>No on-screen scoreboard in this video, so there are no goals to read.</p>}
      {result?.scoreboard && (
        <div className="flex flex-col gap-2 border-t border-gray-200 pt-3">
          <label className="flex items-center gap-2">
            Left on the scoreboard{result.scoreboard.labels[0] && ` (${result.scoreboard.labels[0]})`}:
            <select value={left ?? ''} onChange={e => setLeft((e.target.value || null) as typeof left)} className="rounded border border-gray-300 bg-white px-2 min-h-8 min-w-0">
              <option value="">Choose a team</option><option value="home">{home.name}</option><option value="away">{away.name}</option>
            </select>
          </label>
          {left && (
            <>
              <p>Final score read as <b>{result.scoreboard.final[left === 'home' ? 0 : 1]}–{result.scoreboard.final[left === 'home' ? 1 : 0]}</b> (home–away). {goals.length - fresh.length} of {goals.length} scores already handled.</p>
              {fresh.length > 0 && (
                <>
                  <ul className="flex flex-col max-h-64 overflow-y-auto rounded border border-gray-200 bg-white divide-y divide-gray-100">
                    {fresh.map(({ e, team }, i) => (
                      <li key={i} className="flex items-center gap-2 px-2 py-1">
                        <button onClick={() => props.seek(Math.max(0, e.t - 8))} className="font-mono underline min-h-7">{formatTime(e.t)}</button>
                        <span className="truncate"><b>{e.type === 'goal' ? 'Goal' : 'Flag catch'}</b> {team?.name}</span>
                        {e.late && <span title="Several scores went up at once, so the real moment is earlier" className="shrink-0 rounded bg-amber-100 px-1.5 text-amber-900">time is late</span>}
                        <button onClick={() => add([{ e, team, known: false }])} aria-label="Add to queue" title="Add to queue" className="ml-auto p-1.5"><Check className="w-3.5 h-3.5" /></button>
                        <button onClick={() => setIgnored(list => [...list, e])} aria-label="Ignore" title="Ignore" className="p-1.5"><X className="w-3.5 h-3.5" /></button>
                      </li>
                    ))}
                  </ul>
                  <button onClick={() => add(fresh)} className={`${primary} self-start`}>Add all {fresh.length} to the queue</button>
                </>
              )}
            </>
          )}
          {clock.length > 0 && <button onClick={() => void props.onSaveClock(clock as { type: 'gameStart' | 'gamePause'; t: number }[])} className={`${quiet} self-start`}>Save {clock.length} clock event{clock.length === 1 ? '' : 's'}</button>}
        </div>
      )}
      {subs && <SubReview subs={subs} home={home} away={away} roster={props.roster} tagged={[...saved, ...drafts]}
        seek={props.seek} formatTime={formatTime} onDraft={props.onDraftSubs} onPin={props.onPin} onClose={() => setSubs(null)} />}
      {result?.tracks && <label className="inline-flex items-center gap-2"><input type="checkbox" checked={!!props.tracks} onChange={e => props.onTracks(e.target.checked ? result.tracks : null)} /> Show player boxes on the video</label>}
    </section>
  );
}

// Below this, a sub involves nobody the tracker could identify: mostly one player's fragments
// looking like a new arrival. Shown only on request, as filler to pin or ignore.
const IDENTIFIED = 0.15;

/** Predicted subs not yet tagged: watch the stretch they could have happened in, then draft, pin or ignore. */
function SubReview({ subs, home, away, roster, tagged, seek, formatTime, onDraft, onPin, onClose }: {
  subs: Predictions; home: TeamInfo; away: TeamInfo; roster: Props['roster']; tagged: Tagged[];
  seek: (t: number) => void; formatTime: (t: number) => string;
  onDraft: Props['onDraftSubs']; onPin: Props['onPin']; onClose: () => void;
}) {
  const [filler, setFiller] = useState(false);
  const [done, setDone] = useState<Set<PredictedSub>>(new Set());
  const team = (e: PredictedSub) => (e.team === 'home' ? home : away);
  const player = (e: PredictedSub) => playerFor(e.number, roster[e.team]);
  // Match over every prediction, handled ones too, so a draft made from one prediction is used up by it.
  const covered = useMemo(() => coveredBy(subs.subs, tagged, e => team(e).id, player), [subs, tagged, roster]);   // eslint-disable-line react-hooks/exhaustive-deps
  const open = subs.subs.filter(e => !done.has(e) && !covered.has(e));
  const shown = open.filter(e => filler || (e.confidence ?? 1) >= IDENTIFIED);
  const hidden = open.length - shown.length;
  const finish = (list: PredictedSub[]) => setDone(prev => new Set([...prev, ...list]));
  const draft = (list: PredictedSub[]) => {
    onDraft(list.map(e => ({ type: e.type, t: e.t, teamId: team(e).id, playerId: player(e) })));
    finish(list);
  };
  const pin = (list: PredictedSub[]) => { onPin([...new Set(list.map(e => Math.round(e.t * 10) / 10))]); finish(list); };
  const named = shown.filter(e => e.number), unnamed = shown.filter(e => !e.number);
  const who = (e: PredictedSub) => {
    if (!e.number) return 'someone';
    return player(e) ? `#${e.number}` : `#${e.number} (not on the roster)`;
  };
  return (
    <div className="flex flex-col gap-2 border-t border-gray-200 pt-3">
      <div className="flex items-center gap-2">
        <h5 className="font-bold text-gray-900">Substitutions</h5>
        <span>{subs.subs.length - open.length} of {subs.subs.length} handled</span>
        <button onClick={onClose} aria-label="Close substitutions" className="ml-auto p-1"><X className="w-3 h-3" /></button>
      </div>
      <p>Each one happened somewhere in its window. The time is the tracker's best guess; click it to watch from the start of the window.</p>
      <label className="inline-flex items-center gap-2"><input type="checkbox" checked={filler} onChange={e => setFiller(e.target.checked)} />
        Also show filler: subs involving nobody the tracker could identify{!filler && hidden > 0 && ` (${hidden} hidden)`}</label>
      {shown.length > 0 ? (
        <>
          <ul className="flex flex-col max-h-72 overflow-y-auto rounded border border-gray-200 bg-white divide-y divide-gray-100">
            {shown.map((e, i) => {
              const wide = e.window && e.window[1] - e.window[0] > 2.5;
              return (
                <li key={i} className="flex items-center gap-2 px-2 py-1">
                  <button onClick={() => seek(watchFrom(e))} title="Watch from the start of the window" className="font-mono underline min-h-7 shrink-0">{formatTime(e.t)}</button>
                  <div className="min-w-0 flex-1">
                    <div className="truncate"><b>{e.type === 'sub_out' ? 'Off' : 'On'}</b> {who(e)} <span className="text-gray-500">{team(e).name}</span></div>
                    <div className="text-[11px] text-gray-500">
                      {wide && <span title="It happened somewhere in here">{formatTime(e.window![0])}–{formatTime(e.window![1])}</span>}
                      {wide && e.confidence !== undefined && ' · '}
                      {e.confidence !== undefined && <span title="Tracker's confidence">{Math.round(e.confidence * 100)}% sure</span>}
                    </div>
                  </div>
                  <button onClick={() => draft([e])} aria-label="Add as a draft" title="Add as a draft" className="p-1.5"><Check className="w-3.5 h-3.5" /></button>
                  <button onClick={() => pin([e])} aria-label="Add a sub pin" title="Add a sub pin (a marker to come back to)" className="p-1.5"><MapPin className="w-3.5 h-3.5" /></button>
                  <button onClick={() => finish([e])} aria-label="Ignore" title="Ignore" className="p-1.5"><X className="w-3.5 h-3.5" /></button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            {named.length > 0 && <button onClick={() => draft(named)} className={primary}>Add {named.length} with a number as drafts</button>}
            {unnamed.length > 0 && <button onClick={() => pin(unnamed)} className={quiet}><MapPin className="w-3.5 h-3.5" /> Pin {unnamed.length} without a number</button>}
          </div>
        </>
      ) : <p>{open.length ? 'Only filler is left. Tick the box above to see it.' : 'Nothing left to review.'}</p>}
    </div>
  );
}

function GamePicker({ games, players, onStart, onClose }: { games: QueueableGame[]; players: boolean; onStart: (r: HelperRequest[]) => Promise<void>; onClose: () => void }) {
  const [untagged, setUntagged] = useState(true), [search, setSearch] = useState(''), [chosen, setChosen] = useState<Set<string>>(new Set());
  const shown = games.filter(g => (!untagged || !g.tagged) && g.request.title.toLowerCase().includes(search.toLowerCase()));
  const toggle = (id: string) => setChosen(prev => { const next = new Set(prev); if (!next.delete(id)) next.add(id); return next; });
  return (
    <div className="flex flex-col gap-2 rounded border border-gray-200 bg-white p-2">
      <div className="flex items-center gap-2">
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a game" className="flex-1 min-w-0 rounded border border-gray-300 px-2 min-h-8" />
        <button onClick={onClose} aria-label="Close" className="p-1.5"><X className="w-3.5 h-3.5" /></button>
      </div>
      <label className="inline-flex items-center gap-2"><input type="checkbox" checked={untagged} onChange={e => setUntagged(e.target.checked)} /> Only games with no goals tagged</label>
      <ul className="max-h-56 overflow-y-auto">
        {shown.map(({ request }) => (
          <li key={request.videoId}><label className="flex items-center gap-2 py-1"><input type="checkbox" checked={chosen.has(request.videoId)} onChange={() => toggle(request.videoId)} /><span className="truncate">{request.title}</span></label></li>
        ))}
        {!shown.length && <li className="py-2">No games match.</li>}
      </ul>
      <button disabled={!chosen.size} onClick={() => void onStart(games.filter(g => chosen.has(g.request.videoId)).map(g => ({ ...g.request, players })))} className={`${primary} self-start`}>Queue {chosen.size || ''} game{chosen.size === 1 ? '' : 's'}</button>
    </div>
  );
}
