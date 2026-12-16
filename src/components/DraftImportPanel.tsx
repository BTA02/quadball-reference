import { useMemo, useRef, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { parsePredictions, type Predictions, type RosterEntry } from '../lib/subPredictions';
import { draftFields, planImport } from '../lib/draftEvents';
import type { GameEvent } from '../App';

interface Side { id: string; name: string; subsComplete: boolean; roster: RosterEntry[] }
interface Props {
  video: { id: string; gameId: string };
  userId: string;
  home: Side; away: Side;
  existing: GameEvent[];
  formatTime: (t: number) => string;
  onImport: (events: GameEvent[]) => Promise<void>;
}

const button = 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 min-h-8 text-xs font-bold transition-colors disabled:opacity-50';

/**
 * Admin only. Loads the sports-cv tracker's predictions (site_drafts.json / predictions.json, cv/FORMAT.md)
 * and writes them into this game as drafts: inline in the feed, under Needs Updates, and in no stats
 * until confirmed.
 */
export default function DraftImportPanel({ video, userId, home, away, existing, formatTime, onImport }: Props) {
  const [file, setFile] = useState<{ name: string; p: Predictions } | null>(null);
  const [skipComplete, setSkipComplete] = useState(true);
  const [unnamed, setUnnamed] = useState(true);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = async (f: File | undefined) => {
    if (!f) return;
    try {
      const p = parsePredictions(await f.text());
      if (!p) { toast.error("That isn't a tracker predictions file (cv/FORMAT.md)."); return; }
      if (p.videoId !== video.id) { toast.error(`Those predictions are for video ${p.videoId}. Open that game and import them there.`); return; }
      setFile({ name: f.name, p });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't read that file.");
    }
  };

  const sides = { home, away };
  const plan = useMemo(() => file && planImport(file.p, {
    teamId: { home: home.id, away: away.id },
    roster: { home: home.roster, away: away.roster },
    existing: existing.filter(e => e.status !== 'rejected'),
    skipSides: skipComplete ? (['home', 'away'] as const).filter(s => sides[s].subsComplete) : [],
    includeUnnamed: unnamed,
    minConfidence: 0,
  }), [file, skipComplete, unnamed, existing, home, away]);   // eslint-disable-line react-hooks/exhaustive-deps

  const write = async () => {
    if (!plan) return;
    const now = new Date().toISOString();
    const base = (type: 'sub_in' | 'sub_out', t: number, teamId: string) => ({
      id: crypto.randomUUID(), videoId: video.id, gameId: video.gameId, userId, type, videoTime: t, gameTime: null,
      createdAt: now, votes: 0, upvotes: 0, downvotes: 0, upvoterIds: [], downvoterIds: [], status: 'unverified' as const,
      teamId, subPlayerId: null, relatedEventId: null, position: null, color: null,
    });
    const made: GameEvent[] = [];
    for (const s of plan.subs) {
      const side = sides[s.side];
      const out = s.out && { ...base('sub_out', s.out.t, side.id), ...draftFields(s.out, side.roster, 'auto-track', now) };
      const inn = s.in && { ...base('sub_in', s.in.t, side.id), ...draftFields(s.in, side.roster, 'auto-track', now), relatedEventId: out?.id ?? null };
      for (const e of [out, inn]) if (e) made.push(e as unknown as GameEvent);
    }
    setBusy(true);
    try { await onImport(made); setFile(null); } finally { setBusy(false); }
  };

  const events = plan ? plan.subs.reduce((n, s) => n + (s.out ? 1 : 0) + (s.in ? 1 : 0), 0) : 0;
  const named = plan ? plan.subs.flatMap(s => [s.out, s.in]).filter(e => e?.number).length : 0;
  const per = (side: 'home' | 'away') => plan?.subs.filter(s => s.side === side).length ?? 0;
  const span = file?.p.subs.length ? `${formatTime(file.p.subs[0].t)}–${formatTime(file.p.subs[file.p.subs.length - 1].t)}` : '';

  return (
    <section className="mb-3 rounded-lg border border-dashed border-amber-400 bg-amber-50/50 p-3 flex flex-col gap-2 text-xs text-gray-700">
      <div className="flex items-center gap-2">
        <FileUp className="w-4 h-4 text-amber-600 shrink-0" />
        <h4 className="font-bold text-sm text-gray-900">Import auto-tracked subs as drafts</h4>
        {!file && <button onClick={() => input.current?.click()} className={`${button} ml-auto bg-gray-900 text-white hover:bg-gray-700`}>Choose file</button>}
        {file && <button onClick={() => setFile(null)} aria-label="Close" className="ml-auto p-1"><X className="w-3.5 h-3.5" /></button>}
      </div>
      <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={e => { void load(e.target.files?.[0]); e.target.value = ''; }} />
      {!file && <p>Drafts show in the feed with a dashed outline and under Needs Updates. They count in no stats until you confirm them.</p>}
      {file && plan && (
        <>
          <p><b>{file.name}</b>: {file.p.subs.length} predicted events, {span}.</p>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={skipComplete} onChange={e => setSkipComplete(e.target.checked)} />
            Skip teams whose subs are already complete{(['home', 'away'] as const).filter(s => sides[s].subsComplete).map(s => ` (${sides[s].name})`).join('')}</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" checked={unnamed} onChange={e => setUnnamed(e.target.checked)} />
            Include subs where the tracker read no number (you pick the player)</label>
          <p>
            {plan.subs.length} subs → <b>{events} draft events</b> ({home.name} {per('home')}, {away.name} {per('away')}); {named} with a shirt number.
            {' '}Skipped: {plan.skipped.covered} already in the game, {plan.skipped.completeSide} on a complete team{!unnamed && `, ${plan.skipped.unnamed} with no number`}.
          </p>
          <button onClick={() => void write()} disabled={busy || !events} className={`${button} self-start bg-amber-600 text-white hover:bg-amber-700`}>
            Add {events} as drafts
          </button>
        </>
      )}
    </section>
  );
}
