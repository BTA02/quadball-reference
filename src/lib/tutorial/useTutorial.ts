import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TutorialContext } from './types';
import {
  clearTourPending,
  clearTourSeen,
  hasSeenTour,
  isTourForced,
  isTourPending,
  markTourSeen,
  setTourPending,
  type TourId,
} from './storage';

/** The app state the host component feeds in. Does not need to be memoized. */
export type TutorialAppState = Omit<TutorialContext, 'isMobile'>;

interface UseTutorialArgs {
  /** Which tour this instance drives. Each has its own "seen" flag. */
  tourId: TourId;
  /** Firebase uid, or null when signed out (tutorials never run signed out). */
  uid: string | null;
  /** True when the tour's screen is open, i.e. its targets exist. */
  ready: boolean;
  /** Current app state the steps can read and drive. */
  app: TutorialAppState;
  /**
   * Start by itself the first time the user reaches the screen. Defaults to true (page tours).
   * Task tours pass false: they only run when asked for from the Info page.
   */
  autoStart?: boolean;
}

/** Let the screen settle before spotlighting anything. */
const AUTO_START_DELAY_MS = 900;

const MOBILE_QUERY = '(max-width: 1023px)'; // Tailwind's `lg` breakpoint

/**
 * Owns one tour's run state and its "already seen" persistence.
 *
 * Auto-starts once per session the first time a signed-in user reaches the
 * tour's screen, and exposes `replay()` for the Info page.
 */
export function useTutorial({ tourId, uid, ready, app, autoStart = true }: UseTutorialArgs) {
  const [run, setRun] = useState(false);

  // Everything the steps read goes through refs so `ctx` keeps a stable
  // identity for the lifetime of the hook while always returning fresh values.
  // An unstable ctx would rebuild the step array on every render.
  const appRef = useRef(app);
  appRef.current = app;

  const isMobileRef = useRef(
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_QUERY).matches : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(MOBILE_QUERY);
    const onChange = (e: MediaQueryListEvent) => {
      isMobileRef.current = e.matches;
    };
    isMobileRef.current = mql.matches;
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const ctx = useMemo<TutorialContext>(
    () => ({
      setRightPanelTab: tab => appRef.current.setRightPanelTab(tab),
      setIsExpandedLayout: expanded => appRef.current.setIsExpandedLayout(expanded),
      setCreateTab: tab => appRef.current.setCreateTab(tab),
      setEventsHeaderExpanded: expanded => appRef.current.setEventsHeaderExpanded(expanded),
      setAddGameOpen: open => appRef.current.setAddGameOpen(open),
      setFilmPanel: panel => appRef.current.setFilmPanel(panel),
      get isExpandedLayout() {
        return appRef.current.isExpandedLayout;
      },
      get role() {
        return appRef.current.role;
      },
      get isSignedIn() {
        return appRef.current.isSignedIn;
      },
      get canRecord() {
        return appRef.current.canRecord;
      },
      get canCreate() {
        return appRef.current.canCreate;
      },
      get isMobile() {
        return isMobileRef.current;
      },
    }),
    [],
  );

  /** Start (or restart) the tour. The false→true transition resets it to step 1. */
  const start = useCallback(() => {
    setRun(false);
    window.setTimeout(() => setRun(true), 0);
  }, []);

  const autoStartedRef = useRef(false);
  const runRef = useRef(run);
  runRef.current = run;

  // Leaving the screen ends the run — the tour's targets are gone. A tour cut short this way
  // (not finished, not skipped) is still due, so it starts again once the screen is back. That
  // is also how a page tour waits behind a task tour that started at the same moment.
  useEffect(() => {
    if (ready) return;
    if (runRef.current) autoStartedRef.current = false;
    setRun(false);
  }, [ready]);

  useEffect(() => {
    if (!ready || !uid || autoStartedRef.current) return;

    const shouldStart = isTourForced(tourId) || isTourPending(tourId, uid) || (autoStart && !hasSeenTour(tourId, uid));
    if (!shouldStart) return;

    const timer = window.setTimeout(() => {
      autoStartedRef.current = true;
      clearTourPending(tourId, uid);
      setRun(true);
    }, AUTO_START_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [tourId, ready, uid, autoStart]);

  const finish = useCallback(() => {
    setRun(false);
    if (uid) markTourSeen(tourId, uid);
  }, [tourId, uid]);

  /**
   * Clear the "seen" flag and run the tutorial again.
   *
   * Returns `'started'` if it began immediately, or `'pending'` if the tour's
   * screen isn't open — in that case it starts as soon as the user gets there.
   */
  const replay = useCallback((): 'started' | 'pending' => {
    if (!uid) return 'pending';
    clearTourSeen(tourId, uid);
    autoStartedRef.current = false;

    if (ready) {
      clearTourPending(tourId, uid);
      start();
      return 'started';
    }

    setTourPending(tourId, uid);
    return 'pending';
  }, [tourId, uid, ready, start]);

  return {
    /** Spread onto <TutorialOverlay />. */
    tourProps: { run, ctx, onFinish: finish, onSkip: finish },
    isRunning: run,
    start,
    replay,
  };
}
