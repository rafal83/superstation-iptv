// Something worth telling the profile (lib/routes-p10.js: a new episode, a wishlist arrival, subtitles made): a notice
// here, and a system notification when the app is in the background and this device allows them.
import { say } from './dom';
import { t, message } from './i18n';
import type { RecordData } from './types';
/** The server writes them in English, by kind: put in the app's language, leaving titles and episode names as they are. */
export function noteText(d: RecordData): { title: string; body: string } {
  let title = String(d?.title || ''), body = String(d?.body || ''), m: RegExpExecArray | null;
  if (d?.kind === 'episode') {
    if ((m = /^(\d+) new episodes of ([\s\S]+)$/.exec(title))) title = t('note.newEpisodes', { count: m[1], name: m[2] });
    else if ((m = /^New episode of ([\s\S]+)$/.exec(title))) title = t('note.newEpisode', { name: m[1] });
    if ((m = /^Season (\d+), episode (\d+)$/.exec(body))) body = t('note.seasonEpisode', { season: m[1], episode: m[2] });
  } else if (d?.kind === 'wish') {
    if ((m = /^(\d+) titles from your wishlist are here$/.exec(title))) title = t('note.wishMany', { count: m[1] });
    else if ((m = /^([\s\S]+) is here$/.exec(title))) title = t('note.wishOne', { name: m[1] });
    body = body === 'It was on your wishlist.' ? t('note.wishBody') : body;
  } else if (d?.kind === 'subs') {
    if ((m = /^Subtitles for “([\s\S]+)” are ready$/.exec(title))) title = t('note.subsReady', { name: m[1] });
    else if ((m = /^Subtitles for “([\s\S]+)” couldn’t be made$/.exec(title))) title = t('note.subsFailed', { name: m[1] });
    body = body ? message(body) : '';
  }
  return { title, body };
}
export type Permission = 'unsupported' | 'default' | 'granted' | 'denied';
export function permission(): Permission { return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission as Permission; }
export async function askPermission(): Promise<Permission> {
  if (typeof Notification === 'undefined') return 'unsupported';
  try { await Notification.requestPermission(); } catch { /* Older browsers answer by callback only. */ }
  return permission();
}
export function notify(d: RecordData) {
  if (!d?.title) return;
  const said = noteText(d);
  say(() => noteText(d).title + (said.body ? ' — ' + noteText(d).body : ''), 'note:' + (d.kind || '') + ':' + (d.k || d.title));
  if (!document.hidden || permission() !== 'granted') return;
  const url = location.origin + '/modern' + (d.k ? '#/title/' + encodeURIComponent(d.k) : '');
  const options = { body: said.body, icon: d.i || '/icon-192.png', tag: `${d.kind}:${d.k || ''}`, data: { url } };
  try {
    if (navigator.serviceWorker?.controller) void navigator.serviceWorker.ready.then(reg => reg.showNotification(said.title, options));
    else { const n = new Notification(said.title, options); n.onclick = () => { window.focus(); if (d.k) location.hash = '#/title/' + encodeURIComponent(d.k); n.close(); }; }
  } catch { /* Not allowed here after all. */ }
}
