import { useMemo, useRef, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { parsePredictions, type Predictions } from '../lib/subPredictions';
import { buildImport, type DraftImport, type GameEventsDoc, type ImportSide } from '../lib/draftImport';
import { ImportPreview } from './ImportPreview';

interface Props {
  video: { id: string; gameId: string };
  userId: string;
  home: ImportSide; away: ImportSide;
  now: GameEventsDoc;
  formatTime: (t: number) => string;
  onImport: (plan: (now: GameEventsDoc) => DraftImport) => Promise<void>;
}

/**
 * Admin only. Loads a tracker's results from a file (onfield's "Save as a file", or sports-cv's
 * site_drafts.json / predictions.json) and writes them into this game as drafts. The onfield page
 * does the same without the file.
 */
export default function DraftImportPanel({ video, userId, home, away, now, formatTime, onImport }: Props) {
  const [file, setFile] = useState<{ name: string; p: Predictions } | null>(null);
  const [skipComplete, setSkipComplete] = useState(true);
  const [includeUnnamed, setIncludeUnnamed] = useState(true);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = async (f: File | undefined) => {
    if (!f) return;
    try {
      const p = parsePredictions(await f.text());
      if (!p) { toast.error("That isn't a tracker results file."); return; }
      if (p.videoId !== video.id) { toast.error(`Those results are for video ${p.videoId}. Open that game and import them there.`); return; }
      setFile({ name: f.name, p });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't read that file.");
    }
  };

  const sides = { home, away };
  const build = (doc: GameEventsDoc) => buildImport(file!.p, { now: doc, video, userId, sides, skipComplete, includeUnnamed });
  const preview = useMemo(() => file && build(now), [file, skipComplete, includeUnnamed, now.events, now.temps, home, away]);   // eslint-disable-line react-hooks/exhaustive-deps

  const write = async () => {
    setBusy(true);
    try { await onImport(build); setFile(null); } finally { setBusy(false); }
  };

  return (
    <section className="mb-3 rounded-lg border border-dashed border-amber-400 bg-amber-50/50 p-3 flex flex-col gap-2 text-xs text-gray-700">
      <div className="flex items-center gap-2">
        <FileUp className="w-4 h-4 text-amber-600 shrink-0" />
        <h4 className="font-bold text-sm text-gray-900">Import auto-tracked subs as drafts</h4>
        {!file && <button onClick={() => input.current?.click()} className="ml-auto rounded-lg px-3 min-h-8 font-bold bg-gray-900 text-white hover:bg-gray-700">Choose file</button>}
        {file && <button onClick={() => setFile(null)} aria-label="Close" className="ml-auto p-1"><X className="w-3.5 h-3.5" /></button>}
      </div>
      <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={e => { void load(e.target.files?.[0]); e.target.value = ''; }} />
      {!file && <p>Drafts show in the feed with a dashed outline and under Needs Updates. They count in no stats until you confirm them.</p>}
      {file && preview && (
        <>
          <p><b>{file.name}</b></p>
          <ImportPreview preview={preview} sides={sides} formatTime={formatTime}
            skipComplete={skipComplete} onSkipComplete={setSkipComplete} includeUnnamed={includeUnnamed} onIncludeUnnamed={setIncludeUnnamed}
            busy={busy} onWrite={() => void write()} />
        </>
      )}
    </section>
  );
}
