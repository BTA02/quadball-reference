// The quadball Box Score, defined once.
//
// Every page that shows a player's (or team's) Box Score reads its columns from here, so a new
// stat added to BOX_SCORE_COLUMNS shows up on the Stats page and the player profile at once, with the same label, tooltip and help text.
//
// The + past the table's corner ("more") shows the extra columns: tag breakdowns (Gs, Gd, Ms,
// ...) next to their total, and extras like TOV. They are ordinary columns, with no group header.
//
// A page that can't fill a column passes its key in `unavailable`: the column stays where it is,
// grayed out, instead of disappearing, so the table looks the same everywhere.

import React from 'react';
import { Plus, Minus } from 'lucide-react';
import { cn, SortDir, SortHeader, SplitHeader } from './StatsTable';

export interface BoxScoreColumn {
  key: string;
  label: string;
  /** Short header tooltip. */
  tooltip: string;
  /** One-line definition for help panels and the glossary. */
  help: string;
  fmt?: (v: any) => string | number;
  bold?: boolean;
  /** Only shown while the Box Score is expanded ("more"). */
  detail?: boolean;
  /** For a detail column: the always-shown column to sort on once it's hidden (Gs -> G). */
  parent?: string;
}

const pct = (v: any) => (typeof v === 'number' && isFinite(v) ? `${v}%` : '–');

export const BOX_SCORE_COLUMNS: BoxScoreColumn[] = [
  { key: 'gamesPlayed', label: 'GP', tooltip: 'Games Played', help: 'Games Played. Number of games with recorded minutes.' },
  { key: 'minutesPlayed', label: 'MIN', tooltip: 'Minutes Played', help: 'Minutes Played. Total on-field time across all games.' },
  { key: 'goals', label: 'G', bold: true, tooltip: 'Goals', help: 'Goals. Total goals scored (10 points each), tagged or not.' },
  { key: 'shotGoals', label: 'Gs', detail: true, parent: 'goals', tooltip: 'Goals tagged Shot', help: 'Goals, Shot. Goals scored with a thrown shot.' },
  { key: 'dunkGoals', label: 'Gd', detail: true, parent: 'goals', tooltip: 'Goals tagged Dunk', help: 'Goals, Dunk. Goals put through the hoop without letting go of the quadball.' },
  { key: 'assists', label: 'A', bold: true, tooltip: 'Assists', help: 'Assists. Passes leading directly to a scored goal.' },
  { key: 'points', label: 'PTS', bold: true, tooltip: 'Points (Goals + Assists)', help: 'Points. Goals + Assists.' },
  { key: 'missTotal', label: 'M', tooltip: 'Misses', help: 'Misses. Every missed chance, tagged or not.' },
  { key: 'shotMisses', label: 'Ms', detail: true, parent: 'missTotal', tooltip: 'Misses tagged Shot (missed throws)', help: 'Misses, Shot. Thrown shots that did not score.' },
  { key: 'attempts', label: 'Md', detail: true, parent: 'missTotal', tooltip: 'Misses tagged Drive (incl. older Attempt events)', help: 'Misses, Drive. Drives or physical attacks on the hoops that did not score.' },
  { key: 'missKo', label: 'Mko', detail: true, parent: 'missTotal', tooltip: 'Misses tagged KO', help: 'Misses, KO. The player was knocked out before releasing the quadball on a shot or drive.' },
  { key: 'shotPct', label: 'S%', fmt: pct, tooltip: 'Scoring % (G / (G + M))', help: 'Scoring Percentage. Goals ÷ (Goals + Misses).' },
  { key: 'shotPctShot', label: 'Ss%', detail: true, parent: 'shotPct', fmt: pct, tooltip: 'Shot scoring % (Gs / (Gs + Ms))', help: 'Shot Scoring Percentage. Goals tagged Shot ÷ (those + misses tagged Shot).' },
  { key: 'shotPctDunk', label: 'Sd%', detail: true, parent: 'shotPct', fmt: pct, tooltip: 'Dunk / drive scoring % (Gd / (Gd + Md + Mko)). Includes misses by KO.', help: 'Dunk Scoring Percentage. Goals tagged Dunk ÷ (those + misses tagged Drive or KO). Includes misses by KO: a player knocked out on the way in counts as a missed drive, as does a stuffed dunk.' },
  { key: 'turnovers', label: 'TO', tooltip: 'Turnovers', help: 'Turnovers. Loss of offensive possession without a shot attempt.' },
  { key: 'turnoverValue', label: 'TOV', fmt: (v: any) => (typeof v === 'number' ? v.toFixed(1) : '–'), detail: true, parent: 'turnovers', tooltip: 'Turnover Value: TO + team TOs on field ÷ 6 + misses × league turnover rate', help: "Turnover Value. Turnovers (1 each) + team turnovers with no player while on the field (1/6 each) + misses weighted by how often that kind of miss loses the ball, league-wide (Shot ~73%, Drive ~63%, KO ~67%, untagged ~71%)." },
  { key: 'controlPctOnField', label: 'CTRL%', fmt: pct, tooltip: 'Team Bludger Control % While On Field', help: "Bludger Control %. Percentage of game time the player's team held dodgeball control while the player was on the field." },
];

