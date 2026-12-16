import React from 'react';
import {
  ArrowRightLeft, ArrowUpRight, CircleDot, Flag, LogIn, LogOut, Pause, Play, RectangleVertical,
  Shield, Square, TriangleAlert, X, type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Event icons for the Watch page's Events stream (and anywhere else an event type needs a glyph).
 *
 * Icons are weighted by how much the event matters, so the stream reads at a glance:
 *   major    – changes the score or the game (goal, flag catch, card): a filled coloured disc
 *              (a card is drawn as the card, in its colour).
 *   standard – part of play (miss, turnover, assist, foul, control): a quiet outlined disc.
 *   minor    – bookkeeping (subs, clock, releases): a bare grey glyph, no disc.
 * Every tier takes the same 24px slot, so timestamps and names stay aligned down the stream.
 */
export type EventImpact = 'major' | 'standard' | 'minor';

export const EVENT_ICONS: Record<string, LucideIcon> = {
  goal: CircleDot,
  assist: ArrowUpRight,
  shot: X,
  attempt: X,
  miss_ko: X,
  turnover: ArrowRightLeft,
  foul: TriangleAlert,
  card: RectangleVertical,
  control_change: Shield,
  control_start: Shield,
  sub_in: LogIn,
  sub_out: LogOut,
  gameStart: Play,
  gamePause: Pause,
  gameEnd: Square,
  quadball_start: Play,
  flag_released: Flag,
  flag_catch: Flag,
};

const MAJOR = new Set(['goal', 'flag_catch', 'card']);
const STANDARD = new Set(['assist', 'shot', 'attempt', 'miss_ko', 'turnover', 'foul', 'control_change', 'control_start']);

export function eventImpact(type: string): EventImpact {
  return MAJOR.has(type) ? 'major' : STANDARD.has(type) ? 'standard' : 'minor';
}

const CARD_FILL: Record<string, string> = { yellow: 'bg-yellow-400', blue: 'bg-blue-600', red: 'bg-red-600' };

export function EventIcon({ type, cardColor, className }: { type: string; cardColor?: string | null; className?: string }) {
  const impact = eventImpact(type);
  // A card is drawn as the card itself, in its colour.
  if (type === 'card') {
    return (
      <span className={cn('w-6 h-6 flex items-center justify-center shrink-0', className)} aria-hidden>
        <span className={cn('w-3.5 h-[18px] rounded-[3px] shadow-sm ring-1 ring-black/10', CARD_FILL[cardColor || ''] || 'bg-gray-400')} />
      </span>
    );
  }
  const Icon = EVENT_ICONS[type] || CircleDot;
  const filled = type === 'flag_catch';
  return (
    <span
      className={cn(
        'w-6 h-6 rounded-full flex items-center justify-center shrink-0',
        impact === 'major' && cn(type === 'flag_catch' ? 'bg-amber-500' : 'bg-emerald-600', 'text-white shadow-sm'),
        impact === 'standard' && 'bg-white border border-gray-200 text-gray-500',
        impact === 'minor' && 'text-gray-400',
        className,
      )}
      aria-hidden
    >
      <Icon
        className={impact === 'minor' ? 'w-3.5 h-3.5' : 'w-3 h-3'}
        strokeWidth={impact === 'major' ? 2.75 : 2.25}
        fill={filled ? 'currentColor' : 'none'}
      />
    </span>
  );
}
