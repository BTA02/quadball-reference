import React from 'react';
import { cn } from '../../lib/utils';

/**
 * A player's scoring profile: every chance they finished, one block each, in a lane per way
 * of scoring. Filled = goal, outlined = miss, outlined with a slash = knocked out on the drive.
 * Each lane ends with its scoring % on a 0-100 track, next to the average of everyone in the
 * same games, so "is 4/7 good?" answers itself.
 *
 * Lanes follow lib/eventTags.ts and the Box Score:
 *   Shot  = goals tagged Shot vs misses tagged Shot                          (Ss%)
 *   Drive = goals tagged Dunk vs misses tagged Drive or KO                    (Sd%)
 *   ?     = untagged goals vs untagged misses, shown only when there are any (S?%)
 */

export interface ScoringCounts {
  shotGoals: number;
  shotMisses: number;
  dunkGoals: number;
  driveMisses: number;
  koMisses: number;
  untaggedGoals: number;
  untaggedMisses: number;
}

/** Pulls the counts out of an AdvancedPlayerStats row (or a sum of them). */
export function scoringCounts(s: {
  shotGoals: number; shotMisses: number; dunkGoals: number; attempts: number; missKo: number;
  untaggedGoals: number; untaggedMisses: number;
}): ScoringCounts {
  return {
    shotGoals: s.shotGoals || 0,
    shotMisses: s.shotMisses || 0,
    dunkGoals: s.dunkGoals || 0,
    driveMisses: s.attempts || 0,
    koMisses: s.missKo || 0,
    untaggedGoals: s.untaggedGoals || 0,
    untaggedMisses: s.untaggedMisses || 0,
  };
}

export function sumCounts(rows: ScoringCounts[]): ScoringCounts {
  const out: ScoringCounts = { shotGoals: 0, shotMisses: 0, dunkGoals: 0, driveMisses: 0, koMisses: 0, untaggedGoals: 0, untaggedMisses: 0 };
  for (const r of rows) for (const k of Object.keys(out) as (keyof ScoringCounts)[]) out[k] += r[k];
  return out;
}

// Lane colours are the tag pill colours (TAG_COLORS): Shot orange-500, Dunk sky-600.
const COLORS = { shot: '#f97316', drive: '#0284c7', untagged: '#9ca3af' };
type Kind = 'goal' | 'miss' | 'ko';

/** Above this many chances in the busiest lane, every lane becomes one bar scaled to it. */
const MAX_BLOCKS = 40;

interface Lane {
  key: 'shot' | 'drive' | 'untagged';
  label: string;
  hint: string;
  goals: number;
  misses: number;
  kos: number;
  avg: number | null;
}

function pct(made: number, taken: number): number | null {
  return taken > 0 ? (made / taken) * 100 : null;
}

function fmtPct(v: number | null): string {
  return v === null ? '–' : `${Math.round(v)}%`;
}

