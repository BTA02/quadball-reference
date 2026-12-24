import React, { useState } from 'react';
import { Play } from 'lucide-react';
import type { Clip } from './copy';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * A click-to-play YouTube clip. Until it's clicked it is a plain card, so the landing page loads
 * no player and sets no cookies; the embed is youtube-nocookie either way.
 */
function ClipCard({ clip }: { clip: Clip }) {
  const [playing, setPlaying] = useState(false);
  const start = Math.max(0, clip.at - clip.before);
  const end = clip.at + clip.after;
  const src = `https://www.youtube-nocookie.com/embed/${clip.youtubeId}?start=${start}&end=${end}&autoplay=1&rel=0&modestbranding=1&playsinline=1`;
  return (
    <figure className="flex flex-col">
      <div className="relative aspect-video overflow-hidden rounded-xl border border-gray-300 bg-gray-900 shadow-[0_18px_40px_-22px_rgba(17,24,39,0.45)]">
        {playing ? (
          <iframe
            src={src}
            title={`${clip.title} at ${clock(clip.at)}`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 h-full w-full"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={`Play: ${clip.title}, at ${clock(clip.at)}`}
            className="group absolute inset-0 h-full w-full"
          >
            {/* No thumbnail: YouTube only has one per video, so all three cards would match. */}
            <span className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_#374151,_#111827_70%)]" />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-transform group-hover:scale-110">
                <Play className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true" />
              </span>
            </span>
            <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 font-mono text-xs text-white">
              {clock(clip.at)}
            </span>
          </button>
        )}
      </div>
      <figcaption className="mt-3">
        <span className="font-bold">{clip.title}</span>
        <p className="mt-1 text-sm leading-relaxed text-pretty text-gray-600">{clip.body}</p>
      </figcaption>
    </figure>
  );
}

export default function ClipStrip({ clips, game }: { clips: Clip[]; game: string }) {
  return (
    <div>
      <div className="grid gap-8 md:grid-cols-3 md:gap-6">
        {clips.map(c => <ClipCard key={`${c.youtubeId}:${c.at}`} clip={c} />)}
      </div>
      <p className="mt-6 text-xs text-gray-500">From {game}. Played from YouTube.</p>
    </div>
  );
}
