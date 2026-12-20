import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { setSignedInHint } from '../../lib/landingRoute';
import PreviewDeck, { ShotImage } from './PreviewDeck';
import ClipStrip from './ClipStrip';
import { CLIPS, CLOSING, HERO, RECORD, STATS, WATCH } from './copy';
import facts from './facts.json';

function SectionHeading({ title, body }: { title: string; body: string }) {
  return (
    <div className="mb-8 md:mb-10 max-w-2xl">
      <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-balance text-gray-900">{title}</h2>
      <p className="mt-3 text-base sm:text-lg leading-relaxed text-pretty text-gray-600">{body}</p>
    </div>
  );
}

export default function LandingPage() {
  const [signingIn, setSigningIn] = useState(false);
  const [signInFailed, setSignInFailed] = useState(false);

  // Firebase loads on demand; by the time anyone clicks, main.tsx has usually fetched it.
  const handleSignIn = async () => {
    setSigningIn(true);
    setSignInFailed(false);
    try {
      const { signIn } = await import('../../lib/firebase');
      if (await signIn()) {
        setSignedInHint(true);
        window.location.hash = '#/stats';
      } else {
        setSignInFailed(true);
      }
    } catch {
      setSignInFailed(true);
    } finally {
      setSigningIn(false);
    }
  };

  const counts = [
    { value: facts.events, label: 'events in the stats' },
    { value: facts.games, label: 'games' },
    { value: facts.teams, label: 'teams' },
  ];

  return (
    <div className="min-h-screen overflow-x-clip bg-white font-sans text-gray-900 antialiased selection:bg-red-200/60">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <a href="#/home" className="flex min-w-0 items-center gap-2.5">
          <img src="/quadball-logo.svg" alt="" className="h-8 w-8 shrink-0" />
          <span className="truncate font-bold tracking-tight">Quadball Reference</span>
        </a>
        <nav className="flex shrink-0 items-center gap-1 sm:gap-2 text-sm font-semibold">
          <a href="#/stats" className="hidden sm:block rounded-lg px-3 py-2 text-gray-600 hover:text-gray-900">Stats</a>
          <a href="#/tracker" className="hidden sm:block rounded-lg px-3 py-2 text-gray-600 hover:text-gray-900">Watch</a>
          <button type="button" onClick={handleSignIn} disabled={signingIn} className="rounded-lg border border-gray-300 px-4 py-2.5 hover:border-gray-900 disabled:opacity-60">
            Sign in
          </button>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pt-6 sm:px-8 sm:pt-10">
          <div className="grid gap-x-14 gap-y-5 lg:grid-cols-2 lg:items-end">
            <h1 className="max-w-2xl text-[2.1rem] leading-[1.08] sm:text-5xl sm:leading-[1.05] font-black tracking-tight text-balance">{HERO.title}</h1>
            <div className="max-w-2xl">
              <p className="text-base sm:text-lg leading-relaxed text-pretty text-gray-600">{HERO.body}</p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <a href="#/stats" className="flex items-center justify-center gap-2 rounded-xl bg-red-600 px-6 py-3.5 font-bold text-white hover:bg-red-700">
                  {HERO.primary} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <a href="#/tracker" className="flex items-center justify-center rounded-xl border border-gray-300 px-6 py-3.5 font-bold text-gray-900 hover:border-gray-900">
                  {HERO.secondary}
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pt-10 pb-14 sm:px-8 md:pb-20">
          <h2 className="sr-only">{WATCH.title}</h2>
          <PreviewDeck label="Watch page layouts" shots={WATCH.shots} layout="below" />
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-14 sm:px-8 md:pb-20">
          <SectionHeading title={CLIPS.title} body={CLIPS.body} />
          <ClipStrip clips={CLIPS.clips} game={CLIPS.game} />
        </section>

        <section className="border-y border-gray-200 bg-gray-50">
          <dl className="mx-auto grid max-w-6xl grid-cols-3 gap-4 px-5 py-8 sm:px-8">
            {counts.map(({ value, label }) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="text-sm text-gray-600">{label}</dt>
                <dd className="text-2xl sm:text-3xl font-extrabold tracking-tight tabular-nums">{value.toLocaleString('en-US')}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-20">
          <SectionHeading title={STATS.title} body={STATS.body} />
          <PreviewDeck label="Stats pages" shots={STATS.shots} layout="beside" />
        </section>

        <section className="border-t border-gray-200 bg-gray-50">
          <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 md:py-20">
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-center lg:gap-14">
              <div>
                <SectionHeading title={RECORD.title} body={RECORD.body} />
              </div>
              <figure className="mx-auto w-full max-w-[320px] md:max-w-none">
                <a href={RECORD.shot.href} aria-label="Open the Watch page" className="block overflow-hidden rounded-2xl border border-gray-300 bg-white md:rounded-xl md:shadow-[0_24px_60px_-24px_rgba(17,24,39,0.35)]">
                  <ShotImage shot={RECORD.shot} phone className="md:hidden" />
                  <ShotImage shot={RECORD.shot} className="hidden md:block" />
                </a>
                <figcaption className="mt-3 text-sm text-gray-600">{RECORD.shot.body}</figcaption>
              </figure>
            </div>
            <div className="mt-12 grid gap-8 border-t border-gray-200 pt-10 md:mt-16 md:grid-cols-3">
              {RECORD.points.map(point => (
                <div key={point.title}>
                  <h3 className="font-bold">{point.title}</h3>
                  <p className="mt-1.5 leading-relaxed text-pretty text-gray-600">{point.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-gray-900 text-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-14 sm:px-8 md:flex-row md:items-center md:justify-between md:py-16">
            <div className="max-w-xl">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-balance">{CLOSING.title}</h2>
              <p className="mt-3 leading-relaxed text-gray-300">{CLOSING.body}</p>
            </div>
            <div className="shrink-0">
              <button type="button" onClick={handleSignIn} disabled={signingIn} className="w-full rounded-xl bg-white px-6 py-3.5 font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-60 md:w-auto">
                {signingIn ? 'Opening Google…' : CLOSING.button}
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-gray-900 text-sm text-gray-400">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 border-t border-gray-800 px-5 py-6 sm:px-8">
          <a href="#/stats" className="py-1 hover:text-white">Stats</a>
          <a href="#/tracker" className="py-1 hover:text-white">Watch</a>
          <a href="#/info" className="py-1 hover:text-white">How it works</a>
        </div>
      </footer>

      {signInFailed && (
        <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-4 rounded-xl bg-gray-900 px-4 py-3 text-sm text-white shadow-lg ring-1 ring-white/20">
          <span>You’re not signed in. If no window opened, allow pop-ups and try again.</span>
          <button type="button" onClick={() => setSignInFailed(false)} className="shrink-0 rounded-md px-2 py-1 font-semibold hover:bg-white/10">Dismiss</button>
        </div>
      )}
    </div>
  );
}
