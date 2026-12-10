import { createEffect, createRoot, onCleanup } from 'solid-js';
import { api, key } from './api';
import { el, button, select, live, notifyError } from './dom';
import { clock, date, number, onLanguage, plural, t } from './i18n';
import { guideCells, readGuideFilters, writeGuideFilters } from './guide-model';
import { image } from './virtual';
import type { Context } from './context';
import type { Item, RecordData } from './types';
export function guideScreen(ctx: Context, view: HTMLElement, params: URLSearchParams, openProgramme: (ctx: Context, channel: Item, programme: RecordData) => unknown) {
  const saved = readGuideFilters(ctx.me.id), span = 3 * 3600000, limit = 24;
  let from = Number(params.get('from')) || Math.floor(Date.now() / 1800000) * 1800000, offset = 0, group = saved.group, favourites = saved.favourites, ticket = 0;
  let release: (() => void) | undefined, delayed: ReturnType<typeof setTimeout>;
  const body = el('div', { class: 'guide-viewport' }), count = el('span', { class: 'guide-count', role: 'status' }), dateLabel = el('span', { class: 'guide-date' });
  const previous = button('guide.previousChannels', () => { offset = Math.max(0, offset - limit); return load(); }, 'back', 'icon-button');
  const next = button('guide.nextChannels', () => { offset += limit; return load(); }, 'next', 'icon-button');
  const search = el('input', { class: 'input search-input', type: 'search', label: 'guide.search', placeholder: 'guide.search', value: saved.search });
  const clear = button('search.clear', () => { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); search.focus(); }, 'close', 'icon-button search-clear'); clear.hidden = !search.value;
  search.addEventListener('input', () => { clear.hidden = !search.value; offset = 0; clearTimeout(delayed); delayed = setTimeout(() => { void load().catch(notifyError); }, 180); });
  const categories = select('category', [{ value: '', label: 'allCategories' }], group, value => { group = value; offset = 0; return load(); });
  const onlyFavourites = button('guide.favouritesOnly', () => { favourites = !favourites; offset = 0; return load(); }, 'heart', 'guide-favourites');
  const timeButtons = el('div', { class: 'guide-time-controls' }, button('guide.previousTime', () => { from -= span; return load(); }, 'back', 'icon-button'), button('onNow', () => { from = Math.floor(Date.now() / 1800000) * 1800000; return load(); }, 'live'), button('guide.nextTime', () => { from += span; return load(); }, 'next', 'icon-button'));
  view.append(el('header', { class: 'guide-titlebar' }, el('h1', { text: 'guide' }), dateLabel, timeButtons),
    el('div', { class: 'guide-filters' }, el('div', { class: 'search-field' }, search, clear), categories, onlyFavourites), body,
    el('footer', { class: 'guide-paging' }, count, previous, next));
  async function load() {
    const request = ++ticket, start = from, end = start + span;
    writeGuideFilters(ctx.me.id, { group, search: search.value, favourites });
    onlyFavourites.setAttribute('aria-pressed', String(favourites)); onlyFavourites.classList.toggle('is-selected', favourites);
    body.setAttribute('aria-busy', 'true');
    try {
      const channels = await ctx.catalog.query({ type: 'live', search: search.value, group, keys: favourites ? ctx.personal.read().favs || [] : undefined, offset, limit, sort: 'az' });
      if (request !== ticket || ctx.signal.aborted) return;
      if (group && !channels.groups.includes(group) && ctx.catalog.done) { group = ''; offset = 0; return load(); }
      if (offset >= channels.total && offset) { offset = Math.max(0, Math.floor(Math.max(0, channels.total - 1) / limit) * limit); return load(); }
      const shifts = channels.items.map(channel => (Number(channel.sh) || 0) * 3600000);
      const programmes = channels.items.length ? await api(`/api/epg/range?keys=${key(channels.items.map(channel => channel.k).join(','))}&from=${start - Math.max(0, ...shifts)}&to=${end - Math.min(0, ...shifts)}`, undefined, 'GET', ctx.signal) : {};
      ctx.mount(() => {
        if (request !== ticket) return;
        const selected = document.activeElement as HTMLElement, focus = body.contains(selected) ? selected.dataset.focusId : '', top = body.scrollTop, left = body.scrollLeft;
        release?.(); body.replaceChildren();
        body.classList.toggle('guide-few', channels.items.length <= 3);
        categories.replaceChildren(el('option', { value: '', content: t('allCategories') }), ...channels.groups.map(value => el('option', { value, content: value }))); categories.value = group;
        dateLabel.textContent = date(start, { weekday: 'short', day: 'numeric', month: 'short' });
        count.textContent = plural('guide.channels', channels.total, { n: number(channels.total) }); previous.disabled = offset === 0; next.disabled = offset + limit >= channels.total;
        release = createRoot(dispose => {
          if (!channels.items.length) { body.append(el('div', { class: 'guide-empty-state' }, el('h2', { text: favourites ? 'guide.noFavourites' : 'guide.noChannels' }), el('p', { class: 'muted', text: favourites ? 'guide.favouritesHelp' : 'guide.filterHelp' }))); return dispose; }
          const grid = el('div', { class: 'epg-grid', role: 'table', label: 'guide' }), axis = el('div', { class: 'epg-axis' });
          for (let tick = 0; tick < 6; tick++) { const time = el('span', {}, live(() => clock(start + tick * 1800000))); time.style.insetInlineStart = `${tick / 6 * 100}%`; axis.append(time); }
          grid.append(el('div', { class: 'epg-header', role: 'row' }, el('div', { class: 'epg-channel-heading', text: 'liveTV', role: 'columnheader' }), axis));
          for (const channel of channels.items) {
            const logo = channel.i ? image(channel.i, 185) : '';
            const channelButton = el('button', { type: 'button', class: 'epg-channel', 'data-focus-id': 'guide-channel-' + channel.k, onclick: () => ctx.player.play(channel) },
              logo ? el('img', { src: logo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e: Event) => (e.currentTarget as HTMLElement).remove() }) : null, el('strong', { content: channel.n }));
            const cells = el('div', { class: 'epg-programmes', role: 'cell' });
            const values = guideCells(programmes[channel.k] || [], start, end, (Number(channel.sh) || 0) * 3600000);
            if (!values.length) cells.append(el('span', { class: 'epg-no-programme', text: 'guide.empty' }));
            for (const { programme, left, width } of values) {
              const now = programme.s <= Date.now() && programme.e > Date.now();
              const programmeButton = el('button', { type: 'button', class: 'epg-programme' + (now ? ' now' : ''), 'data-focus-id': `guide-${channel.k}-${programme.s}`, onclick: () => openProgramme(ctx, channel, programme) },
                live(() => `${clock(programme.s)} – ${clock(programme.e)}`), el('strong', { content: programme.t || channel.n }));
              programmeButton.style.insetInlineStart = `${left}%`; programmeButton.style.width = `${width}%`;
              createEffect(() => programmeButton.setAttribute('aria-label', t('guide.programmeLabel', { channel: channel.n, title: programme.t || channel.n, start: clock(programme.s), end: clock(programme.e) })));
              cells.append(programmeButton);
            }
            const now = Date.now(); if (now >= start && now < end) { const line = el('span', { class: 'epg-now-line', 'aria-hidden': true }); line.style.insetInlineStart = `${(now - start) / span * 100}%`; cells.append(line); }
            grid.append(el('div', { class: 'epg-row', role: 'row' }, el('div', { class: 'epg-channel-cell', role: 'cell' }, channelButton), cells));
          }
          body.append(grid); return dispose;
        });
        body.scrollTop = top; body.scrollLeft = left;
        if (focus) { const replacement = Array.from(body.querySelectorAll<HTMLElement>('[data-focus-id]')).find(node => node.dataset.focusId === focus); (replacement || body.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true }); }
      });
    } finally { if (request === ticket) body.removeAttribute('aria-busy'); }
  }
  let lastFavourites = JSON.stringify(ctx.personal.read().favs || []);
  createEffect(() => { const next = JSON.stringify(ctx.personal.read().favs || []); if (next !== lastFavourites) { lastFavourites = next; if (favourites) void load().catch(notifyError); } });
  const timer = setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open],.player')) void load().catch(() => {}); }, 60000);
  const offLanguage = onLanguage(() => { void load().catch(notifyError); });
  const offCatalog = ctx.catalog.onLoad(() => { clearTimeout(delayed); delayed = setTimeout(() => { void load().catch(notifyError); }, 200); });
  onCleanup(() => { ticket++; release?.(); clearTimeout(delayed); clearInterval(timer); offLanguage(); offCatalog(); });
  return load();
}
