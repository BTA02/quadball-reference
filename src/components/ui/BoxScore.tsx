// The quadball Box Score, defined once.
//
// Every page that shows a player's (or team's) Box Score reads its columns from here, so a new
// stat added to BOX_SCORE_COLUMNS shows up on the Stats page and the player profile at once, with the same label, tooltip and help text.
//
// Columns can belong to a group (Goals, Misses). A group shows its summary column (G, M) and,
// when expanded, its breakdown columns (Gs, Gd, ...), under a shared group header.
//
// A page that can't fill a column passes its key in `unavailable`: the column stays where it is,
// grayed out, instead of disappearing, so the table looks the same everywhere.

import React from 'react';
import { Plus, Minus } from 'lucide-react';
import { cn, SortDir, SortHeader, SplitHeader } from './StatsTable';

export type BoxScoreGroupId = 'goals' | 'misses' | 'scoring';

export interface BoxScoreColumn {
  key: string;
  label: string;
  /** Short header tooltip. */
  tooltip: string;
  /** One-line definition for help panels and the glossary. */
  help: string;
  fmt?: (v: any) => string | number;
  bold?: boolean;
  group?: BoxScoreGroupId;
  /** Breakdown column: only shown while its group is expanded. */
  detail?: boolean;
}

export const BOX_SCORE_GROUPS: Record<BoxScoreGroupId, { label: string; tooltip: string }> = {
  goals: { label: 'Goals', tooltip: 'Goals, broken down by how they were scored' },
  misses: { label: 'Misses', tooltip: 'Missed chances, broken down by how they ended' },
  scoring: { label: 'Scoring %', tooltip: 'Scoring percentage, overall and by type of chance' },
};

const pct = (v: any) => (typeof v === 'number' && isFinite(v) ? `${v}%` : '–');

export const BOX_SCORE_COLUMNS: BoxScoreColumn[] = [
  { key: 'gamesPlayed', label: 'GP', tooltip: 'Games Played', help: 'Games Played. Number of games with recorded minutes.' },
  { key: 'minutesPlayed', label: 'MIN', tooltip: 'Minutes Played', help: 'Minutes Played. Total on-field time across all games.' },
  { key: 'goals', label: 'G', group: 'goals', bold: true, tooltip: 'Goals', help: 'Goals. Total goals scored (10 points each).' },
  { key: 'shotGoals', label: 'Gs', group: 'goals', detail: true, tooltip: 'Goals tagged Shot', help: 'Goals, Shot. Goals scored with a thrown shot.' },
  { key: 'dunkGoals', label: 'Gd', group: 'goals', detail: true, tooltip: 'Goals tagged Dunk', help: 'Goals, Dunk. Goals put through the hoop without letting go of the quadball.' },
  { key: 'untaggedGoals', label: 'G?', group: 'goals', detail: true, tooltip: 'Goals with no Shot / Dunk tag (most older games)', help: 'Goals, untagged. Goals recorded without a Shot or Dunk tag, so Gs + Gd + G? = G.' },
  { key: 'assists', label: 'A', bold: true, tooltip: 'Assists', help: 'Assists. Passes leading directly to a scored goal.' },
  { key: 'points', label: 'PTS', bold: true, tooltip: 'Points (Goals + Assists)', help: 'Points. Goals + Assists.' },
  { key: 'missTotal', label: 'M', group: 'misses', tooltip: 'Misses (Ms + Md + Mko + M?)', help: 'Misses. Every missed chance: Ms + Md + Mko + M?.' },
  { key: 'shotMisses', label: 'Ms', group: 'misses', detail: true, tooltip: 'Misses tagged Shot (missed throws)', help: 'Misses, Shot. Thrown shots that did not score.' },
  { key: 'attempts', label: 'Md', group: 'misses', detail: true, tooltip: 'Misses tagged Drive (incl. older Attempt events)', help: 'Misses, Drive. Drives or physical attacks on the hoops that did not score.' },
  { key: 'missKo', label: 'Mko', group: 'misses', detail: true, tooltip: 'Misses tagged KO', help: 'Misses, KO. The player was knocked out before releasing the quadball on a shot or drive.' },
  { key: 'untaggedMisses', label: 'M?', group: 'misses', detail: true, tooltip: 'Misses with no tag (most older games)', help: 'Misses, untagged. Misses recorded without a tag, so Ms + Md + Mko + M? = M.' },
  { key: 'shotPct', label: 'S%', group: 'scoring', fmt: pct, tooltip: 'Scoring % (G / (G + M))', help: 'Scoring Percentage. Goals ÷ (Goals + Misses).' },
  { key: 'shotPctShot', label: 'Ss%', group: 'scoring', detail: true, fmt: pct, tooltip: 'Shot scoring % (Gs / (Gs + Ms))', help: 'Shot Scoring Percentage. Goals tagged Shot ÷ (those + misses tagged Shot).' },
  { key: 'shotPctDunk', label: 'Sd%', group: 'scoring', detail: true, fmt: pct, tooltip: 'Dunk / drive scoring % (Gd / (Gd + Md + Mko)). Includes misses by KO.', help: 'Dunk Scoring Percentage. Goals tagged Dunk ÷ (those + misses tagged Drive or KO). Includes misses by KO: a player knocked out on the way in counts as a missed drive, as does a stuffed dunk.' },
  { key: 'shotPctUntagged', label: 'S?%', group: 'scoring', detail: true, fmt: pct, tooltip: 'Untagged scoring % (G? / (G? + M?))', help: 'Untagged Scoring Percentage. Untagged goals ÷ (untagged goals + untagged misses).' },
  { key: 'turnovers', label: 'TO', tooltip: 'Turnovers', help: 'Turnovers. Loss of offensive possession without a shot attempt.' },
  { key: 'controlPctOnField', label: 'CTRL%', fmt: pct, tooltip: 'Team Bludger Control % While On Field', help: "Bludger Control %. Percentage of game time the player's team held dodgeball control while the player was on the field." },
];

