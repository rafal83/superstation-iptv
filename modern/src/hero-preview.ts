import { createEffect, createSignal, onCleanup } from 'solid-js';
import { api, key } from './api';
import { button, el, icon, live } from './dom';
import { locale, onLanguage, t } from './i18n';
import type { Context } from './context';
import type { Item } from './types';
let youtube: Promise<any> | undefined;
function youtubeAPI() {
  const global = window as any; if (global.YT?.Player) return Promise.resolve(global.YT);
  if (!youtube) youtube = new Promise((resolve, reject) => {
    const script = el('script', { src: 'https://www.youtube.com/iframe_api', async: true });
    const previous = global.onYouTubeIframeAPIReady;
    const fail = () => { clearTimeout(timeout); script.remove(); global.onYouTubeIframeAPIReady = previous; youtube = undefined; reject(new Error('trailer')); };
    const timeout = setTimeout(fail, 12000);
    global.onYouTubeIframeAPIReady = () => { clearTimeout(timeout); previous?.(); resolve(global.YT); };
    script.onerror = fail; document.head.append(script);
  });
  return youtube;
}
// Only the featured title gets a player. It is muted, delayed, and paused outside its visible scene.
export function heroPreview(ctx: Context, hero: HTMLElement, featured: Item) {
  if (ctx.settings.off?.trailers) return;
  const [playing, setPlaying] = createSignal(false), [muted, setMuted] = createSignal(true);
  let player: any, id = '', wanted = false, manual = false, visible = true, stopped = false, busy = false, version = 0;
  let ready = false, userPaused = false, autoTimer: ReturnType<typeof setTimeout>, loadTimer: ReturnType<typeof setTimeout>;
  const layer = el('div', { class: 'hero-preview', 'aria-hidden': 'true' });
  const toggle = button('hero.preview.play', () => { manual = true; userPaused = wanted; wanted = !wanted; sync(); }, undefined, 'icon-button');
  const sound = button('hero.preview.unmute', () => { setMuted(!muted()); if (muted()) player?.mute(); else player?.unMute(); }, 'volume', 'icon-button');
  const controls = el('div', { class: 'hero-preview-controls', hidden: true }, toggle, sound);
  hero.prepend(layer); hero.append(controls);
  const blocked = () => document.hidden || !visible || !!document.querySelector('#playback .player,dialog[open]') || document.body.classList.contains('sidebar-open');
  const automatic = () => { const prefs = ctx.personal.read().prefs || {}; return !prefs.reduceMotion && !prefs.dataSaver && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; };
  const destroy = () => { version++; clearTimeout(loadTimer); ready = false; busy = false; player?.destroy(); player = undefined; layer.replaceChildren(); setPlaying(false); hero.classList.remove('preview-playing'); };
  const failure = () => { wanted = false; destroy(); };
  async function start() {
    if (busy || player || !id || stopped) return; busy = true; const ticket = ++version;
    try {
      const YT = await youtubeAPI(); if (stopped || ticket !== version || blocked() || !wanted) { busy = false; return; }
      const frame = el('iframe', { class: 'hero-preview-frame', title: t('hero.preview.title'), tabindex: '-1', 'aria-hidden': 'true', allow: 'autoplay; encrypted-media', referrerpolicy: 'strict-origin-when-cross-origin' });
      const params = new URLSearchParams({ enablejsapi: '1', origin: location.origin, autoplay: '1', mute: '1', controls: '0', playsinline: '1', rel: '0', disablekb: '1', hl: locale() });
      frame.src = `https://www.youtube-nocookie.com/embed/${id}?${params}`; layer.append(frame);
      player = new YT.Player(frame, { events: {
        onReady: () => { if (stopped || ticket !== version) return; busy = false; ready = true; player.mute(); setMuted(true); sync(); },
        onStateChange: (event: any) => { if (stopped || ticket !== version) return; const active = event.data === 1 && wanted && !blocked(); setPlaying(active); hero.classList.toggle('preview-playing', active); if (active) clearTimeout(loadTimer); if (event.data === 0) { wanted = false; userPaused = true; sync(); } },
        onAutoplayBlocked: () => { if (!stopped && ticket === version) failure(); }, onError: () => { if (!stopped && ticket === version) failure(); },
      } });
      loadTimer = setTimeout(() => { if (!playing()) failure(); }, 15000);
    } catch { if (ticket === version) failure(); }
  }
  function sync() {
    if (stopped) return;
    if (!wanted || blocked()) { if (ready) { player.pauseVideo(); if (blocked()) { player.mute(); setMuted(true); } } setPlaying(false); hero.classList.remove('preview-playing'); return; }
    if (ready) player.playVideo(); else void start();
  }
  function schedule() { clearTimeout(autoTimer); if (id && automatic() && !userPaused) autoTimer = setTimeout(() => { if (!manual && !blocked()) { wanted = true; sync(); } }, 2200); }
  async function find() {
    destroy(); id = ''; controls.hidden = true; userPaused = false; manual = false; wanted = false;
    const selected = locale(), ticket = version;
    try { const trailers = await api(`/api/trailers?k=${key(featured.k)}&locale=${key(selected)}`, undefined, 'GET', ctx.signal); if (stopped || ticket !== version || selected !== locale()) return; const value = trailers[featured.k]?.v; if (!/^[\w-]{11}$/.test(value || '')) return; id = value; controls.hidden = false; schedule(); } catch { /* The poster remains usable when the trailer is unavailable. */ }
  }
  const observer = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(entries => { visible = entries[0].isIntersecting && entries[0].intersectionRatio >= .35; if (visible && !manual && !userPaused) schedule(); sync(); }, { threshold: .35 }) : undefined;
  observer?.observe(hero);
  const visibility = () => { if (document.hidden && ready) { player.mute(); setMuted(true); } if (!document.hidden && !manual && !userPaused) schedule(); sync(); };
  document.addEventListener('visibilitychange', visibility);
  const overlays = new MutationObserver(sync); for (const host of ['playback', 'overlays']) { const node = document.getElementById(host); if (node) overlays.observe(node, { childList: true }); } overlays.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  const media = window.matchMedia('(prefers-reduced-motion: reduce)'), changeMotion = () => { if (!manual) { if (!automatic()) { wanted = false; sync(); } else schedule(); } };
  media.addEventListener?.('change', changeMotion);
  createEffect(() => { ctx.personal.read().prefs; changeMotion(); });
  createEffect(() => { const active = playing(); toggle.replaceChildren(icon(active ? 'pause' : 'play'), live(() => t(active ? 'hero.preview.pause' : 'hero.preview.play'))); toggle.lastElementChild!.classList.add('sr-only'); toggle.setAttribute('aria-pressed', String(active)); sound.setAttribute('aria-label', t(muted() ? 'hero.preview.unmute' : 'hero.preview.mute')); sound.setAttribute('aria-pressed', String(!muted())); sound.hidden = !active; });
  const resize = () => { const rect = hero.getBoundingClientRect(); layer.style.setProperty('--preview-width', `${Math.max(rect.width, rect.height * 16 / 9)}px`); layer.style.setProperty('--preview-height', `${Math.max(rect.height, rect.width * 9 / 16)}px`); };
  const sizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : undefined; sizeObserver?.observe(hero); resize();
  const offLanguage = onLanguage(() => { void find(); }); void find();
  onCleanup(() => { stopped = true; clearTimeout(autoTimer); destroy(); observer?.disconnect(); sizeObserver?.disconnect(); overlays.disconnect(); offLanguage(); media.removeEventListener?.('change', changeMotion); document.removeEventListener('visibilitychange', visibility); });
}