/** Expanded ("more"): every detail column shows. One toggle for the whole table. */
export function visibleBoxScoreColumns(expanded: boolean): BoxScoreColumn[] {
  return BOX_SCORE_COLUMNS.filter(c => !c.detail || expanded);
}

/** The column to sort on once `key` is hidden by collapsing: its parent (Gs -> G, TOV -> TO). */
export function collapsedSortKey(key: string): string {
  const col = BOX_SCORE_COLUMNS.find(c => c.key === key);
  return col?.detail && col.parent ? col.parent : key;
}

/** Kept for callers; columns are no longer grouped, so there is no extra border/padding. */
export function groupClass(_cols: BoxScoreColumn[], _i: number, _expanded: boolean): string | undefined {
  return undefined;
}

/** A column's value for a row, formatted; '—' when missing or unavailable. */
export function boxScoreValue(col: BoxScoreColumn, row: any, unavailable?: Set<string>): string | number {
  if (!row || unavailable?.has(col.key)) return '—';
  const v = row[col.key];
  if (v === undefined || v === null) return '—';
  return col.fmt ? col.fmt(v) : v;
}

export const UNAVAILABLE_NOTE = 'Not available on this page';

/**
 * The header of a Box Score: one row of column labels, expanded or not.
 * The +/− that shows the extra columns is <BoxScoreExpandButton />, outside the table.
 * `leading` renders the left-hand cells (Player / Team / Event) with the rowSpan given.
 */
export function BoxScoreHeader({
  leading, columns, expanded, sortKey = '', sortDir = 'desc', onSort, split = false, unavailable,
}: {
  leading: (rowSpan: number) => React.ReactNode;
  columns: BoxScoreColumn[];
  expanded: boolean;
  sortKey?: string;
  sortDir?: SortDir;
  onSort?: (k: string) => void;
  split?: boolean;
  unavailable?: Set<string>;
}) {
  const Header = split ? SplitHeader : SortHeader;
  const header = (col: BoxScoreColumn, i: number, rowSpan?: number) => {
    const off = unavailable?.has(col.key);
    return (
      <Header
        key={col.key}
        label={col.label}
        sortKey={col.key}
        currentSort={off ? '' : sortKey}
        currentDir={sortDir}
        onSort={off || !onSort ? () => {} : onSort}
        tooltip={off ? `${col.tooltip} (${UNAVAILABLE_NOTE.toLowerCase()})` : col.tooltip}
        className={cn(groupClass(columns, i, expanded), off && 'text-slate-300 hover:text-slate-300 cursor-default')}
        rowSpan={rowSpan}
        keepCase={col.detail}
      />
    );
  };


  return (
    <tr className="border-b border-gray-100 bg-gray-50/80">
      {leading(1)}
      {columns.map((col, i) => header(col, i))}
    </tr>
  );
}

/**
 * The +/− that opens or closes every Box Score breakdown at once. It sits outside the table,
 * just past its top-right corner: put it in a `relative` wrapper around the table's box.
 */
export function BoxScoreExpandButton({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle}
      className="absolute -right-3.5 sm:-right-6 top-1.5 z-20 inline-flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 rounded border border-gray-300 bg-white text-slate-500 shadow-sm hover:text-red-600 hover:border-red-300"
      title={expanded ? 'Show fewer columns' : 'More columns (tag breakdowns, TOV)'}
      aria-expanded={expanded}>
      {expanded ? <Minus className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
    </button>
  );
}

/** Help-panel / glossary list for the Box Score, from the column definitions. */
export function BoxScoreHelpList({ className, itemClassName, labelClassName, sep = ' — ' }: { className?: string; itemClassName?: string; labelClassName?: string; sep?: string }) {
  return (
    <ul className={className}>
      {BOX_SCORE_COLUMNS.map(c => (
        <li key={c.key} className={itemClassName}>
          <strong className={labelClassName}>{c.label}</strong>{sep}{c.help}
        </li>
      ))}
    </ul>
  );
}
