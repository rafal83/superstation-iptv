import { createEffect, createSignal, onCleanup } from 'solid-js';
import { api, key } from './api';
import { el, live } from './dom';
import { clock, duration, number, t } from './i18n';
import type { Item, RecordData } from './types';
export const isLive = (item: Item) => item.t === 'live' || item.t === 'radio';
export function programmeAt(programmes: RecordData[], channel: Item, now: number): (RecordData & { s: number; e: number; fraction: number; remaining: number }) | undefined {
  const shift = (Number(channel.sh) || 0) * 3600000;
  const p = programmes.find(p => Number(p.s) + shift <= now && Number(p.e) + shift > now);
  if (!p || !(p.e > p.s)) return undefined;
  const s = Number(p.s) + shift, e = Number(p.e) + shift;
  return { ...p, s, e, fraction: Math.max(0, Math.min(1, (now - s) / (e - s))), remaining: Math.max(0, (e - now) / 1000) };
}
// One timer and one bounded request per mounted virtual list, never a request per card.
export function programmeFeed(signal?: AbortSignal) {
  const [data, setData] = createSignal<RecordData>({}), [now, setNow] = createSignal(Date.now());
  let channels: Item[] = [], refresh: ReturnType<typeof setInterval> | undefined, clockTimer: ReturnType<typeof setInterval> | undefined;
  let delay: ReturnType<typeof setTimeout>, generation = 0, signature = '', stopped = false, request: AbortController | undefined;
  const abort = new AbortController(); signal?.addEventListener('abort', () => abort.abort(), { once: true });
  abort.signal.addEventListener('abort', () => request?.abort(), { once: true });
  async function load() {
    if (stopped || abort.signal.aborted || !channels.length || document.hidden) return;
    request?.abort(); request = new AbortController();
    const ticket = ++generation, time = Date.now();
    try { const result = await api(`/api/epg/range?keys=${key(channels.map(c => c.k).join(','))}&from=${time - 86400000}&to=${time + 86400000}`, undefined, 'GET', request.signal); if (!stopped && ticket === generation) { setData(result); setNow(Date.now()); } } catch { /* Missing or offline EPG keeps the explicit unavailable state. */ }
  }
  const watch = (items: Item[]) => {
    channels = items.filter(isLive).slice(0, 100); const next = channels.map(c => c.k).join(',');
    if (next === signature) return; signature = next; generation++; clearTimeout(delay); request?.abort(); setData(old => Object.fromEntries(channels.filter(c => old[c.k]).map(c => [c.k, old[c.k]])));
    if (!channels.length) return;
    delay = setTimeout(() => { void load(); }, 120);
    clockTimer ||= setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 15000);
    refresh ||= setInterval(() => { void load(); }, 300000);
  };
  const visible = () => { if (!document.hidden) { setNow(Date.now()); void load(); } }; document.addEventListener('visibilitychange', visible);
  onCleanup(() => { stopped = true; abort.abort(); clearTimeout(delay); clearInterval(refresh); clearInterval(clockTimer); document.removeEventListener('visibilitychange', visible); });
  return { watch, current: (channel: Item) => programmeAt(data()[channel.k] || [], channel, now()) };
}
export function programmeInfo(channel: Item, current: () => ReturnType<typeof programmeAt>) {
  const progress = el('progress', { class: 'programme-progress', max: 1 });
  const host = el('div', { class: 'programme-info' }, live(() => current()?.t || t('guide.empty'), 'strong'),
    live(() => { const p = current(); return p ? `${clock(p.s)} – ${clock(p.e)} · ${duration((p.e - p.s) / 1000)}` : ''; }), progress);
  createEffect(() => { const p = current(); progress.hidden = !p; progress.value = p?.fraction || 0; progress.setAttribute('aria-label', t('programme.progress', { title: p?.t || channel.n })); progress.setAttribute('aria-valuetext', p ? t('programme.remaining', { time: duration(p.remaining) }) : ''); });
  return host;
}
