import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Shot } from './copy';

const DESKTOP = { width: 1440, height: 835 };
const PHONE = { width: 390, height: 660 };

export function ShotImage({ shot, phone = false, eager = false, className }: { shot: Shot; phone?: boolean; eager?: boolean; className?: string }) {
  const size = phone ? PHONE : DESKTOP;
  return (
    <img
      src={`/landing/${shot.image}${phone ? '-phone' : ''}.webp`}
      alt={shot.alt}
      width={size.width}
      height={size.height}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={cn('block w-full h-auto', className)}
    />
  );
}

/**
 * A set of product screenshots that plays itself.
 *
 * Wide screens get one large preview and a list that steps through it. The progress bar on
 * the active item is a CSS animation, and its end is what advances the deck, so pausing
 * (hover, focus, off screen, the pause button) is just pausing the animation. Phones get
 * real phone screenshots in a swipeable row: a desktop capture shrunk to 350px is unreadable.
 */
export default function PreviewDeck({ label, shots, layout }: { label: string; shots: Shot[]; layout: 'below' | 'beside' }) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false);
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.35 });
    if (rootRef.current) observer.observe(rootRef.current);
    return () => observer.disconnect();
  }, []);

  const choose = (index: number) => {
    setActive(index);
    setPlaying(false);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (active + step + shots.length) % shots.length;
    choose(next);
    tabRefs.current[next]?.focus();
  };

  const beside = layout === 'beside';

  return (
    <>
      <div
        ref={rootRef}
        className={cn('hidden md:grid gap-6', beside && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)] lg:gap-10 lg:items-center')}
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        <div className={cn('relative', beside && 'lg:order-2')}>
          <a
            href={shots[active].href}
            aria-label={`Open ${shots[active].title}`}
            className="group grid overflow-hidden rounded-xl border border-gray-300 bg-white shadow-[0_24px_60px_-24px_rgba(17,24,39,0.35)]"
          >
            {shots.map((shot, i) => (
              <div
                key={shot.image}
                role="tabpanel"
                id={`${label}-panel-${i}`}
                aria-labelledby={`${label}-tab-${i}`}
                aria-hidden={i !== active}
                className={cn('col-start-1 row-start-1 transition-opacity duration-500 motion-reduce:transition-none', i === active ? 'opacity-100' : 'opacity-0')}
              >
                <ShotImage shot={shot} />
              </div>
            ))}
            <span className="col-start-1 row-start-1 self-end justify-self-end m-3 flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-2 text-sm font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              Open it <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </span>
          </a>
          <button
            type="button"
            onClick={() => setPlaying(p => !p)}
            aria-label={playing ? 'Pause previews' : 'Play previews'}
            className="absolute left-4 -bottom-4 z-10 rounded-full bg-gray-900 p-2.5 text-white hover:bg-gray-700"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div
          role="tablist"
          aria-label={label}
          aria-orientation={beside ? 'vertical' : 'horizontal'}
          onKeyDown={onKeyDown}
          className={cn('grid grid-cols-4 gap-5', beside && 'lg:order-1 lg:grid-cols-1 lg:gap-1')}
        >
          {shots.map((shot, i) => {
            const selected = i === active;
            return (
              <button
                key={shot.image}
                ref={el => { tabRefs.current[i] = el; }}
                type="button"
                role="tab"
                id={`${label}-tab-${i}`}
                aria-controls={`${label}-panel-${i}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => choose(i)}
                className="group relative flex flex-col items-start pt-4 pb-3 text-left"
              >
                <span className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-gray-200">
                  {selected && (
                    <span
                      key={`${active}-${playing}`}
                      onAnimationEnd={() => setActive((active + 1) % shots.length)}
                      style={{ animationPlayState: held || !onScreen ? 'paused' : 'running' }}
                      className={cn('block h-full w-full origin-left bg-red-600', playing && 'animate-[landing-progress_6s_linear_forwards]')}
                    />
                  )}
                </span>
                <span className={cn('font-bold', selected ? 'text-gray-900' : 'text-gray-500 group-hover:text-gray-900')}>{shot.title}</span>
                <span className={cn('mt-1 text-sm leading-relaxed', selected ? 'text-gray-600' : 'text-gray-500')}>{shot.body}</span>
              </button>
            );
          })}
        </div>
      </div>

      <ul className="md:hidden -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={label}>
        {shots.filter(shot => !shot.wideOnly).map(shot => (
          <li key={shot.image} className="w-[78%] max-w-[320px] shrink-0 snap-center">
            <a href={shot.href} className="block">
              <ShotImage shot={shot} phone className="rounded-2xl border border-gray-300 bg-white" />
              <span className="mt-4 flex items-center gap-1.5 font-bold text-gray-900">
                {shot.title} <ArrowRight className="w-4 h-4 text-red-600" aria-hidden="true" />
              </span>
              <span className="mt-1 block text-[15px] leading-relaxed text-gray-600">{shot.body}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
