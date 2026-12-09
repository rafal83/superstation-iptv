import { createEffect, createRoot, createSignal, getOwner, onCleanup, runWithOwner } from 'solid-js';
import { button, el, live } from './dom';
import { number, onLanguage, locale, t } from './i18n';
import { image } from './virtual';
import { mediaFacts } from './media-facts';
import { listButton } from './personal-actions';
import { heroPreview } from './hero-preview';
import { reducedMotion } from './motion';
import type { Context } from './context';
import type { Item } from './types';
export function featuredCarousel(ctx: Context, items: Item[]) {
  const owner = getOwner(), [selected, setSelected] = createSignal(0);
  const stage = el('div', { class: 'featured-stage' }), host = el('section', { class: 'featured-carousel', label: 'featured.choose' }, stage);
  let release: (() => void) | undefined, animation: Animation | undefined;
  function show(index: number, direction = 0) {
    const next = (index + items.length) % items.length, item = items[next]; setSelected(next);
    animation?.cancel(); release?.(); stage.replaceChildren();
    runWithOwner(owner, () => { release = createRoot(dispose => {
      let disposed = false; onCleanup(() => { disposed = true; });
      const art = el('div', { class: 'hero-art' }), title = el('h1', { content: item.n }), plot = el('p', { class: 'hero-plot', content: item.plot || '' });
      const initial = image(item.bd || item.i || '', 1280); if (initial) art.style.backgroundImage = `url(${JSON.stringify(initial)})`;
      const hero = el('div', { class: 'hero' }, art, el('div', { class: 'hero-shade' }), el('div', { class: 'hero-body' }, title, mediaFacts(item), plot,
        el('div', { class: 'actions' }, button('play', () => item.t === 'show' ? ctx.open(item) : ctx.player.play(item), 'play', 'primary'), button('moreInfo', () => ctx.open(item), 'info', 'glass'), listButton(ctx, item))));
      stage.append(hero); heroPreview(ctx, hero, item);
      const load = () => { const language = locale(); void ctx.catalog.detail(item.k, ctx.signal).then(d => { if (disposed || language !== locale()) return; title.textContent = d.localizedTitle || item.n; plot.textContent = d.plot || ''; const url = image(d.bd || item.bd || d.i || '', 1280); if (url) art.style.backgroundImage = `url(${JSON.stringify(url)})`; }).catch(() => {}); };
      load(); onCleanup(onLanguage(load));
      if (direction && !reducedMotion() && art.animate) { const sign = document.documentElement.dir === 'rtl' ? -direction : direction; animation = art.animate([{ transform: `translateX(${sign * 32}px)`, opacity: .5 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.16,1,.3,1)' }); }
      return dispose;
    }); });
  }
  const pager = el('nav', { class: 'featured-pagination', label: 'featured.choose' }, button('previous', () => show(selected() - 1, -1), 'back', 'icon-button'), live(() => t('featured.position', { current: number(selected() + 1), total: number(items.length) })), button('next', () => show(selected() + 1, 1), 'next', 'icon-button'));
  const dots = el('div', { class: 'featured-dots' });
  for (const [index, item] of items.entries()) {
    const dot = el('button', { type: 'button', class: 'featured-dot', 'data-control': 'featured-' + item.k, onclick: () => { if (index !== selected()) show(index, index > selected() ? 1 : -1); } });
    createEffect(() => { dot.setAttribute('aria-label', t('featured.slide', { n: number(index + 1), title: item.n })); dot.setAttribute('aria-current', String(index === selected())); }); dots.append(dot);
  }
  pager.append(dots); pager.hidden = items.length < 2; host.append(pager); show(0);
  onCleanup(() => { animation?.cancel(); release?.(); }); return host;
}
