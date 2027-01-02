import type { ReactNode } from 'react';
import { importSummary, type DraftImport, type ImportSide } from '../lib/draftImport';
import type { Side } from '../lib/subPredictions';

/** What a tracker import will add, its two options, and the button that does it. */
export function ImportPreview({ preview, sides, formatTime, skipComplete, onSkipComplete, includeUnnamed, onIncludeUnnamed, busy, onWrite }: {
  preview: DraftImport;
  sides: Record<Side, ImportSide>;
  formatTime: (t: number) => string;
  skipComplete: boolean; onSkipComplete: (v: boolean) => void;
  includeUnnamed: boolean; onIncludeUnnamed: (v: boolean) => void;
  busy: boolean;
  onWrite: () => void;
}) {
  const s = importSummary(preview, sides);
  const complete = (['home', 'away'] as const).filter(k => sides[k].subsComplete);
  const times = preview.added.map(e => e.videoTime);
  const row = (label: string, value: ReactNode) => <><dt className="text-gray-500">{label}</dt><dd className="font-semibold text-gray-900">{value}</dd></>;
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {row('Draft events', s.events ? `${s.events} (${sides.home.name} ${s.home}, ${sides.away.name} ${s.away})` : 'None')}
        {s.starters > 0 && row('Of those, starters', s.starters)}
        {row('With a real player', s.named)}
        {row('New temp players', s.temps)}
        {times.length > 0 && row('Between', `${formatTime(Math.min(...times))} and ${formatTime(Math.max(...times))}`)}
        {s.replaced > 0 && row('Replaces', `${s.replaced} unconfirmed drafts from last time`)}
        {s.skipped.covered > 0 && row('Left out', `${s.skipped.covered} already recorded in the game`)}
        {s.skipped.completeSide > 0 && row('Left out', `${s.skipped.completeSide} for a team marked complete`)}
        {s.skipped.unnamed > 0 && row('Left out', `${s.skipped.unnamed} with no name`)}
      </dl>
      {complete.length > 0 && (
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={skipComplete} onChange={e => onSkipComplete(e.target.checked)} />
          Skip teams already marked complete ({complete.map(k => sides[k].name).join(', ')})</label>
      )}
      <label className="inline-flex items-center gap-2"><input type="checkbox" checked={includeUnnamed} onChange={e => onIncludeUnnamed(e.target.checked)} />
        Include people without a name, as temp players</label>
      <button onClick={onWrite} disabled={busy || (!s.events && !s.replaced)} className="self-start rounded-lg px-3 min-h-9 font-bold bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50">
        {busy ? 'Adding…' : s.events || !s.replaced ? `Add ${s.events} draft events` : `Remove ${s.replaced} old drafts`}
      </button>
    </div>
  );
}
