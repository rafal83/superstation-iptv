import { createRoot, onCleanup } from 'solid-js';
import { el, icon, live, modal, notifyError } from './dom';
import { t } from './i18n';
import { picture } from './virtual';
import { programmeFeed } from './programmes';
import { readBrowseState } from './browse-state';
import { readGuideFilters } from './guide-model';
import type { Context } from './context';
import type { Item, RecordData } from './types';
/** The channels around the one playing, read a few at a time: a provider may have thousands. */
export interface Channels { total: number; locate: (k: string) => Promise<number>; slice: (offset: number, limit: number) => Promise<Item[]> }
export const around = (index: number, step: number, total: number) => total > 0 ? ((index + step) % total + total) % total : 0;
/** Which lists to look in, best first: the one on screen as it is filtered, the channel's own category, then everything. */
export function channelLists(page: string, item: Item, live: RecordData, guide: RecordData, favourites: string[]): RecordData[] {
  const own = { type: item.t, group: item.g || '', sort: live.sort }, all = { type: item.t, sort: live.sort };
  const shown = { type: item.t, group: live.group, search: live.search, sort: live.sort, keys: live.favourites ? favourites : undefined };
  if (page === 'guide') return [{ type: item.t, group: guide.group, search: guide.search, sort: 'az', keys: guide.favourites ? favourites : undefined }, own, all];
  // A channel's page is also opened from Home: the Live TV filters only count there when there are some.
  if (page === 'live' || page === 'radio' || (page === 'channel' && (live.group || live.search || live.favourites))) return [shown, own, all];
  return [own, all];
}
export async function channelsAround(ctx: Context, item: Item, route: string): Promise<Channels | undefined> {
  const page = route.replace(/^#\/?/, '').split(/[/?]/)[0];
  const lists = channelLists(page, item, readBrowseState(ctx.me.id, item.t === 'radio' ? 'radio' : 'live'), readGuideFilters(ctx.me.id), ctx.personal.read().favs || []);
  for (const list of lists) {
    // Channels behind a PIN are chosen on purpose, never met on the way to another one.
    const query = { ...list, unlocked: item.k }, found = await ctx.catalog.query({ ...query, at: item.k, limit: 1 });
    if (found.index >= 0 && found.total > 1) return { total: found.total, locate: k => ctx.catalog.query({ ...query, at: k, limit: 1 }).then(r => r.index), slice: (offset, limit) => ctx.catalog.query({ ...query, offset, limit }).then(r => r.items) };
  }
  return undefined;
}
const BEFORE = 30, WINDOW = 70, EDGE = 10;
/** The channel list over the picture, opened on the channel being watched. Only a window of it is on the page. */
export function channelPanel(channels: Channels, current: Item, choose: (item: Item) => void) {
  return modal('channels', (body, close) => {
    const dialog = body.closest('dialog')!; dialog.classList.add('channel-panel');
    const list = el('div', { class: 'channel-list' }); body.append(list);
    let start = 0, end = 0, drawing = false, alive = true, release: (() => void) | undefined;
    onCleanup(() => { alive = false; release?.(); });
    async function draw(center: number) {
      if (drawing) return; drawing = true;
      try {
        const from = Math.max(0, Math.min(center - BEFORE, channels.total - WINDOW)), items = await channels.slice(from, WINDOW); if (!alive) return;
        // The remote may have moved on while these were read.
        const focused = list.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined, place = focused?.dataset.position ?? center, top = focused?.getBoundingClientRect().top;
        release?.(); start = from; end = from + items.length;
        release = createRoot(dispose => {
          const feed = programmeFeed(); feed.watch(items);
          list.replaceChildren(...items.map((item, i) => {
            const art = el('span', { class: 'channel-entry-art' }), logo = picture([item.i, item.i2], 185, () => art.append(icon('live'))); if (logo) art.append(logo);
            const playing = item.k === current.k;
            const entry = el('button', { type: 'button', class: 'channel-entry' + (playing ? ' playing' : ''), 'data-position': from + i, onclick: () => { close(); if (!playing) choose(item); } },
              art, el('span', { class: 'channel-entry-text' }, el('strong', { content: item.n }), live(() => feed.current(item)?.t || t('guide.empty'))));
            if (playing) entry.setAttribute('aria-current', 'true');
            return entry;
          }));
          return dispose;
        });
        const target = list.querySelector<HTMLElement>(`[data-position="${place}"]`); if (!target) return;
        target.focus({ preventScroll: true });
        // Redrawn while moving, the list stays where it was under the eye; opened, it shows what is around the channel.
        if (top === undefined) target.scrollIntoView({ block: 'center' }); else dialog.scrollTop += target.getBoundingClientRect().top - top;
      } finally { drawing = false; }
    }
    list.addEventListener('focusin', e => {
      const position = Number((e.target as HTMLElement).dataset.position); if (!Number.isFinite(position)) return;
      if ((position - start < EDGE && start > 0) || (end - position <= EDGE && end < channels.total)) void draw(position).catch(notifyError);
    });
    void channels.locate(current.k).then(index => draw(Math.max(0, index))).catch(notifyError);
  });
}
