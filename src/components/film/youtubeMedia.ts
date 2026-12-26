// Makes a YouTube embed look like a <video> element to the Watch page, so play, skip, scrub, speed,
// bookmarks and the event panels run the same code for both.

/** The part of <video> the Watch page uses. */
export type FilmMedia = Pick<HTMLVideoElement,
  'currentTime' | 'duration' | 'paused' | 'playbackRate' | 'muted' | 'play' | 'pause' | 'addEventListener' | 'removeEventListener'>;

/**
 * Drawing on the paused YouTube picture. YouTube's rules for embedded players say not to put anything
 * in front of the player (developers.google.com/youtube/terms/required-minimum-functionality), so this
 * is the one switch to turn it off. Local files are not affected.
 */
export const DRAW_ON_YOUTUBE = true;

/** Pulls the 11-character YouTube id out of whatever the video doc stores; '' if there isn't one. */
export function youtubeIdOf(raw: string | undefined): string {
  const url = raw || '';
  if (!url || url.includes('unknown')) return '';
  if (/^[\w-]{11}$/.test(url)) return url;
  const m = url.match(/(?:v=|\/v\/|embed\/|youtu\.be\/|shorts\/|\/u\/\w\/|watch\?v=)([\w-]{11})/);
  return m ? m[1] : '';
}

/** `start` is where the embed was told to begin: until it first plays, YouTube reports 0. */
export function youtubeMedia(player: any, start: number): FilmMedia {
  const notStarted = () => [-1, 5].includes(player.getPlayerState());
  return {
    get currentTime() { return (player.getCurrentTime() || 0) || (notStarted() ? start : 0); },
    set currentTime(t: number) { player.seekTo(t, true); },
    get duration() { return player.getDuration() || 0; },
    // 1 playing, 3 buffering.
    get paused() { return ![1, 3].includes(player.getPlayerState()); },
    get playbackRate() { return player.getPlaybackRate(); },
    set playbackRate(r: number) { player.setPlaybackRate(r); },
    get muted() { return player.isMuted(); },
    set muted(m: boolean) { if (m) player.mute(); else player.unMute(); },
    play: async () => { player.playVideo(); },
    pause: () => { player.pauseVideo(); },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
