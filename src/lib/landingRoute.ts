/**
 * Decides whether the address shows the landing page or the app, without loading Firebase.
 *
 * The landing page is the first thing a new visitor downloads, so it can't wait on the auth
 * SDK to learn who they are. The app leaves this flag behind instead: anyone who was signed
 * in last time goes straight to their stats from the bare URL. It only picks a first screen
 * and grants nothing.
 */
const HINT_KEY = 'qr_signed_in';

export function setSignedInHint(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
  } catch {
    /* storage unavailable — they just see the landing page */
  }
}

function hasSignedInHint() {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

/** `#/home` always means the landing page; the bare URL means it only for newcomers. */
export function isLandingHash(hash: string): boolean {
  const path = hash.split('?')[0];
  if (path === '#/home') return true;
  return (path === '' || path === '#' || path === '#/') && !hasSignedInHint();
}