/** Expanded: every group shows its breakdown columns. One toggle for the whole table. */
export function visibleBoxScoreColumns(expanded: boolean): BoxScoreColumn[] {
  return BOX_SCORE_COLUMNS.filter(c => !c.detail || expanded);
}

/** The column to sort on once `key` is hidden by collapsing: its group's total (G, M, S%). */
export function collapsedSortKey(key: string): string {
  const col = BOX_SCORE_COLUMNS.find(c => c.key === key);
  if (!col?.detail || !col.group) return key;
  return BOX_SCORE_COLUMNS.find(c => c.group === col.group && !c.detail)!.key;
}

// Grouped columns sit tighter and get a rule either side, so a group reads as one wide column.
const GROUP_START = 'pl-2 pr-1 border-l border-gray-200';
const GROUP_MID = 'px-1';
const GROUP_END = 'pr-2 pl-1 border-r border-gray-200';
const GROUP_ONLY = 'px-2 border-x border-gray-200';

/** Border/padding class for column i of `cols`, from its place in its group. Groups are only
 *  drawn while expanded; collapsed, the table shows no sign of what will open. */
export function groupClass(cols: BoxScoreColumn[], i: number, expanded: boolean): string | undefined {
  const g = cols[i].group;
  if (!g || !expanded) return undefined;
  const first = cols[i - 1]?.group !== g;
  const last = cols[i + 1]?.group !== g;
  return first && last ? GROUP_ONLY : first ? GROUP_START : last ? GROUP_END : GROUP_MID;
}

/** A column's value for a row, formatted; '—' when missing or unavailable. */
export function boxScoreValue(col: BoxScoreColumn, row: any, unavailable?: Set<string>): string | number {
  if (!row || unavailable?.has(col.key)) return '—';
  const v = row[col.key];
  if (v === undefined || v === null) return '—';
  return col.fmt ? col.fmt(v) : v;
}

export const UNAVAILABLE_NOTE = 'Not available on this page';

const TOGGLE_CELL = 'w-8 px-1 text-center border-l border-gray-100';

/**
 * The header of a Box Score. Collapsed: one row of column labels. Expanded: group headers
 * (Goals, Misses, Scoring %) on top, column labels under them; ungrouped columns span both rows.
 * A single +/− at the right end opens or closes every breakdown at once; rows end in
 * <BoxScoreRowEnd /> to line up with it. Leave `onToggle` out for a table that can't expand.
 * `leading` renders the left-hand cells (Player / Team / Event) with the rowSpan given.
 */
export function BoxScoreHeader({
  leading, columns, expanded, onToggle, sortKey = '', sortDir = 'desc', onSort, split = false, unavailable,
}: {
  leading: (rowSpan: number) => React.ReactNode;
  columns: BoxScoreColumn[];
  expanded: boolean;
  onToggle?: () => void;
  sortKey?: string;
  sortDir?: SortDir;
  onSort?: (k: string) => void;
  split?: boolean;
  unavailable?: Set<string>;
}) {
  const Header = split ? SplitHeader : SortHeader;
  const rows = expanded ? 2 : 1;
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

  const toggle = onToggle ? (
    <th key="toggle" rowSpan={rows} className={TOGGLE_CELL}>
      <button type="button" onClick={onToggle}
        className="inline-flex items-center justify-center w-4 h-4 rounded border border-gray-300 bg-white text-slate-500 hover:text-red-600 hover:border-red-300"
        title={expanded ? 'Hide the breakdown columns' : 'Show the breakdown columns (by tag)'}
        aria-expanded={expanded}>
        {expanded ? <Minus className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
      </button>
    </th>
  ) : null;

  if (!expanded) {
    return (
      <tr className="border-b border-gray-100 bg-gray-50/80">
        {leading(1)}
        {columns.map((col, i) => header(col, i))}
        {toggle}
      </tr>
    );
  }

  const top: React.ReactNode[] = [];
  const bottom: React.ReactNode[] = [];
  columns.forEach((col, i) => {
    if (!col.group) { top.push(header(col, i, 2)); return; }
    if (columns[i - 1]?.group !== col.group) {
      const g = col.group;
      const span = columns.filter(c => c.group === g).length;
      top.push(
        <th key={`group-${g}`} colSpan={span} title={BOX_SCORE_GROUPS[g].tooltip}
          className="px-1 pt-1 pb-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-500 text-center whitespace-nowrap border-x border-b border-gray-200 bg-gray-100/60">
          {BOX_SCORE_GROUPS[g].label}
        </th>
      );
    }
    bottom.push(header(col, i));
  });

  return (
    <>
      <tr className="bg-gray-50/80">
        {leading(2)}
        {top}
        {toggle}
      </tr>
      <tr className="border-b border-gray-100 bg-gray-50/80">{bottom}</tr>
    </>
  );
}

/** The empty last cell of a Box Score row, under the header's +/−. */
export function BoxScoreRowEnd() {
  return <td className={TOGGLE_CELL} />;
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
