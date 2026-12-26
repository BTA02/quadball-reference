import React from 'react';
import { cn } from '../../lib/utils';
import { gameEventName, gameTags, type GameParts } from '../../lib/names';

/** A game's full name, "[2026] [USQ] [Club] Diamond Cup XIV - Semifinals", brackets drawn as tags. */
export function GameName({ parts, omit, className }: { parts: GameParts; omit?: (keyof GameParts)[]; className?: string }) {
  const shown = omit ? { ...parts, ...Object.fromEntries(omit.map(k => [k, undefined])) } : parts;
  const name = gameEventName(shown);
  return (
    <span className={cn('inline-flex items-center gap-1 min-w-0 max-w-full', className)}>
      {gameTags(shown).map(tag => (
        <span key={tag} className="shrink-0 px-1 py-px rounded border border-gray-300 bg-white text-[10px] font-semibold leading-tight text-gray-600">{tag}</span>
      ))}
      {name && <span className="truncate ml-0.5" title={name}>{name}</span>}
    </span>
  );
}
