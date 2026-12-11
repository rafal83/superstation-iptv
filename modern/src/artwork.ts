import { api, key, LRU } from './api';
import { locale, t } from './i18n';
import { el, live } from './dom';
import type { Item } from './types';
/** A title's own lettering (logo), and a landscape picture that already carries it (wide). Either may be ''. */
export interface Artwork { wide: string; logo: string }
export const NO_ARTWORK: Artwork = { wide: '', logo: '' };
type Waiting = { k: string; language: string; tries: number; done: (art: Artwork) => void; answer: Promise<Artwork> };
const known = new LRU<string, Artwork>(1200), waiting = new Map<string, Waiting>();
let queue: Waiting[] = [], timer: ReturnType<typeof setTimeout> | undefined;
const identity = (k: string) => locale() + ':' + k;
/** Already here: a redrawn list shows the same picture at once, without a flash. */
export const knownArtwork = (k: string) => known.get(identity(k));
/** One request for everything asked for in the same moment; a slow title is asked for again, never waited for. */
export function artwork(k: string): Promise<Artwork> {
  const id = identity(k), have = known.get(id); if (have) return Promise.resolve(have);
  const asked = waiting.get(id); if (asked) return asked.answer;
  let done!: (art: Artwork) => void; const answer = new Promise<Artwork>(resolve => { done = resolve; });
  const entry = { k, language: locale(), tries: 0, done, answer }; waiting.set(id, entry); queue.push(entry);
  timer ||= setTimeout(flush, 40);
  return answer;
}
function settle(entry: Waiting, art: Artwork, keep: boolean) { const id = entry.language + ':' + entry.k; waiting.delete(id); if (keep) known.set(id, art); entry.done(art); }
function flush() {
  timer = undefined;
  const language = queue[0]?.language, batch = queue.filter(x => x.language === language).slice(0, 24);
  queue = queue.filter(x => !batch.includes(x)); if (queue.length) timer = setTimeout(flush, 0);
  if (!batch.length) return;
  void api<{ items: Record<string, Artwork>; pending: string[] }>(`/api/modern/artwork?k=${key(batch.map(x => x.k).join(','))}&locale=${key(language)}`).then(({ items, pending }) => {
    const later = new Set(pending);
    for (const entry of batch) {
      if (!later.has(entry.k)) settle(entry, items[entry.k] || NO_ARTWORK, true);
      else if (++entry.tries >= 4) settle(entry, NO_ARTWORK, false);
      else setTimeout(() => { queue.push(entry); timer ||= setTimeout(flush, 40); }, 1500);
    }
  }).catch(() => { for (const entry of batch) settle(entry, NO_ARTWORK, false); });
}
/** Some lettering is drawn in black for white paper: on this dark ground it is shown in white instead. */
function lettering(src: string, ready: (img: HTMLImageElement) => void) {
  const img = el('img', { alt: '', crossorigin: 'anonymous', referrerpolicy: 'no-referrer' });
  img.onerror = () => { if (img.hasAttribute('crossorigin')) { img.removeAttribute('crossorigin'); img.src = src; } };
  img.onload = () => {
    if (img.naturalWidth < 40) return;
    try {
      const canvas = el('canvas'); canvas.width = 48; canvas.height = 24; const pen = canvas.getContext('2d')!; pen.drawImage(img, 0, 0, 48, 24);
      const px = pen.getImageData(0, 0, 48, 24).data; let light = 0, ink = 0;
      for (let i = 0; i < px.length; i += 4) { const a = px[i + 3] / 255; ink += a; light += a * (.2126 * px[i] + .7152 * px[i + 1] + .0722 * px[i + 2]); }
      if (ink && light / ink < 46) img.classList.add('inked');
    } catch { /* A picture host without CORS keeps its own colours. */ }
    ready(img);
  };
  img.src = src;
}
/** A heading in the title's own lettering once it has loaded; the words stay for assistive technology and as the fallback. */
export function titleArt(heading: HTMLElement, item: Item) {
  let ticket = 0;
  return (name: string) => {
    const current = ++ticket; heading.classList.remove('has-logo'); heading.textContent = name;
    if (item.t !== 'movie' && item.t !== 'show') return;
    void artwork(item.k).then(({ logo }) => {
      if (!logo || current !== ticket) return;
      lettering(logo, img => { if (current !== ticket) return; img.alt = name; img.classList.add('title-logo'); heading.replaceChildren(img); heading.classList.add('has-logo'); });
    });
  };
}
/** Fills a 16:9 card: the picture that carries its title, else the backdrop with the title's lettering (or words) on it. */
export function landscapeArt(host: HTMLElement, item: Item, image: (url: string) => string) {
  const own = [...new Set([item.bd, item.i, item.i2].map(url => image(url || '')).filter(Boolean))];
  const name = item.t === 'episode' ? item.n.replace(/ S\d+E\d+.*$/, '') : item.n;
  let shown: Artwork | undefined;
  const picture = (src: string, failed: () => void) => { const img = el('img', { class: 'poster-picture', alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }); img.onerror = () => { if (img.parentNode !== host) return; img.remove(); failed(); }; img.src = src; return img; };
  const show = (art: Artwork) => {
    if (shown && shown.wide === art.wide && shown.logo === art.logo) return; shown = art;
    for (const old of Array.from(host.querySelectorAll('.poster-picture,.poster-name'))) old.remove();
    const wide = image(art.wide), nodes: HTMLElement[] = [];
    if (wide) nodes.push(picture(wide, () => show({ wide: '', logo: art.logo })));
    else {
      // The title's own pictures, one after the other: a provider's may be gone.
      const next = (index: number): HTMLElement | undefined => own[index] ? picture(own[index], () => { const other = next(index + 1); if (other) host.prepend(other); }) : undefined;
      const first = next(0); if (first) nodes.push(first);
      const label = el('span', { class: 'poster-name', content: name });
      if (art.logo) lettering(image(art.logo), logo => label.replaceChildren(logo));
      nodes.push(label);
    }
    host.classList.toggle('titled', !!wide); host.prepend(...nodes);
  };
  if (item.t === 'episode' && item.s && item.e) { const label = live(() => t('episode.short', { s: item.s!, n: item.e! })); label.className = 'poster-episode'; host.append(label); }
  const have = knownArtwork(item.k); if (have) { show(have); return; }
  // The plain picture stands in when the lettering takes its time.
  const late = setTimeout(() => { if (!shown) show(NO_ARTWORK); }, 900);
  void artwork(item.k).then(art => { clearTimeout(late); show(art); });
}
