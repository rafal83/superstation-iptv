import { createSignal, onCleanup } from 'solid-js';
import { el, icon, live, modal } from './dom';
import { t, message } from './i18n';
import { claimDigitKeys } from './platform';
import { avatar } from './avatar';
import type { Profile } from './types';
import { digitOf, isEraseKey } from './remote-back';

export interface PinPadOptions {
  /** Message id of the dialog's title. */
  title: string;
  /** Whose PIN: their picture and name above the dots. */
  profile?: Pick<Profile, 'name' | 'avatar' | 'guest'>;
  min?: number; max?: number;
  /** Tries the PIN; a rejection keeps the pad open with its words. */
  check: (pin: string) => Promise<unknown>;
}
/**
 * A number pad for PINs, for a remote (arrows and OK over the keys, or the remote's own number keys), a keyboard and
 * touch: no text field, so no on-screen keyboard and no zoom on a phone. Resolves true once check accepted a PIN,
 * false when the pad was closed (Back).
 */
export function pinPad(o: PinPadOptions): Promise<boolean> {
  const min = o.min ?? 4, max = o.max ?? 8;
  let accepted = false;
  return modal(o.title, (body, close) => {
    const dialog = body.closest('dialog') || body.parentElement!; dialog.classList.add('pin-dialog');
    claimDigitKeys();
    let value = '', busy = false;
    // (The server's words, in the app's language once their translations arrive.)
    const [failure, setFailure] = createSignal('');
    const dots = el('div', { class: 'pin-dots', role: 'status' }), error = live(() => failure() ? message(failure()) : '', 'p'); error.className = 'pin-error'; error.setAttribute('role', 'alert');
    const draw = () => {
      dots.replaceChildren(...Array.from({ length: Math.max(min, value.length) }, (_, i) => el('i', { class: i < value.length ? 'on' : '' })));
      dots.setAttribute('aria-label', t('pin.entered', { n: value.length }));
    };
    const submit = async () => {
      if (busy || value.length < min) return;
      busy = true; dialog.setAttribute('aria-busy', 'true');
      try { await o.check(value); accepted = true; close(); }
      catch (e) { value = ''; draw(); setFailure((e as Error)?.message || String(e)); }
      finally { busy = false; dialog.removeAttribute('aria-busy'); }
    };
    const press = (k: string) => {
      if (busy) return;
      if (k === 'ok') { void submit(); return; }
      setFailure('');
      if (k === 'del') value = value.slice(0, -1); else if (value.length < max) value += k;
      draw();
      // The longest PIN needs no OK.
      if (value.length === max) void submit();
    };
    const keys = el('div', { class: 'pin-keys' });
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok']) {
      const b = el('button', { type: 'button', class: 'button pin-key' + (k === 'ok' ? ' primary' : k === 'del' ? ' pin-erase' : ''), 'data-key': k, ...(k === 'del' ? { label: 'pin.erase' } : k === 'ok' ? { label: 'pin.confirm' } : {}), onclick: () => press(k) });
      b.append(k === 'del' ? icon('erase') : k === 'ok' ? icon('check') : k);
      keys.append(b);
    }
    // The remote's number keys and a keyboard's, before anything else uses them (channel numbers, search).
    const onKey = (e: KeyboardEvent) => {
      if (!dialog.isConnected || Array.from(document.querySelectorAll('dialog[open]')).pop() !== dialog) return;
      const digit = digitOf(e);
      if (digit !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) press(digit); return; }
      // Erasing an empty PIN is Back: the pad closes.
      if (isEraseKey(e) && value) { e.preventDefault(); e.stopImmediatePropagation(); press('del'); return; }
      if (e.key === 'Enter' && !(document.activeElement as Element | null)?.closest('.pin-keys')) { e.preventDefault(); e.stopImmediatePropagation(); void submit(); }
    };
    window.addEventListener('keydown', onKey, true); onCleanup(() => window.removeEventListener('keydown', onKey, true));
    if (o.profile) body.append(el('div', { class: 'pin-who' }, avatar(o.profile, 'large'), el('strong', { content: o.profile.name })));
    body.append(dots, error, keys); draw();
  }).then(() => accepted);
}
