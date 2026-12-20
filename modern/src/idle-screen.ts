// The idle screen: when nothing has been pressed for a while and nothing plays, big pictures of titles here take the
// screen one after another, with the time — easier on a TV's screen than the same still page. Any key brings the page
// back; OK on a TV opens the title shown.
import { el } from './dom';
import { clock, t } from './i18n';
import { image } from './virtual';
import { isTelevision } from './platform';
import { reducedMotion } from './motion';
import type { Context } from './context';
import type { Item, RecordData } from './types';
const SLIDE = 12000;
/** Minutes before it comes (0: never). Automatic: ten on a TV, never elsewhere. */
export function idleMinutes(prefs: RecordData = {}, tv = isTelevision()) {
  const v = String(prefs.idleScreen ?? '');
  if (v === 'off') return 0;
  if (/^\d+$/.test(v)) return Math.max(1, Math.min(120, Number(v)));
  return tv ? 10 : 0;
}
let handle: { rearm: () => void; close: () => void } | undefined;
/** The idle-screen setting changed, or something started playing. */
export function rearmIdle() { handle?.rearm(); }
export function closeIdle() { handle?.close(); }
export function idleScreen(ctx: () => Context | undefined) {
  if (handle) return handle;
  type Shown = { node: HTMLElement; slide: number; clock: number; current?: Item; moved?: { x: number; y: number } };
  let timer = 0, shown: Shown | undefined, closedAt = 0;
  const busy = () => {
    const c = ctx();
    return !c || document.hidden || !!c.player?.item || !!document.querySelector('dialog[open]') || !document.querySelector('.sidebar') || /^(admin|settings)$/.test(document.body.dataset.page || '');
  };
  const pool = async (c: Context) => {
    const hidden = new Set<string>(c.data.hidden || []);
    const { items } = await c.catalog.query({ type: 'movie,show', sort: 'rating', offset: 0, limit: 120 });
    const fit = items.filter(it => !hidden.has(it.k) && !c.data.progress?.[it.k]?.w);
    for (let i = fit.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [fit[i], fit[j]] = [fit[j], fit[i]]; }
    return fit.slice(0, 60);
  };
  const close = (open = false) => {
    const s = shown; if (!s) return;
    shown = undefined; closedAt = Date.now(); clearTimeout(s.slide); clearInterval(s.clock);
    s.node.classList.remove('on'); setTimeout(() => s.node.remove(), 500);
    if (open && s.current) ctx()?.open(s.current);
  };
  const show = async () => {
    const c = ctx(); if (!c || shown || busy()) return;
    const titles = await pool(c).catch(() => [] as Item[]); if (!titles.length || shown || busy()) return;
    const stage = el('div', { class: 'idle-stage' }), caption = el('div', { class: 'idle-caption' }), time = el('div', { class: 'idle-clock' });
    const node = el('div', { class: 'idle-screen', role: 'dialog', 'aria-label': t('idle.label') }, stage, el('div', { class: 'idle-shade' }), time, caption, el('div', { class: 'idle-hint', content: t(isTelevision() ? 'idle.hintTv' : 'idle.hint') }));
    document.body.append(node);
    const s: Shown = shown = { node, slide: 0, clock: window.setInterval(() => { time.textContent = clock(Date.now()); }, 15000) };
    time.textContent = clock(Date.now());
    let i = 0, tries = 0;
    const next = async () => {
      if (shown !== s) return;
      const it = titles[i++ % titles.length];
      // The light catalogue comes without backdrops: the title's page has it.
      const backdrop = it.bd || (await c.catalog.detail(it.k).then(d => d.bd || '', () => ''));
      const src = image(backdrop || '', 1280);
      if (shown !== s) return;
      if (!src) { if (tries++ < 8) void next(); else s.slide = window.setTimeout(next, SLIDE); return; }
      tries = 0;
      const picture = el('img', { src, alt: '', decoding: 'async' });
      picture.onload = () => {
        if (shown !== s) return;
        const slide = el('div', { class: 'idle-slide' + (reducedMotion() ? '' : ' drift' + (i % 4)) }, picture);
        stage.append(slide); requestAnimationFrame(() => slide.classList.add('on'));
        for (const old of Array.from(stage.children)) if (old !== slide) setTimeout(() => old.remove(), 2200);
        s.current = it;
        caption.classList.remove('on');
        setTimeout(() => { if (shown !== s) return; caption.replaceChildren(el('div', { class: 'idle-kind', content: t(it.t === 'show' ? 'series' : 'movies') }), el('div', { class: 'idle-title', content: it.n }), el('div', { class: 'idle-meta', content: [it.y, (it.gn || []).slice(0, 2).join(' · ')].filter(Boolean).join(' · ') })); caption.classList.add('on'); }, 600);
        s.slide = window.setTimeout(next, SLIDE);
      };
      picture.onerror = () => { void next(); };
    };
    requestAnimationFrame(() => node.classList.add('on'));
    void next();
  };
  const arm = () => {
    clearTimeout(timer);
    const minutes = idleMinutes(ctx()?.data.prefs);
    if (minutes) timer = window.setTimeout(() => { if (busy()) arm(); else void show(); }, minutes * 60000);
  };
  // Anything pressed, moved or touched starts the wait again; with the screen up, it only brings the page back.
  const act = (e: Event) => {
    if (shown) {
      if (e.type === 'pointermove') { const p = e as PointerEvent; if (!shown.moved) { shown.moved = { x: p.clientX, y: p.clientY }; return; } if (Math.abs(p.clientX - shown.moved.x) + Math.abs(p.clientY - shown.moved.y) < 30) return; }
      const ok = e.type === 'keydown' && (e as KeyboardEvent).key === 'Enter' && isTelevision();
      e.preventDefault(); e.stopImmediatePropagation(); close(ok);
    }
    arm();
  };
  for (const type of ['keydown', 'pointerdown', 'pointermove', 'wheel', 'touchstart']) window.addEventListener(type, act, { capture: true, passive: type !== 'keydown' && type !== 'pointerdown' });
  // (The click that closed it mustn't press what was under it.)
  window.addEventListener('click', e => { if (Date.now() - closedAt < 400) { e.preventDefault(); e.stopPropagation(); } }, true);
  setTimeout(arm, 3000);
  return handle = { rearm: arm, close: () => close() };
}
