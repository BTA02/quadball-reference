// Makes a YouTube embed look like a <video> element to the Watch page, so play, skip, scrub, speed,
// bookmarks and the event panels run the same code for both.

/** The part of <video> the Watch page uses. */
export type FilmMedia = Pick<HTMLVideoElement,
  'currentTime' | 'duration' | 'paused' | 'playbackRate' | 'muted' | 'play' | 'pause' | 'addEventListener' | 'removeEventListener'>;

/**
 * Drawing on the paused YouTube picture. YouTube's rules for embedded players say not to put anything
 * in front of the player (developers.google.com/youtube/terms/required-minimum-functionality), so it's
 * off. Local files are not affected.
 */
export const DRAW_ON_YOUTUBE: boolean = false;

/** Pulls the 11-character YouTube id out of whatever the video doc stores; '' if there isn't one. */
export function youtubeIdOf(raw: string | undefined): string {
  const url = raw || '';
  if (!url || url.includes('unknown')) return '';
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:v=|\/v\/|embed\/|youtu\.be\/|shorts\/|\/u\/\w\/|watch\?v=)([\w-]{11})/);
  return m ? m[1] : '';
}

/**
 * `start` is where the embed was told to begin: until it first plays, YouTube reports 0.
 *
 * Every call is guarded, because YouTube's player throws once its iframe is gone, and that can happen
 * under us: when the embed is swapped or closed, and always in dev, where StrictMode mounts it twice
 * and the first player reports ready just before it's destroyed. A dead player reads as stopped.
 */
export function youtubeMedia(player: any, start: number): FilmMedia {
  const call = <T,>(method: string, fallback: T, ...args: unknown[]): T => {
    try {
      return player.getIframe() ? (player[method](...args) ?? fallback) : fallback;
    } catch {
      return fallback;
    }
  };
  // -1 not started, 1 playing, 2 paused, 3 buffering, 5 cued.
  const state = () => call('getPlayerState', -1);
  return {
    get currentTime() { return call('getCurrentTime', 0) || ([-1, 5].includes(state()) ? start : 0); },
    set currentTime(t: number) { call('seekTo', null, t, true); },
    get duration() { return call('getDuration', 0); },
    get paused() { return ![1, 3].includes(state()); },
    get playbackRate() { return call('getPlaybackRate', 1); },
    set playbackRate(r: number) { call('setPlaybackRate', null, r); },
    get muted() { return call('isMuted', false); },
    set muted(m: boolean) { call(m ? 'mute' : 'unMute', null); },
    play: async () => { call('playVideo', null); },
    pause: () => { call('pauseVideo', null); },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
