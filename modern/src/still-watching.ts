// "Are you still watching?": after three episodes that started by themselves, or four hours of live TV, with nobody
// touching anything, playback waits for someone — so a forgotten TV doesn't keep the connection busy all night.
import { button, el, modal } from './dom';
import type { RecordData } from './types';
export const EPISODES = 3, LIVE_MS = 4 * 3600e3;
const QUIET = 'superstation.modern.noStillWatching';
let automatic = 0, lastTouch = Date.now(), listening = false, asking: Promise<boolean> | undefined;
/** Someone is there: a key, a touch, a click, or a command from a phone. */
export function touched(now = Date.now()) { automatic = 0; lastTouch = now; }
export function listen() {
  if (listening || typeof window === 'undefined') return; listening = true;
  for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, () => touched(), { capture: true, passive: true });
}
const quietSession = () => { try { return sessionStorage.getItem(QUIET) === '1'; } catch { return false; } };
export function enabled(prefs: RecordData = {}) { return prefs.stillWatching !== false && !quietSession(); }
/** One more episode starting by itself: whether to ask first. */
export function countAutomatic(prefs: RecordData = {}) { automatic++; return enabled(prefs) && automatic >= EPISODES; }
/** Live TV running this long untouched: whether to ask. */
export function liveTooLong(prefs: RecordData = {}, now = Date.now()) { return enabled(prefs) && now - lastTouch > LIVE_MS; }
/** Resolves true to go on, false to stop. Asked once at a time. */
export function ask(title = ''): Promise<boolean> {
  if (asking) return asking;
  let go = false;
  asking = modal('stillWatching.title', (body, close) => {
    body.closest('dialog')?.classList.add('still-dialog');
    if (title) body.append(el('p', { class: 'still-name', content: title }));
    body.append(el('div', { class: 'actions still-actions' },
      button('stillWatching.continue', () => { go = true; touched(); close(); }, 'play', 'primary'),
      button('stillWatching.quiet', () => { try { sessionStorage.setItem(QUIET, '1'); } catch { /* Asked again next time. */ } go = true; touched(); close(); }),
      button('stillWatching.stop', () => { close(); })));
  }).then(() => { asking = undefined; return go; });
  return asking;
}
