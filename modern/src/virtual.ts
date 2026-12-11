import { createRoot, onCleanup } from 'solid-js';
import { el, live } from './dom';
import { duration, number } from './i18n';
import type { Item } from './types';
import { mediaFacts } from './media-facts';
import { isLive, programmeFeed, programmeInfo } from './programmes';
import { reducedMotion } from './motion';
import { landscapeArt } from './artwork';
export type Slice = (start: number, length: number) => Promise<Item[]>;
export interface ListOptions { id: string; total: number; slice: Slice; open: (item: Item) => void; horizontal?: boolean; progress?: Record<string, any>; channel?: boolean; wide?: boolean; imageWidth?: number; badge?: (item: Item) => string }
export function image(url: string, width = 342, pageProtocol = typeof location !== 'undefined' ? location.protocol : 'http:') {
  if (!url || !/^(https?:|\/api\/|\/brand-icon|\/icon)/.test(url)) return '';
  if (/image\.tmdb\.org/.test(url)) return url.replace(/^http:/i, 'https:').replace(/\/t\/p\/[^/]+\//, `/t/p/w${[185, 342, 500, 780].find(size => width <= size) || 1280}/`);
  if (pageProtocol === 'https:' && /^http:\/\//i.test(url)) return '/api/img?u=' + encodeURIComponent(url);
  return url;
}
/** A picture that moves on to the next address when one is missing or deleted; `none` runs when all of them failed. */
export function picture(urls: (string | undefined)[], width: number, none: () => void) {
  const left = [...new Set(urls.map(url => image(url || '', width)).filter(Boolean))];
  if (!left.length) { none(); return null; }
  const img = el('img', { alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  img.onerror = () => { const next = left.shift(); if (next) img.src = next; else { img.remove(); none(); } };
  img.src = left.shift()!; return img;
}
export function card(item: Item, index: number, options: ListOptions, programmes?: ReturnType<typeof programmeFeed>) {
  const a = el('button', { type: 'button', class: 'poster' + (options.channel ? ' channel' : options.wide ? ' wide' : ''), 'data-index': index, 'data-focus-id': item.k, onclick: () => options.open(item) });
  const art = el('div', { class: 'poster-art' });
  if (options.wide && !options.channel) landscapeArt(art, item, url => image(url, Math.round((options.imageWidth || 300) * Math.min(window.devicePixelRatio || 1, 2))));
  else { const img = picture([item.i, item.i2], Math.min(342, Math.round((options.imageWidth || 185) * Math.min(window.devicePixelRatio || 1, 2))), () => art.classList.add('missing')); if (img) art.append(img); }
  if (!options.wide || options.channel) art.append(el('span', { class: 'poster-initial', content: item.n.slice(0, 1) }));
  const p = options.progress?.[item.k]; if (!isLive(item) && p?.p && p?.d) { const progress = el('progress', { max: 1, value: p.p / p.d }); art.append(progress); }
  const badge = options.badge?.(item); if (badge) art.append(el('span', { class: 'poster-badge', content: badge }));
  a.setAttribute('aria-label', badge ? `${item.n}, ${badge}` : item.n); a.append(art); if (options.wide && !options.channel) return a;
  const meta = el('div', { class: 'poster-meta' }, el('strong', { content: item.n }), isLive(item) && programmes ? null : mediaFacts(item));
  if (isLive(item) && programmes) meta.append(programmeInfo(item, () => programmes.current(item)));
  a.append(meta); return a;
}
// A list owns a small, replaceable window of cards. Both axes have a bounded DOM and disposed reactive owners.
export function virtualList(options: ListOptions) {
  const programmes = programmeFeed();
  const horizontal = !!options.horizontal;
  const host = el('div', { class: horizontal ? 'horizontal' : 'virtual-grid', 'data-list-id': options.id }) as unknown as HTMLElement & { jump: (i: number) => void; page: (direction: number) => void; cancelFocus: () => void; columns: number; total: number };
  const surface = el('div', { class: 'virtual-surface' }); host.append(surface);
  host.total = options.total; host.columns = 1;
  let mounted: (() => void) | undefined, first = -1, last = -1, ticket = 0, pendingFocus = -1, disposed = false, frame = 0;
  let columns = 1, cellWidth = 188, cellHeight = options.channel ? 160 : 300;
  let slide = 0, pageTarget = 0;
  host.cancelFocus = () => { pendingFocus = -1; };
  const stopSlide = () => { cancelAnimationFrame(slide); slide = 0; host.classList.remove('is-paging'); };
  const rtl = () => document.documentElement.dir === 'rtl';
  function measure() {
    const styles = getComputedStyle(host), desiredWidth = parseFloat(styles.getPropertyValue(options.wide ? '--wide-width' : '--poster-width')) || 190;
    columns = horizontal ? 1 : Math.max(2, Math.floor(host.clientWidth / desiredWidth));
    host.columns = columns;
    cellWidth = horizontal ? desiredWidth : host.clientWidth / columns;
    const bare = options.wide && !options.channel, metaHeight = bare ? 8 : parseFloat(styles.getPropertyValue(options.channel ? '--channel-meta-height' : '--poster-meta-height')) || (options.channel ? 122 : 126);
    cellHeight = (cellWidth - 20) * (options.channel || bare ? 9 / 16 : 3 / 2) + metaHeight;
    if (horizontal) host.parentElement?.classList.toggle('fits', options.total * cellWidth <= host.clientWidth + 18);
    surface.style.width = horizontal ? `${options.total * cellWidth}px` : '100%';
    surface.style.height = horizontal ? `${cellHeight}px` : `${Math.ceil(options.total / columns) * cellHeight}px`;
  }
  async function draw(force = false) {
    if (disposed || !host.isConnected) return;
    const scroll = horizontal ? Math.abs(host.scrollLeft) : Math.max(0, -host.getBoundingClientRect().top);
    const base = Math.floor(scroll / (horizontal ? cellWidth : cellHeight));
    const start = horizontal ? Math.max(0, base - 3) : Math.max(0, base - 2) * columns;
    const count = horizontal ? Math.ceil(host.clientWidth / cellWidth) + 7 : (Math.ceil(window.innerHeight / cellHeight) + 5) * columns;
    const end = Math.min(options.total, start + count);
    if (!force && first === start && last === end) return;
    first = start; last = end; const current = ++ticket;
    const items = await options.slice(start, end - start).catch(() => []);
    if (current !== ticket || disposed) return;
    programmes.watch(items);
    const focused = document.activeElement as HTMLElement;
    const restore = host.contains(focused) ? Number(focused.dataset.index) : -1;
    mounted?.(); surface.replaceChildren();
    mounted = createRoot(dispose => {
      items.forEach((item, offset) => {
        const index = start + offset, a = card(item, index, { ...options, imageWidth: cellWidth }, programmes);
        a.style.width = `${cellWidth - 18}px`;
        a.style.position = 'absolute';
        a.style.insetInlineStart = `${(horizontal ? index : index % columns) * cellWidth}px`;
        a.style.top = `${horizontal ? 0 : Math.floor(index / columns) * cellHeight}px`;
        surface.append(a);
      });
      return dispose;
    });
    const focus = pendingFocus >= 0 ? pendingFocus : restore;
    if (focus >= start && focus < end) { const n = surface.querySelector<HTMLElement>(`[data-index="${focus}"]`); n?.focus({ preventScroll: true }); if (pendingFocus >= 0) n?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); pendingFocus = -1; }
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; void draw(); }); }
  host.jump = index => {
    stopSlide();
    index = Math.max(0, Math.min(options.total - 1, index)); pendingFocus = index;
    const n = surface.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest' }); pendingFocus = -1; return; }
    if (horizontal) host.scrollLeft = (rtl() ? -1 : 1) * Math.max(0, index * cellWidth - cellWidth * 2);
    else window.scrollTo(0, window.scrollY + host.getBoundingClientRect().top + Math.floor(index / columns) * cellHeight - 100);
    void draw(true);
  };
  host.page = direction => {
    const maximum = Math.max(0, host.scrollWidth - host.clientWidth), start = Math.abs(host.scrollLeft);
    const target = Math.max(0, Math.min(maximum, (slide ? pageTarget : start) + direction * Math.max(1, Math.floor(host.clientWidth / cellWidth)) * cellWidth));
    stopSlide(); pageTarget = target;
    if (reducedMotion() || Math.abs(target - start) < 1) { host.scrollLeft = (rtl() ? -1 : 1) * target; schedule(); return; }
    const began = performance.now(); host.classList.add('is-paging');
    const tick = (time: number) => { const p = Math.min(1, (time - began) / 280), eased = 1 - Math.pow(1 - p, 4); host.scrollLeft = (rtl() ? -1 : 1) * (start + (target - start) * eased); schedule(); if (p < 1 && !disposed) slide = requestAnimationFrame(tick); else stopSlide(); };
    slide = requestAnimationFrame(tick);
  };
  const resize = () => { measure(); void draw(true); };
  host.addEventListener('scroll', schedule, { passive: true }); window.addEventListener('scroll', schedule, { passive: true }); window.addEventListener('resize', resize);
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : undefined; observer?.observe(host);
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) host.addEventListener(event, stopSlide, { passive: true });
  queueMicrotask(resize);
  onCleanup(() => { disposed = true; ticket++; stopSlide(); cancelAnimationFrame(frame); mounted?.(); observer?.disconnect(); host.removeEventListener('scroll', schedule); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', resize); });
  return host;
}
