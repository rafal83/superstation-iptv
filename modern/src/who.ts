// "Who's watching?" when the app opens: by default on every device; This device can open straight into the last profile.
// A reload in the same session (an update, Refresh application) goes straight back in: that is not opening the app.
const ASK = 'superstation.modern.askProfile', ENTERED = 'superstation.modern.entered';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const local = (): Store | undefined => { try { return localStorage; } catch { return undefined; } };
const session = (): Store | undefined => { try { return sessionStorage; } catch { return undefined; } };
export function asksWhoIsWatching(store = local()) { try { return store?.getItem(ASK) !== '0'; } catch { return true; } }
export function setAskWhoIsWatching(on: boolean, store = local()) { try { store?.setItem(ASK, on ? '1' : '0'); } catch { /* Private mode: the default stays. */ } }
export function markEntered(store = session()) { try { store?.setItem(ENTERED, '1'); } catch { /* Without session storage a reload asks again. */ } }
/** Whether the app goes straight into current (the profile this device was using), rather than asking. */
export function straightIn(current: string | null | undefined, ask = asksWhoIsWatching(), store = session()) {
  if (!current) return false;
  if (!ask) return true;
  try { return store?.getItem(ENTERED) === '1'; } catch { return false; }
}
