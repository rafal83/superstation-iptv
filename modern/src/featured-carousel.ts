import { createEffect, createRoot, createSignal, getOwner, onCleanup, runWithOwner } from 'solid-js';
import { button, el, live } from './dom';
import { number, onLanguage, locale, t } from './i18n';
import { image } from './virtual';
import { mediaFacts } from './media-facts';
import { compactRatingsFromItem, renderRatingPills } from './ratings';
import { artwork, titleArt } from './artwork';
import { listButton } from './personal-actions';
import { heroPreview } from './hero-preview';
import { reducedMotion } from './motion';
import type { Context } from './context';
import type { Item } from './types';
export function featuredCarousel(ctx: Context, items: Item[]) {
  const owner = getOwner(), [selected, setSelected] = createSignal(0);
  const stage = el('div', { class: 'featured-stage' }), host = el('section', { class: 'featured-carousel', label: 'featured.choose', role: 'region', tabindex: 0, 'data-focus-id': 'featured-carousel', 'aria-describedby': 'featured-status featured-hint' }, stage) as HTMLElement & { step: (direction: number, wrap?: boolean) => boolean };
  let release: (() => void) | undefined, animation: Animation | undefined;
  function show(index: number, direction = 0) {
    const next = (index + items.length) % items.length, item = items[next]; setSelected(next);
    animation?.cancel(); release?.(); stage.replaceChildren();
    runWithOwner(owner, () => { release = createRoot(dispose => {
      let disposed = false; onCleanup(() => { disposed = true; });
      const art = el('div', { class: 'hero-art' }), title = el('h1'), setTitle = titleArt(title, item), plot = el('p', { class: 'hero-plot', content: item.plot || '' });
      const initial = image(item.bd || item.i || '', 1280); if (initial) art.style.backgroundImage = `url(${JSON.stringify(initial)})`;
      setTitle(item.n); let facts = mediaFacts(item, true); const rooted = getOwner();
      const ratingsBar = el('div', { class: 'hero-ratings', hidden: true });
      const syncRatings = (source: Item) => {
        const pills = renderRatingPills(compactRatingsFromItem(source), { interactive: false, compact: true });
        ratingsBar.replaceChildren(...pills);
        ratingsBar.hidden = !pills.length;
      };
      syncRatings(item);
      const hero = el('div', { class: 'hero' }, art, el('div', { class: 'hero-shade' }), el('div', { class: 'hero-body' }, title, facts, ratingsBar, plot,
        el('div', { class: 'actions' }, button('play', () => item.t === 'show' ? ctx.open(item) : ctx.player.play(item), 'play', 'primary'), button('moreInfo', () => ctx.open(item), 'info', 'round'), listButton(ctx, item))));
      stage.append(hero); heroPreview(ctx, hero, item);
      const load = () => { const language = locale(); void ctx.catalog.detail(item.k, ctx.signal).then(d => { if (disposed || language !== locale()) return; setTitle(d.localizedTitle || item.n); runWithOwner(rooted, () => { const next = mediaFacts(d, true); facts.replaceWith(next); facts = next; }); syncRatings(d); plot.textContent = d.plot || ''; const url = image(d.bd || item.bd || d.i || '', 1280); if (url) art.style.backgroundImage = `url(${JSON.stringify(url)})`; }).catch(() => {}); };
      load(); onCleanup(onLanguage(load));
      if (direction && !reducedMotion() && art.animate) { const sign = document.documentElement.dir === 'rtl' ? -direction : direction; animation = art.animate([{ transform: `translateX(${sign * 32}px)`, opacity: .5 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.16,1,.3,1)' }); }
      return dispose;
    }); });
  }
  // A swipe goes round; the remote stops at each end, so Left and Right also lead out of the banner.
  host.step = (direction, wrap = true) => { const next = selected() + direction; if (items.length < 2 || (!wrap && (next < 0 || next >= items.length))) return false; show(next, direction); return true; };
  const pager = el('nav', { class: 'featured-pagination', label: 'featured.choose', 'data-spatial-skip': true });
  const dots = el('div', { class: 'featured-dots' });
  for (const [index, item] of items.entries()) {
    const dot = el('button', { type: 'button', class: 'featured-dot', tabindex: -1, 'data-control': 'featured-' + item.k, onclick: () => { if (index !== selected()) show(index, index > selected() ? 1 : -1); host.focus({ preventScroll: true }); } });
    createEffect(() => { dot.setAttribute('aria-label', t('featured.slide', { n: number(index + 1), title: item.n })); dot.setAttribute('aria-current', String(index === selected())); }); dots.append(dot);
  }
  const status = live(() => `${t('featured.position', { current: number(selected() + 1), total: number(items.length) })} · ${items[selected()].n}`); status.id = 'featured-status'; status.className = 'sr-only'; status.setAttribute('aria-live', 'polite');
  pager.append(dots); pager.hidden = items.length < 2; host.append(pager, status, el('span', { id: 'featured-hint', class: 'sr-only', text: 'featured.instructions' }));
  let touch: { x: number; y: number } | undefined, suppressClickUntil = 0;
  host.addEventListener('pointerdown', event => { touch = event.pointerType === 'touch' && !(event.target as Element).closest('button,a') ? { x: event.clientX, y: event.clientY } : undefined; });
  host.addEventListener('pointerup', event => { if (!touch) return; const dx = event.clientX - touch.x, dy = event.clientY - touch.y; touch = undefined; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { suppressClickUntil = performance.now() + 400; host.step((dx < 0 ? 1 : -1) * (document.documentElement.dir === 'rtl' ? -1 : 1)); } });
  host.addEventListener('pointercancel', () => { touch = undefined; });
  host.addEventListener('click', event => { if (event.isTrusted && performance.now() < suppressClickUntil) { event.preventDefault(); return; } if (event.target === host) ctx.open(items[selected()]); });
  host.addEventListener('keydown', event => { if (event.target === host && event.key === 'Enter') { event.preventDefault(); host.click(); } });
  for (const item of items) void artwork(item.k);
  show(0);
  onCleanup(() => { animation?.cancel(); release?.(); }); return host;
}
