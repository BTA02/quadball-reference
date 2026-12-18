import React from 'react';
import { cn } from '../../lib/utils';
import { type EventTag, TAG_COLORS, TAG_LABELS } from '../../lib/eventTags';

/**
 * A tag shown as a pill. Selected (or display-only): filled with the tag's colour, white text.
 * Unselected: outlined, so it reads as "available, click to add".
 */
export function TagPill({ tag, selected = true, onClick, size = 'sm', title }: {
  tag: EventTag;
  selected?: boolean;
  onClick?: () => void;
  size?: 'xs' | 'sm' | 'md';
  title?: string;
}) {
  const className = cn(
    'inline-flex items-center rounded-full font-semibold leading-none transition-all select-none',
    size === 'xs' ? 'px-2 py-0.5 text-[10px]' : size === 'md' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-[11px]',
    selected
      ? cn(TAG_COLORS[tag], 'text-white border border-transparent')
      : 'bg-white text-gray-500 border border-dashed border-gray-300 hover:border-gray-500 hover:text-gray-800',
    onClick && 'cursor-pointer active:scale-95',
  );
  if (!onClick) return <span className={className} title={title}>{TAG_LABELS[tag]}</span>;
  return (
    <button type="button" onClick={onClick} className={className} title={title} aria-pressed={selected}>
      {!selected && <span className="mr-0.5">+</span>}{TAG_LABELS[tag]}
    </button>
  );
}
