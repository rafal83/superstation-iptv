import { createEffect, createRoot, createSignal, onCleanup } from 'solid-js';
import { api, key } from './api';
import { button, el, icon, live } from './dom';
import { duration, locale, t, clock } from './i18n';
import { playbackEnd } from './playback-time';
import { isBackKey } from './remote-back';
import { youtubeAPI, youtubeEmbed } from './youtube';
import type { Context } from './context';
import type { Item } from './types';

/** A full-viewport player with app-owned focus: YouTube never captures the TV's Back key. */
export function openTrailer(ctx: Context, item: Item) {
  if (document.querySelector('.trailer-player')) return;
  const opener = document.activeElement as HTMLElement, openingURL = location.href;
  let dispose = () => {}, closed = false;
  onCleanup(() => { closed = true; dispose(); });
  return ctx.player.stop().then(() => ctx.mount(() => {
    if (closed) return;
    createRoot(cleanup => {
      const [paused, setPaused] = createSignal(false), [muted, setMuted] = createSignal(!!ctx.personal.read().prefs.muted);
      const [failure, setFailure] = createSignal(false), [position, setPosition] = createSignal(0), [total, setTotal] = createSignal(0);
      let player: any, ready = false, disposed = false, closing = false, hideTimer: ReturnType<typeof setTimeout>, loadTimer: ReturnType<typeof setTimeout>;
      let poll: ReturnType<typeof setInterval> | undefined;
      const app = document.getElementById('app')!, wasInert = app.hasAttribute('inert');
      const stamp = 'trailer-' + Date.now(), previousState = history.state;
      history.pushState({ ...previousState, modernTrailer: stamp }, '', openingURL);
      const layer = el('section', { class: 'player trailer-player controls-visible', tabindex: -1, label: 'trailer', 'data-seekable': 'true' });
      const finish = (restore = true) => { if (disposed) return; cleanup(); if (restore && opener?.isConnected && location.href === openingURL) opener.focus({ preventScroll: true }); };
      const close = () => {
        if (closing || disposed) return;
        closing = true;
        if (history.state?.modernTrailer === stamp && location.href === openingURL) history.back(); else finish();
      };
      const top = el('div', { class: 'player-top' }, el('div', {}, el('strong', { content: item.localizedTitle || item.n }), live(() => t('trailer'))), button('back', close, 'back', 'icon-button'));
      const status = el('div', { class: 'trailer-status', role: 'status' }, live(() => t(failure() ? 'trailer.unavailable' : 'loading')));
      const seek = el('input', { class: 'seek', type: 'range', min: 0, max: 1, value: 0, step: 1, label: 'seek', disabled: true });
      const skipTo = (value: number) => { if (!ready || !total()) return; const at = Math.max(0, Math.min(total(), value)); player.seekTo(at, true); setPosition(at); showControls(); };
      const toggle = () => { if (!ready) return; if (paused()) player.playVideo(); else player.pauseVideo(); showControls(); };
      const play = button('playPause', toggle, 'pause', 'icon-button primary');
      const sound = button('player.mute', () => { if (!ready) return; setMuted(!muted()); if (muted()) player.mute(); else player.unMute(); showControls(); }, 'volume', 'icon-button');
      const [now, setNow] = createSignal(Date.now());
      const time = el('span', { class: 'player-time' }, live(() => `${duration(position(), true)} / ${duration(total(), true)}`), live(() => { const end = playbackEnd(total(), position(), 1, now()); return end === undefined ? '' : t('player.endsAt', { time: clock(end) }); }));
      time.lastElementChild!.classList.add('player-ending');
      const controls = el('div', { class: 'player-controls' }, seek, el('div', { class: 'player-buttons' }, play, sound, time));
      layer.append(status, top, controls);
      function showControls() {
        if (disposed) return;
        clearTimeout(hideTimer); layer.classList.add('controls-visible');
        for (const host of [top, controls]) { (host as HTMLElement & { inert: boolean }).inert = false; host.removeAttribute('inert'); host.removeAttribute('aria-hidden'); }
        if (!paused() && !failure()) hideTimer = setTimeout(() => {
          if (disposed) return;
          if (layer.contains(document.activeElement)) layer.focus({ preventScroll: true });
          for (const host of [top, controls]) { (host as HTMLElement & { inert: boolean }).inert = true; host.setAttribute('inert', ''); host.setAttribute('aria-hidden', 'true'); }
          layer.classList.remove('controls-visible');
        }, 5000);
      }
      const fail = () => { if (disposed) return; clearTimeout(loadTimer); setFailure(true); setPaused(true); ready = false; player?.pauseVideo?.(); showControls(); };
      const keydown = (event: KeyboardEvent) => {
        if (isBackKey(event)) { event.preventDefault(); event.stopImmediatePropagation(); close(); return; }
        if ([' ', 'MediaPlayPause'].includes(event.key) || event.keyCode === 10252) { event.preventDefault(); toggle(); }
        else if (event.key === 'MediaPlay' || event.keyCode === 415) player?.playVideo?.();
        else if (event.key === 'MediaPause' || event.keyCode === 19) player?.pauseVideo?.();
        else if (event.key === 'MediaStop' || event.keyCode === 413) close();
        else if (event.key === 'MediaFastForward' || event.keyCode === 417) skipTo(position() + 10);
        else if (event.key === 'MediaRewind' || event.keyCode === 412) skipTo(position() - 10);
        showControls();
      };
      const pop = () => finish();
      const visibility = () => { if (document.hidden && ready) player.pauseVideo(); };
      dispose = () => finish(false);
      onCleanup(() => {
        disposed = true; closed = true; clearTimeout(hideTimer); clearTimeout(loadTimer); clearInterval(poll);
        document.removeEventListener('keydown', keydown); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('popstate', pop);
        player?.destroy(); layer.remove(); if (!wasInert) { (app as HTMLElement & { inert: boolean }).inert = false; app.removeAttribute('inert'); }
        if (!document.querySelector('.player:not(.background-player)')) document.body.classList.remove('is-playing');
        if (history.state?.modernTrailer === stamp) history.replaceState(previousState, '');
      });
      document.getElementById('playback')!.append(layer); (app as HTMLElement & { inert: boolean }).inert = true; app.setAttribute('inert', ''); document.body.classList.add('is-playing'); layer.focus({ preventScroll: true });
      document.addEventListener('keydown', keydown); document.addEventListener('visibilitychange', visibility); window.addEventListener('popstate', pop);
      layer.addEventListener('player-activity', showControls);
      layer.addEventListener('player-seek', e => skipTo(position() + (e as CustomEvent<number>).detail));
      layer.addEventListener('player-wake', e => { showControls(); ((e as CustomEvent<string>).detail === 'timeline' && !seek.disabled ? seek : play.disabled ? top.querySelector('button')! : play).focus({ preventScroll: true }); });
      layer.addEventListener('pointermove', showControls); layer.addEventListener('focusin', e => { if (e.target !== layer) showControls(); });
      layer.addEventListener('click', e => { if (e.target === layer) { toggle(); showControls(); } });
      seek.addEventListener('input', () => skipTo(Number(seek.value)));
      seek.addEventListener('keydown', e => { if (['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); skipTo(position() + (e.key === 'ArrowRight' ? 10 : -10)); } });
      createEffect(() => {
        play.disabled = sound.disabled = failure() || !total();
        const label = paused() ? 'play' : 'player.pause'; play.setAttribute('aria-label', t(label)); play.replaceChildren(icon(paused() ? 'play' : 'pause'), el('span', { class: 'sr-only', content: t(label) }));
        sound.setAttribute('aria-label', t(muted() ? 'player.unmute' : 'player.mute')); sound.setAttribute('aria-pressed', String(!muted()));
        status.hidden = !failure() && total() > 0;
        seek.disabled = failure() || !total(); seek.max = String(total() || 1); seek.value = String(position()); seek.style.setProperty('--seek-progress', `${total() ? position() / total() * 100 : 0}%`);
        seek.setAttribute('aria-valuetext', `${duration(position(), true)} / ${duration(total(), true)}`);
      });
      loadTimer = setTimeout(fail, 18000);
      async function load() {
        try {
          // Resolve again in the selected metadata language; keep a provider trailer as fallback.
          let id = (/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/.exec(item.tr || '') || /^([\w-]{11})$/.exec(item.tr || ''))?.[1];
          const trailers = await api(`/api/trailers?k=${key(item.k)}&locale=${key(locale())}`, undefined, 'GET', ctx.signal).catch(() => null);
          id = trailers?.[item.k]?.v || id;
          if (disposed) return;
          if (!/^[\w-]{11}$/.test(id || '')) { fail(); return; }
          const YT = await youtubeAPI(); if (disposed) return;
          const frame = el('iframe', { ...youtubeEmbed(id!, location.origin, locale(), true, muted()), class: 'trailer-frame', tabindex: -1, 'aria-hidden': 'true', title: item.localizedTitle || item.n });
          layer.prepend(frame);
          player = new YT.Player(frame, { events: {
            onReady: () => { if (disposed) return; ready = true; if (muted()) player.mute(); else player.unMute(); player.playVideo(); showControls(); },
            onStateChange: (event: any) => {
              if (disposed) return;
              if (event.data === 1) { clearTimeout(loadTimer); setPaused(false); setTotal(Number(player.getDuration()) || 0); showControls(); }
              else if (event.data === 2) { setPaused(true); showControls(); }
              else if (event.data === 0) close();
            },
            onAutoplayBlocked: () => { if (disposed) return; if (!muted()) { setMuted(true); player.mute(); player.playVideo(); } else fail(); },
            onError: fail,
          } });
          poll = setInterval(() => { if (!disposed && ready) { setNow(Date.now()); setPosition(Number(player.getCurrentTime()) || 0); setTotal(Number(player.getDuration()) || 0); } }, 500);
        } catch { if (!disposed) fail(); }
      }
      void load(); showControls();
    });
  }));
}
