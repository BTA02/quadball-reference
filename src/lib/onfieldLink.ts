// Talking to onfield, the player tracker that runs on somebody's own PC.
//
// onfield opens this site's #/onfield page in a new window and the two windows exchange messages
// (postMessage). The site never connects to the PC and onfield never gets a login: rosters go out
// and drafts come in only through a window the person opened, and only after they press a button.
//
//   site -> onfield   ready    the page has loaded
//   onfield -> site   hello    what it has open: a game to link, or drafts to send
//   site -> onfield   link     the game that was picked, with both rosters
//   site -> onfield   sent     how many drafts were written
//
// Pictures never travel: they stay on the PC.

export interface LinkPlayer { id: string; name: string; number: string }
export interface LinkSide { id: string; name: string; short: string; color: string; roster: LinkPlayer[] }
export interface OnfieldLinkMessage {
  type: 'link';
  gameId: string; videoId: string; youtubeId: string; title: string;
  /** First Start Clock and last End event in the video, seconds, when they have been recorded. */
  clockStart: number | null; clockEnd: number | null;
  home: LinkSide; away: LinkSide;
}
export interface OnfieldHello {
  type: 'hello';
  mode: 'link' | 'send';
  title: string;
  youtubeId: string | null;
  linkedVideoId: string | null;
  predictions?: unknown;
}

/** onfield's address from the page's `from` parameter: this computer only, never another host. */
export function onfieldOrigin(hash: string): string | null {
  const from = new URLSearchParams(hash.split('?')[1] || '').get('from') || '';
  return /^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}$/.test(from) ? from : null;
}

/** Says hello to the window that opened this one until it answers. Returns send and stop. */
export function connectOnfield(origin: string, onHello: (h: OnfieldHello) => void) {
  const opener = window.opener as Window | null;
  const send = (msg: object) => opener?.postMessage({ onfield: 1, ...msg }, origin);
  let answered = false;
  const receive = (e: MessageEvent) => {
    if (e.source !== opener || e.origin !== origin || e.data?.onfield !== 1 || e.data.type !== 'hello') return;
    answered = true;
    onHello(e.data as OnfieldHello);
  };
  window.addEventListener('message', receive);
  send({ type: 'ready' });
  const timer = setInterval(() => { if (!answered) send({ type: 'ready' }); }, 500);
  return { send, stop: () => { clearInterval(timer); window.removeEventListener('message', receive); } };
}