function Block({ kind, color, title }: { kind: Kind; color: string; title: string }) {
  return (
    <span
      title={title}
      className="relative inline-block w-4 h-4 rounded-[3px] shrink-0"
      style={kind === 'goal' ? { backgroundColor: color } : { boxShadow: `inset 0 0 0 1.5px ${color}` }}
    >
      {kind === 'ko' && (
        <svg viewBox="0 0 16 16" className="absolute inset-0 w-full h-full" aria-hidden>
          <line x1="3.5" y1="12.5" x2="12.5" y2="3.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}

/** `maxTaken`: the busiest lane's chance count. Bars are scaled to it, so lanes compare by volume. */
function LaneMarks({ lane, color, maxTaken }: { lane: Lane; color: string; maxTaken: number }) {
  const taken = lane.goals + lane.misses + lane.kos;
  if (taken === 0) return <span className="text-xs text-gray-300">No chances</span>;
  const missLabel = lane.key === 'drive' ? 'Missed drive' : lane.key === 'shot' ? 'Missed shot' : 'Untagged miss';
  const goalLabel = lane.key === 'drive' ? 'Dunk (goal)' : lane.key === 'shot' ? 'Shot (goal)' : 'Untagged goal';
  if (maxTaken > MAX_BLOCKS) {
    const parts: [Kind, number, string][] = [['goal', lane.goals, goalLabel], ['miss', lane.misses, missLabel], ['ko', lane.kos, 'KO on a drive']];
    return (
      <div className="flex gap-0.5 h-4" style={{ width: `${(taken / maxTaken) * 100}%` }}>
        {parts.filter(([, n]) => n > 0).map(([kind, n, label]) => (
          <span
            key={kind}
            title={`${label}: ${n}`}
            className="rounded-[3px] min-w-[6px]"
            style={{
              flexGrow: n,
              ...(kind === 'goal' ? { backgroundColor: color } : { boxShadow: `inset 0 0 0 1.5px ${color}` }),
              ...(kind === 'ko' ? { backgroundImage: `repeating-linear-gradient(135deg, transparent 0 4px, ${color} 4px 5.5px)` } : {}),
            }}
          />
        ))}
      </div>
    );
  }
  const blocks: [Kind, string][] = [
    ...Array.from({ length: lane.goals }, () => ['goal', goalLabel] as [Kind, string]),
    ...Array.from({ length: lane.misses }, () => ['miss', missLabel] as [Kind, string]),
    ...Array.from({ length: lane.kos }, () => ['ko', 'KO on a drive (counts as a missed drive)'] as [Kind, string]),
  ];
  return (
    <div className="flex flex-wrap gap-0.5">
      {blocks.map(([kind, title], i) => <Block key={i} kind={kind} color={color} title={title} />)}
    </div>
  );
}

function PctTrack({ value, avg, color, label }: { value: number | null; avg: number | null; color: string; label: string }) {
  return (
    <div
      className="relative h-3.5 w-full"
      title={`${label}: ${fmtPct(value)}${avg !== null ? ` · average in these games ${fmtPct(avg)}` : ''}`}
    >
      <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-gray-100" />
      {value !== null && (
        <div className="absolute top-1/2 -translate-y-1/2 h-[3px] rounded-full left-0" style={{ width: `${value}%`, backgroundColor: color, opacity: 0.35 }} />
      )}
      {avg !== null && (
        <div className="absolute top-0 bottom-0 w-0.5 -ml-px rounded-full bg-gray-500" style={{ left: `${avg}%` }} />
      )}
      {value !== null && (
        <div className="absolute top-1/2 -translate-y-1/2 -ml-[5px] w-2.5 h-2.5 rounded-full ring-2 ring-white" style={{ left: `${value}%`, backgroundColor: color }} />
      )}
    </div>
  );
}

/** One-line observations, only where the sample can carry them. */
function insights(c: ScoringCounts, field: ScoringCounts): string[] {
  const out: string[] = [];
  const shotTaken = c.shotGoals + c.shotMisses;
  const driveTaken = c.dunkGoals + c.driveMisses + c.koMisses;
  const tagged = shotTaken + driveTaken;
  if (tagged >= 4) {
    const drivePct = Math.round((driveTaken / tagged) * 100);
    const fieldTagged = field.shotGoals + field.shotMisses + field.dunkGoals + field.driveMisses + field.koMisses;
    const fieldDrive = fieldTagged > 0 ? Math.round(((field.dunkGoals + field.driveMisses + field.koMisses) / fieldTagged) * 100) : null;
    const style = drivePct >= 65 ? 'Finishes at the hoop' : drivePct <= 35 ? 'A shooter' : 'Balanced';
    out.push(`${style}: ${drivePct}% of tagged chances are drives${fieldDrive !== null ? ` (${fieldDrive}% for everyone in these games)` : ''}.`);
  }
  const goals = c.shotGoals + c.dunkGoals;
  if (goals >= 3 && c.dunkGoals > 0 && c.shotGoals > 0) {
    out.push(`${Math.round((c.dunkGoals / goals) * 100)}% of tagged goals are dunks.`);
  }
  if (driveTaken >= 3 && c.koMisses > 0) {
    out.push(`Knocked out on ${c.koMisses} of ${driveTaken} drives.`);
  }
  if (tagged > 0 && tagged < 4) out.push('Small sample: only a few tagged chances so far.');
  return out;
}

export function ScoringProfile({ counts: realCounts, field: realField, className }: {
  counts: ScoringCounts;
  /** Everyone in the same games (this player included), for the average ticks. */
  field: ScoringCounts;
  className?: string;
}) {
  // The landing page's Player pages preview shows a made-up player (scripts/capture_landing.mjs),
  // so its counts are swapped in before the page loads. Dev server only; never in a build.
  const staged = import.meta.env.DEV
    ? (window as unknown as { __stagedScoring?: { counts: ScoringCounts; field: ScoringCounts } }).__stagedScoring
    : undefined;
  const counts = staged?.counts ?? realCounts;
  const field = staged?.field ?? realField;
  const lanes: Lane[] = [
    {
      key: 'shot', label: 'Shot', hint: 'Goals and misses tagged Shot (Ss%)',
      goals: counts.shotGoals, misses: counts.shotMisses, kos: 0,
      avg: pct(field.shotGoals, field.shotGoals + field.shotMisses),
    },
    {
      key: 'drive', label: 'Drive', hint: 'Dunks vs misses tagged Drive or KO (Sd%)',
      goals: counts.dunkGoals, misses: counts.driveMisses, kos: counts.koMisses,
      avg: pct(field.dunkGoals, field.dunkGoals + field.driveMisses + field.koMisses),
    },
  ];
  if (counts.untaggedGoals + counts.untaggedMisses > 0) {
    lanes.push({
      key: 'untagged', label: 'Untagged', hint: 'Goals and misses with no tag yet (S?%)',
      goals: counts.untaggedGoals, misses: counts.untaggedMisses, kos: 0, avg: null,
    });
  }
  const total = lanes.reduce((n, l) => n + l.goals + l.misses + l.kos, 0);
  const maxTaken = Math.max(...lanes.map(l => l.goals + l.misses + l.kos));
  const notes = insights(counts, field);

  return (
    <div className={cn('bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden', className)} data-scoring-profile>
      <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold text-gray-800">Scoring Profile</h3>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500 whitespace-nowrap">
          <span className="inline-flex items-center gap-1.5"><Block kind="goal" color="#6b7280" title="Goal" />Goal</span>
          <span className="inline-flex items-center gap-1.5"><Block kind="miss" color="#6b7280" title="Miss" />Miss</span>
          <span className="inline-flex items-center gap-1.5"><Block kind="ko" color="#6b7280" title="Knocked out on a drive (counts as a missed drive)" />KO'd</span>
          <span className="inline-flex items-center gap-1.5" title="Average of everyone in the same games"><span className="inline-block w-0.5 h-3.5 rounded-full bg-gray-500" />Avg in these games</span>
        </div>
      </div>
      {total === 0 ? (
        <div className="p-8 text-center text-gray-400 text-sm">No goals or misses for this selection.</div>
      ) : (
        <div className="p-4 flex flex-col gap-3">
          {/* Label, made/taken and %, the % track, then one block per chance (wraps on phones). */}
          <div className="grid grid-cols-[4.5rem_4.5rem_minmax(0,1fr)] sm:grid-cols-[5.5rem_4.5rem_11rem_minmax(0,1fr)] gap-x-4 gap-y-3 items-center">
            {lanes.map(lane => {
              const color = COLORS[lane.key];
              const taken = lane.goals + lane.misses + lane.kos;
              const value = pct(lane.goals, taken);
              return (
                <React.Fragment key={lane.key}>
                  <div className="text-xs font-semibold text-gray-700 flex items-center gap-1.5" title={lane.hint}>
                    <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                    {lane.label}
                  </div>
                  <div className="text-xs tabular-nums text-gray-500 whitespace-nowrap">
                    <span className="font-semibold text-gray-900">{lane.goals}</span>/{taken}
                    <span className="ml-1.5 font-semibold text-gray-900">{fmtPct(value)}</span>
                  </div>
                  <div>
                    {lane.key === 'untagged'
                      ? <span className="text-[11px] text-gray-400">Tag these to compare</span>
                      : <PctTrack value={value} avg={lane.avg} color={color} label={`${lane.label} scoring %`} />}
                  </div>
                  <div className="col-span-3 sm:col-span-1 mb-1 sm:mb-0">
                    <LaneMarks lane={lane} color={color} maxTaken={maxTaken} />
                  </div>
                </React.Fragment>
              );
            })}
          </div>
          {notes.length > 0 && (
            <ul className="flex flex-wrap gap-x-5 gap-y-1 pt-3 border-t border-gray-100 text-xs text-gray-600">
              {notes.map(n => <li key={n}>{n}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
