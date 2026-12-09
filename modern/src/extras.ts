import { onCleanup } from 'solid-js';
import { api, key } from './api';
import { el, button, field, prompt, select, modal, notifyError, notice, live } from './dom';
import { t, date, number } from './i18n';
import { Player } from './player';
import type { Context } from './context';
import type { Item } from './types';
export function multiview(ctx: Context, view: HTMLElement) {
  view.replaceChildren(el('header', { class: 'page-heading' }, el('h1', { text: 'multiview' })), el('p', { class: 'muted', text: 'multiview.help' }));
  const grid = el('div', { class: 'multiview' }); view.append(grid); const players: Player[] = [];
  const presence = () => { void api('/api/presence', { conn: ctx.player.conn, playing: null, multi: players.filter(p => p.item).map(p => ({ k: p.item!.k, n: p.item!.n })) }).catch(() => {}); };
  const add = () => {
    const tile = el('section', { class: 'multiview-tile' }), actions = el('div', { class: 'tile-actions' }), host = el('div', { class: 'tile-host' });
    const player = new Player(() => ctx.data.prefs, () => ctx.data.progress, host, () => ctx.settings); players.push(player); player.conn = ctx.player.conn; player.onPresence = presence;
    actions.append(button('multiview.choose', () => channelPicker(ctx, async item => { await player.play(item); if (player.video) player.video.muted = players.indexOf(player) > 0; presence(); }), 'live'), button('multiview.audio', () => { for (const other of players) if (other.video) other.video.muted = other !== player; }, 'volume'));
    tile.append(actions, host); grid.append(tile);
  };
  for (let i = 0; i < 4; i++) add();
  onCleanup(() => { for (const p of players) void p.destroy(); void api('/api/presence', { conn: ctx.player.conn, multi: [] }).catch(() => {}); });
}
function channelPicker(ctx: Context, choose: (item: Item) => Promise<void>) { return modal('multiview.choose', (body, close) => {
  const search = el('input', { class: 'input', type: 'search', label: 'search', placeholder: 'search.placeholder' }), list = el('div'); body.append(search, list); let ticket = 0;
  const load = async () => { const current = ++ticket, data = await ctx.catalog.query({ type: 'live,radio', search: search.value, limit: 50 }); if (current !== ticket || !body.isConnected) return; list.replaceChildren(...data.items.map(item => el('button', { type: 'button', class: 'button block', content: item.n, onclick: () => { close(); void choose(item).catch(notifyError); } }))); };
  search.addEventListener('input', () => { void load().catch(notifyError); }); queueMicrotask(() => { void load().catch(notifyError); });
}); }
export async function sports(ctx: Context, view: HTMLElement) {
  const data = await api('/api/follow', undefined, 'GET', ctx.signal);
  ctx.mount(() => {
    view.replaceChildren(el('header', { class: 'page-heading' }, el('h1', { text: 'sports' })));
    const search = el('input', { class: 'input', label: 'search', placeholder: 'sports.search' }), list = el('div'); view.append(search, list);
    const run = async () => { const result = await api<any>(`/api/follow/suggest?q=${key(search.value)}`, undefined, 'GET', ctx.signal); ctx.mount(() => { list.replaceChildren(); for (const x of Array.isArray(result) ? result : result.teams || result.list || []) list.append(el('div', { class: 'panel list-entry' }, el('h3', { content: typeof x === 'string' ? x : x.name || x.n }), button('follow', () => api('/api/follow/toggle', { n: typeof x === 'string' ? x : x.name || x.n, kind: x.kind === 'comp' ? 'comp' : 'team', on: true }).then(() => notice('saved')), 'star'))); }); };
    search.addEventListener('change', () => { void run().catch(notifyError); });
    for (const kind of ['teams', 'comps']) for (const x of data[kind] || []) list.append(el('div', { class: 'panel list-entry' }, el('h3', { content: x }), button('unfollow', () => api('/api/follow/toggle', { n: x, kind: kind === 'teams' ? 'team' : 'comp', on: false }).then(ctx.refresh))));
    view.append(button('sports.addTeam', async () => { const n = await prompt('sports.teamName'); if (n) await api('/api/follow/toggle', { n, kind: 'team', on: true }).then(ctx.refresh); }), button('sports.addCompetition', async () => { const n = await prompt('sports.competitionName'); if (n) await api('/api/follow/toggle', { n, kind: 'comp', on: true }).then(ctx.refresh); }));
  });
}
const CACHE = 'superstation-modern-downloads-v1', INDEX = '/modern/offline-index.json';
type Saved = { item: Item; url: string; at: number };
async function saved(): Promise<Saved[]> { const c = await caches.open(CACHE), res = await c.match(INDEX); return res ? res.json() : []; }
export async function saveDownload(item: Item) {
  const response = await fetch(`/api/download/${key(item.k)}`, { credentials: 'same-origin', headers: { 'X-App': '1' } });
  if (!response.ok) throw new Error((await response.json()).error);
  const cache = await caches.open(CACHE), url = '/modern/offline/' + key(item.k);
  await cache.put(url, response); const list = (await saved()).filter(x => x.item.k !== item.k); list.unshift({ item, url, at: Date.now() }); await cache.put(INDEX, new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } })); notice('download.saved');
}
export async function downloads(ctx: Pick<Context, 'mount' | 'refresh'>, view: HTMLElement) {
  const list = await saved(); ctx.mount(() => { view.replaceChildren(el('header', { class: 'page-heading' }, el('h1', { text: 'downloads' })), el('p', { class: 'muted', text: 'downloads.help' }));
    for (const d of list) view.append(el('article', { class: 'panel list-entry' }, el('div', {}, el('h2', { content: d.item.n }), live(() => date(d.at))), button('play', async () => { const c = await caches.open(CACHE), response = await c.match(d.url); if (!response) return; const url = URL.createObjectURL(await response.blob()); await modal('player', (body, close) => { const video = el('video', { src: url, controls: true, autoplay: true, class: 'offline-video' }); body.append(video); video.onended = close; }).finally(() => URL.revokeObjectURL(url)); }, 'play'), button('delete', async () => { const c = await caches.open(CACHE); await c.delete(d.url); await c.put(INDEX, new Response(JSON.stringify(list.filter(x => x.item.k !== d.item.k)))); ctx.refresh(); })));
    if (!list.length) view.append(el('div', { class: 'empty', text: 'empty' }));
  });
}
