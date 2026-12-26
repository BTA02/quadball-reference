import React from 'react';
import { TriangleAlert } from 'lucide-react';

/** Marks an event nobody (or only a temp player) is attached to. Clickable when the viewer can fix it. */
export function NeedsPlayerAlert({ onClick }: { onClick?: () => void }) {
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      title={onClick ? 'Say who this was' : 'Nobody has said who this was yet'}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-300 bg-amber-100 text-amber-800 text-[10px] font-bold leading-none whitespace-nowrap enabled:hover:bg-amber-200"
    >
      <TriangleAlert className="w-3 h-3" /> Needs player
    </button>
  );
}
