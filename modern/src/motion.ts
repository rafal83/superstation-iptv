import type { Item } from './types';
let origin: { k: string; rect: DOMRect; src: string } | undefined;
const running = new Set<Animation>();
const ghosts = new Set<HTMLElement>();
const touchSafari = typeof CSS !== 'undefined' && !!CSS.supports?.('-webkit-touch-callout', 'none');
export function reducedMotion() { return document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
function play(node: HTMLElement, frames: Keyframe[], duration: number, done?: () => void) {
  if (reducedMotion() || !node.animate) { done?.(); return; }
  const animation = node.animate(frames, { duration, easing: 'cubic-bezier(.16,1,.3,1)' }); running.add(animation);
  const finish = () => { running.delete(animation); done?.(); }; animation.onfinish = finish; animation.oncancel = finish;
}
export function capturePoster(item: Item) {
  origin = undefined; if (reducedMotion()) return;
  const selected = document.activeElement as HTMLElement, card = selected?.closest('.poster');
  if (card?.getAttribute('data-focus-id') !== item.k) return;
  const art = card.querySelector<HTMLElement>('.poster-art'), img = art?.querySelector('img');
  if (art && img?.complete) origin = { k: item.k, rect: art.getBoundingClientRect(), src: img.currentSrc || img.src };
}
export function cancelMotion() { for (const animation of [...running]) animation.cancel(); for (const ghost of ghosts) ghost.remove(); ghosts.clear(); }
export function presentView(view: HTMLElement, detail: boolean, backwards: boolean) {
  if (reducedMotion()) { origin = undefined; return; }
  const source = origin; origin = undefined;
  if (detail && source) {
    const artwork = view.querySelector<HTMLElement>('.detail-art'), target = artwork?.getBoundingClientRect();
    if (artwork && target?.width && target.height) {
      const ghost = document.createElement('img'); ghost.src = source.src; ghost.alt = ''; ghost.setAttribute('aria-hidden', 'true'); ghost.className = 'poster-transition';
      const left = source.rect.left - target.left, top = source.rect.top - target.top;
      const scale = Math.max(target.width / source.rect.width, target.height / source.rect.height);
      const x = (target.width - source.rect.width * scale) / 2 - left, y = (target.height - source.rect.height * scale) / 2 - top;
      Object.assign(ghost.style, { left: `${left}px`, top: `${top}px`, width: `${source.rect.width}px`, height: `${source.rect.height}px` });
      artwork.append(ghost); ghosts.add(ghost);
      play(ghost, [{ transform: 'none', opacity: .9 }, { transform: `translate(${x}px,${y}px) scale(${scale})`, opacity: 0 }], 260, () => { ghost.remove(); ghosts.delete(ghost); });
      return;
    }
  }
  // Safari on iPhone and iPad rescales the whole page when content passes its edge, even for 180ms: the slide would
  // read as a zoom on every change of page. There the view rises a little instead (below the fold changes nothing).
  if (touchSafari) { play(view, [{ opacity: .9, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 180); return; }
  const direction = document.documentElement.dir === 'rtl' ? -1 : 1;
  play(view, [{ opacity: .9, transform: `translateX(${(backwards ? -14 : 14) * direction}px)` }, { opacity: 1, transform: 'none' }], 180);
}
