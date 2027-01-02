/**
 * Temp players: stand-ins for someone the recorder can't name yet ("Temp A", "Temp B").
 *
 * They belong to one game, not to the players collection or a roster. The game's
 * gameEvents doc keeps the list in `tempPlayers`, and events point at a temp through the same
 * playerId field as anyone else, so subs, the clock and +/- treat them like a real player.
 * The label is part of the id, so an event read on its own can still be named.
 *
 * Every stat is computed with temps included (teammates and team totals need them), then the
 * stat pages leave their rows out, the same way opted-out players are handled.
 */
import { isValidPlayerId } from './statsComputations';

export interface TempPlayer {
  id: string;
  teamId: string;
  label: string; // A, B, C...
  number: string;
  /** Made by a tracker import rather than by hand: goes away by itself once no event uses it. */
  auto?: boolean;
}

const PREFIX = 'temp:';

export const isTempPlayerId = (id?: string | null): id is string => !!id && id.startsWith(PREFIX);

/** "Temp A", from the id alone. */
export const tempPlayerName = (id: string) => `Temp ${id.split(':')[1] || '?'}`;

/** The next free letter on this team; a letter is reused once its temp has been resolved. */
export function nextTempLabel(temps: TempPlayer[], teamId: string): string {
  const used = new Set(temps.filter(t => t.teamId === teamId).map(t => t.label));
  for (let i = 0; ; i++) {
    const letter = String.fromCharCode(65 + (i % 26));
    const label = i < 26 ? letter : `${letter}${Math.floor(i / 26) + 1}`;
    if (!used.has(label)) return label;
  }
}

export const newTempPlayer = (temps: TempPlayer[], teamId: string, number: string): TempPlayer => {
  const label = nextTempLabel(temps, teamId);
  return { id: `${PREFIX}${label}:${crypto.randomUUID()}`, teamId, label, number: number.trim() };
};

interface PlayerRefs { playerId?: string | null; subPlayerId?: string | null }

export const refersTo = (e: PlayerRefs, id: string) => e.playerId === id || e.subPlayerId === id;

/** The list without imported temps that none of these events use any more. */
export const withoutUnusedAutoTemps = (temps: TempPlayer[], events: PlayerRefs[]) =>
  temps.filter(t => !t.auto || events.some(e => refersTo(e, t.id)));

/** The same event with every reference to `from` pointing at `to`. */
export function reassignPlayer<T extends PlayerRefs>(e: T, from: string, to: string): T {
  if (!refersTo(e, from)) return e;
  return {
    ...e,
    ...(e.playerId === from ? { playerId: to } : {}),
    ...(e.subPlayerId === from ? { subPlayerId: to } : {}),
  };
}

/** One player record per temp seen in these events, so the stat functions count them. */
export function tempPlayersInEvents(events: PlayerRefs[]) {
  const ids = new Set<string>();
  for (const e of events) {
    if (isTempPlayerId(e.playerId)) ids.add(e.playerId);
    if (isTempPlayerId(e.subPlayerId)) ids.add(e.subPlayerId);
  }
  return [...ids].map(id => ({ id, firstName: 'Temp', lastName: tempPlayerName(id).slice(5) }));
}

/** Event types that are unfinished without a player. Turnovers aren't here: a team can own one. */
const NEEDS_PLAYER_TYPES = new Set(['goal', 'assist', 'shot', 'attempt', 'miss_ko', 'card', 'sub_in', 'sub_out', 'flag_catch']);

/** Still needs a real player: it's on a temp, or it has nobody (or an old import's placeholder) and can't go without. */
export const needsPlayer = (e: PlayerRefs & { type?: string | null }) =>
  isTempPlayerId(e.playerId) || (NEEDS_PLAYER_TYPES.has(e.type || '') && !isValidPlayerId(e.playerId));
