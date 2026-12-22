// Reminders set in the guide ("Remind me"), when their programme starts: a note with Watch, or, if the profile chose it
// (Settings → Playback → When a reminder starts), the channel after a 10-second countdown. As in Legacy, each device
// remembers which it has shown, so a reload doesn't show (or switch) them again.
import { createRoot, createSignal } from 'solid-js';
import { el, button, live, notifyError } from './dom';
import { t } from './i18n';
import type { Context } from './context';
import type { Item } from './types';
import { isTelevision } from './platform';

type Reminder = { k: string; s: number; e?: number; t?: string; sw?: boolean };
const storeKey = (profile: string) => 'superstation.modern.remindersShown.' + profile;
function shownOf(profile: string): Record<string, number> { try { return JSON.parse(localStorage.getItem(storeKey(profile)) || '{}') || {}; } catch { return {}; } }
function keepShown(profile: string, shown: Record<string, number>) { try { localStorage.setItem(storeKey(profile), JSON.stringify(shown)); } catch { /* Private mode: shown again after a reload. */ } }

/** The reminders due now (starting within the minute, or started in the last ten), not shown yet; marks them shown. */
export function dueReminders(list: Reminder[], shown: Record<string, number>, now = Date.now()) {
  const due = list.filter(r => r && r.k && r.s - now < 60e3 && now - r.s < 10 * 60e3 && !shown[r.k + '|' + r.s]);
  for (const r of due) shown[r.k + '|' + r.s] = r.e || r.s + 3 * 3600e3;
  for (const key of Object.keys(shown)) if (!(shown[key] > now - 3600e3)) delete shown[key];
  return due;
}

let timer = 0;
export function watchReminders(ctx: () => Context | undefined) {
  clearInterval(timer);
  const check = async () => {
    const c = ctx(); if (!c?.me || !Array.isArray(c.data.reminders) || !c.data.reminders.length) return;
    const shown = shownOf(c.me.id), due = dueReminders(c.data.reminders, shown);
    if (!due.length) return;
    keepShown(c.me.id, shown);
    const found = (await Promise.all(due.map(r => c.catalog.detail(r.k).then(item => ({ r, item }), () => null)))).filter(Boolean) as { r: Reminder; item: Item }[];
    if (!found.length) return;
    const switching = !document.hidden ? found.find(x => x.r.sw || c.data.prefs?.reminderAction === 'switch') : undefined;
    for (const x of found) {
      const text = t('reminder.starting', { title: x.r.t || '', channel: x.item.n });
      if (x === switching) countdown(c, x.item, x.r);
      else note(text, [['reminder.watch', () => c.player.play(x.item)]]);
      if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try { void navigator.serviceWorker?.getRegistration().then(reg => reg?.showNotification(text, { tag: 'reminder:' + x.r.k + '|' + x.r.s, data: { url: '/modern#/live' } })); } catch { /* Shown in the app only. */ }
      }
    }
  };
  timer = window.setInterval(() => { void check().catch(() => {}); }, 20000);
  setTimeout(() => { void check().catch(() => {}); }, 4000);
}

/** A note with buttons, in the notices' corner, for 20 seconds. */
function note(text: string, actions: [string, () => unknown][], seconds = 20, words?: () => string) {
  const host = document.getElementById('notices'); if (!host) return () => {};
  return createRoot(dispose => {
    const close = () => { clearTimeout(timer); node.remove(); dispose(); };
    const node = el('div', { class: 'notice reminder-notice', role: 'alert' }, words ? live(words) : el('span', { content: text }),
      el('div', { class: 'reminder-actions' }, ...actions.map(([id, act]) => button(id, () => { close(); return act(); }))));
    const timer = setTimeout(close, seconds * 1000); host.append(node);
    return close;
  });
}
/** "X is starting on Y — switching in 10 s", with Switch now and Cancel. */
function countdown(ctx: Context, channel: Item, r: Reminder) {
  if (ctx.player.item?.k === channel.k) return;
  const [left, setLeft] = createSignal(10);
  const go = () => { clearInterval(tick); if (ctx.player.item?.k !== channel.k) void ctx.player.play(channel).catch(notifyError); };
  const close = note('', [['reminder.switchNow', go], ['cancel', () => clearInterval(tick)]], 12, () => t('reminder.switching', { title: r.t || '', channel: channel.n, left: left() }));
  const tick = window.setInterval(() => { if (left() <= 1) { close(); go(); } else setLeft(left() - 1); }, 1000);
  // (On a TV the remote reaches it at once.)
  if (isTelevision()) (document.querySelector('.reminder-notice:last-child [data-control="cancel"]') as HTMLElement | null)?.focus({ preventScroll: true });
}
