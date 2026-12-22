import { createRoot, getOwner, runWithOwner, onCleanup, createEffect } from 'solid-js';
import { api, ApiError, key, deviceId, setCookie, setConnection } from './api';
import { initI18n, t, languages, changeLanguage, locale, duration, number, onLanguage } from './i18n';
import { el, button, link, field, select, prompt, notifyError, notice, modal, live, icon, tr } from './dom';
import { Navigation } from './navigation';
import { Catalog } from './catalog';
import { Player } from './player';
import { channelsAround } from './zapping';
import { upNext } from './up-next';
import { claimChannelKeys, isTelevision } from './platform';
import { avatar } from './avatar';
import { pinPad } from './pin-pad';
import { markEntered, straightIn } from './who';
import { deviceName } from './device';
import { touched } from './still-watching';
import { isLive } from './programmes';
import { setAway } from './playback-prefs';
import { notify } from './notifications';
import { closeIdle, idleScreen, rearmIdle } from './idle-screen';
import { applySubStyle } from './subtitle-style';
import { listenForInstall } from './device-dialogs';
import { watchReminders } from './reminders';
import { rememberChannel, startupChannel } from './player-prefs';
import { screens } from './screens';
import { downloads } from './extras';
import { PersonalState } from './personal-state';
import { excludedKeys } from '../shared/seen';
import { capturePoster, cancelMotion, presentView } from './motion';
import { watchAppUpdates } from './updates';
import type { Context } from './context';
import type { Item, Profile, RecordData } from './types';
const app = document.getElementById('app')!;
let ctx: Context, routeDispose: (() => void) | undefined, shellDispose: (() => void) | undefined, authDispose: (() => void) | undefined;
let currentRoute = '', routeAbort: AbortController | undefined, eventSource: EventSource | undefined, main: HTMLElement;
let miniReturn: HTMLButtonElement | undefined;
const nav = new Navigation(() => { if (history.length > 1 && currentRoute !== '#/home') history.back(); else if (currentRoute !== '#/home') go('home'); else exitTV(); });
const reloadApp = watchAppUpdates(() => nav.save(currentRoute));
listenForInstall();
// The installed Android wrapper dispatches Back only when this handshake exists.
// This marker implements that contract without loading any Legacy application code.
if ((window as any).TvApp) { const bridge = (window as any).V ||= {}; bridge.router ||= { modern: true }; }
function exitTV() { const w = window as any; if (w.TvApp?.exit) w.TvApp.exit(); else if (w.tizen?.application) w.tizen.application.getCurrentApplication().exit(); else if (w.PalmSystem?.platformBack) w.PalmSystem.platformBack(); }
function go(path: string) { const hash = '#/' + path; if (location.hash === hash) render(); else location.hash = hash; }
function chooseMenu(path: string) { nav.select('#/' + path); toggleDrawer(false, false); document.body.classList.add('sidebar-dismissed'); go(path); }
async function reloadMe() { const [me, follow] = await Promise.all([api('/api/me'), api('/api/series-follow').catch(() => undefined)]); ctx.me = me.profile; ctx.personal.replace(me.data, follow); ctx.settings = me.settings; document.documentElement.classList.toggle('reduce-motion', !!ctx.data.prefs.reduceMotion);
  // (The picture and name in the menu and the header, after they changed.)
  for (const node of Array.from(document.querySelectorAll('.profile-button .avatar, .header-profile .avatar'))) node.replaceWith(avatar(ctx.me));
  const name = document.querySelector('.profile-button .profile-copy'); if (name) name.textContent = ctx.me.name; }
function open(item: Item) { capturePoster(item); go((item.t === 'live' || item.t === 'radio' ? 'channel/' : 'title/') + key(item.t === 'episode' ? item.sk || item.k : item.k)); }
function render() {
  if (!ctx || !main) return;
  const previous = currentRoute; const backwards = /^(title|channel)\//.test(previous.replace(/^#\//, '')); cancelMotion();
  nav.save(currentRoute); routeAbort?.abort(); routeDispose?.();
  const route = location.hash || '#/home', [path, query] = route.replace(/^#\/?/, '').split('?'), [name, ...raw] = path.split('/'), args = raw.map(decodeURIComponent), params = new URLSearchParams(query);
  currentRoute = route; routeAbort = new AbortController(); ctx.signal = routeAbort.signal;
  main.className = 'view page-' + name; document.body.dataset.page = name;
  const primary = ['home', 'live', 'guide', 'movies', 'series', 'mine', 'search', 'settings'];
  for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('.sidebar a[data-page], .mobile-nav a[data-page]'))) { const active = a.dataset.page === name || (a.dataset.page === 'more' && !primary.includes(name) && !['title', 'channel', 'person'].includes(name)); a.classList.toggle('active', active); if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  main.replaceChildren();
  if (nav.selecting(route)) main.focus({ preventScroll: true });
  routeDispose = createRoot(dispose => {
    const owner = getOwner(); let active = true; onCleanup(() => { active = false; });
    ctx.mount = fn => { if (active) runWithOwner(owner, fn); };
    const routeCtx: Context = Object.assign(Object.create(ctx), { mount: ctx.mount, signal: ctx.signal });
    const loading = el('div', { class: 'loading', role: 'status', text: 'loading' }); main.append(loading);
    try { const result = screens[name] ? screens[name](routeCtx, main, args, params) : screens.home(routeCtx, main, [], params);
      Promise.resolve(result).then(() => { if (!active) return; loading.remove(); requestAnimationFrame(() => { if (active) { nav.restore(route); if (previous !== route) presentView(main, name === 'title' || name === 'channel', backwards); } }); }).catch(error => { if (!active || error?.name === 'AbortError') return; loading.remove(); notifyError(error); main.append(button('retry', render)); });
      if (result === undefined) loading.remove();
    } catch (e) { loading.remove(); notifyError(e); }
    return dispose;
  });
}
function toggleDrawer(open: boolean, returnFocus = true) {
  if (open) document.body.classList.remove('sidebar-dismissed');
  document.body.classList.toggle('sidebar-open', open);
  const button = document.getElementById('menu-toggle'); button?.setAttribute('aria-expanded', String(open));
  for (const id of ['main', 'mobile-nav']) { const element = document.getElementById(id); if (element) (element as HTMLElement & { inert: boolean }).inert = open; }
  if (open) (document.querySelector<HTMLElement>('.sidebar .nav-link.active') || document.querySelector<HTMLElement>('.sidebar .nav-link'))?.focus();
  else if (returnFocus && window.innerWidth <= 600) button?.focus();
}
function shell() {
  shellDispose?.(); authDispose?.();
  shellDispose = createRoot(dispose => {
    const brand = el('a', { class: 'brand', href: '#/home', 'data-spatial-skip': '', 'aria-label': ctx.settings.brand?.name || 'Superstation' }, el('span', { class: 'brand-mark', 'aria-hidden': 'true' }, icon('play')), el('span', { class: 'brand-copy', content: ctx.settings.brand?.name || 'Superstation' }), el('small', { text: 'modern' }));
    const side = el('aside', { class: 'sidebar', label: 'navigation' }, brand, el('nav', { class: 'primary-nav', label: 'navigation' }));
    side.addEventListener('pointerenter', () => document.body.classList.remove('sidebar-dismissed'));
    side.addEventListener('click', event => { const target = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#/"]'); if (target && side.contains(target)) { event.preventDefault(); chooseMenu(target.getAttribute('href')!.slice(2)); } });
    const links: [string, string, string][] = [['search', 'search', 'search'], ['home', 'home', 'home'], ['live', 'liveTV', 'live'], ['guide', 'guide', 'guide'], ['movies', 'movies', 'film'], ['series', 'series', 'series'], ['mine', 'myList', 'list'], ['more', 'more', 'dots']];
    for (const [path, label, symbol] of links) { if (ctx.settings.off?.[path]) continue; const a = link(label, '#/' + path, symbol, 'nav-link'); a.dataset.page = path; a.dataset.focusId = 'nav-' + path; createEffect(() => { a.setAttribute('aria-label', t(label)); a.setAttribute('title', t(label)); }); side.querySelector('nav')!.append(a); }
    const profileButton = el('button', { type: 'button', class: 'profile-button', label: 'profile', 'data-focus-id': 'profile', onclick: () => chooseMenu('settings?section=profile') }, avatar(ctx.me), el('span', { class: 'profile-copy', content: ctx.me.name })); side.append(profileButton);
    createEffect(() => {
      const prefs = ctx.personal.read().prefs || {}, root = document.documentElement;
      root.classList.toggle('reduce-motion', !!prefs.reduceMotion); if (prefs.reduceMotion) cancelMotion();
      const scale = Math.max(.75, Math.min(1.25, Number(prefs.uiScale) || 1));
      root.style.setProperty('--ui-scale', String(scale)); root.dataset.density = scale < .9 ? 'compact' : scale < 1 ? 'balanced' : 'comfortable';
      applySubStyle(prefs);
      // The moving background: off unless turned on (a TV or a slow phone draws it slowly). The phone dock: a phone held
      // upright plays in a strip at the top with the page below, unless the profile or the admin turned it off.
      root.classList.toggle('moving-bg', prefs.movingBg === true && !prefs.reduceMotion);
      root.classList.toggle('phone-dock', prefs.phoneDock !== false && ctx.settings.phoneDock !== false && !isTelevision());
    });
    let idleSetting = ctx.personal.read().prefs?.idleScreen;
    createEffect(() => { const value = ctx.personal.read().prefs?.idleScreen; if (value !== idleSetting) { idleSetting = value; rearmIdle(); } });
    // What the home page is made of: the titles kept out of it and the profile's own lists.
    const homeSignature = () => { const data = ctx.personal.read(); return JSON.stringify([excludedKeys(data), data.homeRows || null]); };
    let discovery = homeSignature(), refreshDiscovery: ReturnType<typeof setTimeout>;
    createEffect(() => { const signature = homeSignature(); if (signature !== discovery) { discovery = signature; clearTimeout(refreshDiscovery); refreshDiscovery = setTimeout(() => { if (document.body.dataset.page === 'home') render(); }, 120); } });
    onCleanup(() => clearTimeout(refreshDiscovery));
    main = el('main', { class: 'view', id: 'main', tabindex: -1 });
    const menuButton = el('button', { type: 'button', id: 'menu-toggle', class: 'menu-toggle icon-button', label: 'navigation', 'aria-controls': 'main-navigation', 'aria-expanded': 'false', onclick: () => toggleDrawer(!document.body.classList.contains('sidebar-open')) }, icon('menu'));
    side.id = 'main-navigation';
    miniReturn = button('player.return', () => ctx.player.expand(), 'full', 'icon-button'); miniReturn.hidden = !ctx.player.layer?.classList.contains('mini');
    const header = el('header', { class: 'topline' }, menuButton, el('a', { class: 'wordmark', href: '#/home', 'data-spatial-skip': '', content: ctx.settings.brand?.name || 'Superstation' }), el('div', { class: 'topline-actions' }, miniReturn, el('a', { href: '#/alerts', class: 'icon-button', label: 'alerts' }, icon('bell')), el('a', { href: '#/settings?section=profile', class: 'header-profile', label: 'profile' }, avatar(ctx.me))));
    const dock = el('nav', { class: 'mobile-nav', id: 'mobile-nav', label: 'navigation' });
    for (const [path, label, symbol] of [['home', 'home', 'home'], ['live', 'liveTV', 'live'], ['search', 'search', 'search'], ['more', 'more', 'dots'], ['settings?section=profile', 'profile', 'user']]) { const a = link(label, '#/' + path, symbol, 'dock-link'); a.dataset.page = path.split('?')[0]; a.dataset.focusId = 'dock-' + path; dock.append(a); }
    const backdrop = el('button', { type: 'button', id: 'nav-backdrop', class: 'nav-backdrop', label: 'navigation.close', tabindex: -1, onclick: () => toggleDrawer(false) });
    side.append(el('button', { type: 'button', class: 'drawer-close icon-button', label: 'navigation.close', onclick: () => toggleDrawer(false) }, icon('close')));
    app.replaceChildren(el('a', { class: 'skip-link', href: '#main', 'data-spatial-skip': '', text: 'skipContent' }), backdrop, side, header, main, dock); app.removeAttribute('aria-busy');
    if (ctx.settings.brand?.accent && /^#[a-f0-9]{6}$/i.test(ctx.settings.brand.accent)) { document.documentElement.style.setProperty('--brand-accent', ctx.settings.brand.accent); }
    return dispose;
  });
  render();
}
async function enter() {
  markEntered();
  eventSource?.close(); ctx?.catalog?.destroy(); await ctx?.player?.destroy();
  const boot = await api('/api/boot');
  const [state, follow] = await Promise.all([api('/api/me'), api('/api/series-follow').catch(() => undefined)]);
  const personal = new PersonalState(state.data, follow);
  nav.profile(state.profile.id);
  const catalog = new Catalog();
  ctx = { boot, me: state.profile, get data() { return personal.read(); }, set data(data) { personal.replace(data); }, personal, settings: state.settings, catalog, signal: new AbortController().signal, mount: fn => fn(), go, refresh: render, reloadMe, reloadApp, reconnect: () => connect(), open, selectProfile: () => { void profiles(); }, player: undefined as any };
  ctx.player = new Player(() => ctx.data.prefs || {}, () => ctx.data.progress || {}, undefined, () => ctx.settings);
  ctx.player.onMini = mini => { if (miniReturn) miniReturn.hidden = !mini; if (mini) nav.restore(currentRoute); };
  ctx.player.onProgress = (k, value) => personal.progress(k, value);
  ctx.player.onStop = () => { nav.restore(currentRoute); pushState(); };
  ctx.player.onPresence = playing => { if (ctx.player.conn) void api('/api/presence', { conn: ctx.player.conn, playing }).catch(() => {}); };
  ctx.player.onStarted = item => { pushState(); closeIdle(); if (isLive(item)) rememberChannel(item.k); if (ctx.data.queue?.some((q: any) => q.k === item.k || q.k === item.sk)) void api('/api/queue', { op: 'played', k: item.k, sk: item.sk }).then(d => { personal.update({ queue: d.queue }); }); };
  ctx.player.next = item => upNext(ctx, item);
  ctx.player.channels = item => channelsAround(ctx, item, currentRoute);
  claimChannelKeys(); await catalog.load(); shell(); connect(); idleScreen(() => ctx);
  watchReminders(() => ctx);
  // Settings → Playback → When the app opens: the last channel or a chosen one, once per visit, when it opens on Home.
  const opening = startupChannel();
  let openedBefore = false; try { openedBefore = sessionStorage.getItem('superstation.modern.opened') === '1'; sessionStorage.setItem('superstation.modern.opened', '1'); } catch { /* Every launch is a first. */ }
  if (opening && !openedBefore && /^#\/home\b|^$|^#\/?$/.test(location.hash)) setTimeout(() => { if (ctx.player.item || !/^#\/home\b|^$|^#\/?$/.test(location.hash)) return; void ctx.catalog.detail(opening).then(item => ctx.player.play(item)).catch(() => {}); }, 700);
  let pending = 0;
  catalog.onLoad(() => { if (document.body.dataset.page !== 'home') return; clearTimeout(pending); pending = window.setTimeout(render, 500); });
}
function connect() {
  eventSource?.close();
  eventSource = new EventSource(`/api/events?device=${key(deviceId)}&name=${key(deviceName())}`);
  eventSource.addEventListener('hello', e => { const hello = JSON.parse((e as MessageEvent).data); ctx.player.conn = hello.conn; setConnection(ctx.player.conn); setAway(!!hello.away); });
  eventSource.addEventListener('data', () => { void reloadMe().catch(notifyError); });
  eventSource.addEventListener('progress', e => { const d = JSON.parse((e as MessageEvent).data); ctx.personal.progress(d.k, d.rec); });
  eventSource.addEventListener('catalog', () => { void ctx.catalog.load().catch(notifyError); });
  eventSource.addEventListener('command', e => { const c = JSON.parse((e as MessageEvent).data); void command(c).catch(notifyError); });
  eventSource.addEventListener('time-up', () => { void ctx.player.stop(); notice('parental.timeUp', true); });
  eventSource.addEventListener('screentime', e => { const state = JSON.parse((e as MessageEvent).data); if (state.stop) { void ctx.player.stop(); notice('parental.timeUp', true); } });
  eventSource.addEventListener('remote-ask', e => { const request = JSON.parse((e as MessageEvent).data); void modal('remote.permission', (body, close) => { body.append(el('p', { content: request.from + ' · ' + request.device }), button('allow', async () => { await api(`/api/remote-ask/${key(request.id)}`, { ok: true }); close(); }), button('deny', async () => { await api(`/api/remote-ask/${key(request.id)}`, { ok: false }); close(); })); }); });
  eventSource.addEventListener('notify', e => { notify(JSON.parse((e as MessageEvent).data)); });
  // (A phone's remote page: what the screen it controls is playing.)
  eventSource.addEventListener('devstate', e => { window.dispatchEvent(new CustomEvent('superstation:devstate', { detail: JSON.parse((e as MessageEvent).data) })); });
  eventSource.addEventListener('kicked', () => { void ctx.player.stop(); notice('playback.takenOver', true); });
}
// Phones remote-controlling this screen ask to follow it ("watch"): what plays here is sent to them (/api/devices/state),
// the way Legacy's screens do, so either app's remote shows it.
const watchers = new Map<string, number>();
let statePending = 0, stateTimer = 0;
function remoteState(): RecordData {
  const p = ctx?.player, it = p?.item, video = p?.video;
  if (!it || !video || p.previewing) return { idle: true, profile: ctx?.me?.name };
  const episode = it.t === 'episode';
  return { k: it.k, t: it.t, n: it.n, sub: episode && it.s && it.e ? t('episode.short', { s: number(it.s), n: number(it.e) }) + (it.et ? ' · ' + it.et : '') : '', i: it.i || '', no: it.no || 0,
    pos: Math.round(p.position), dur: Math.round(p.runtime || 0), vod: !isLive(it), paused: video.paused, started: true, vol: Math.round(video.volume * 100) / 100, muted: video.muted,
    subs: null, audio: null, next: episode, prev: false, msg: '', sleep: 0, profile: ctx.me.name };
}
function pushState() {
  const now = Date.now();
  if (now - statePending < 700) { clearTimeout(stateTimer); stateTimer = window.setTimeout(pushState, 700); return; }
  statePending = now;
  const to = [...watchers].filter(([, until]) => until > now).map(([conn]) => conn);
  for (const [conn, until] of watchers) if (until <= now) watchers.delete(conn);
  if (!to.length || !ctx?.player?.conn) return;
  void api('/api/devices/state', { conn: ctx.player.conn, to, state: remoteState() }).catch(() => {});
}
setInterval(() => { if (watchers.size) pushState(); }, 2000);
async function command(c: RecordData) {
  const p = ctx.player, video = p.video;
  if (c.cmd === 'watch' || c.cmd === 'unwatch') { if (c.conn) { if (c.cmd === 'watch') watchers.set(String(c.conn), Date.now() + 30e3); else watchers.delete(String(c.conn)); } pushState(); return; }
  touched();
  if (c.cmd === 'zap' && p.item && isLive(p.item)) { await p.zap(Number(c.dir) || 1); pushState(); return; }
  if (c.cmd === 'next' && p.item) { if (isLive(p.item)) await p.zap(1); else { const next = await upNext(ctx, p.item); if (next) await p.play(next); } pushState(); return; }
  if (c.cmd === 'key') { if (c.key === 'Enter') (document.activeElement as HTMLElement)?.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: c.key, bubbles: true })); }
  else if (c.cmd === 'nav') go(c.to + (c.q ? '?q=' + key(c.q) : ''));
  else if (c.cmd === 'stop' || c.cmd === 'takeover') await p.stop();
  else if (c.cmd === 'play' && c.k) await p.play(await ctx.catalog.detail(c.k), { start: c.pos || 0 });
  else if (c.cmd === 'toggle') await p.toggle(); else if (c.cmd === 'pause') video?.pause(); else if (c.cmd === 'resume') await video?.play();
  else if (c.cmd === 'seek') await p.seek(c.pos); else if (c.cmd === 'skip') await p.skipSeconds(Number(c.d) || 0);
  else if (c.cmd === 'volume' && video) video.volume = Math.max(0, Math.min(1, c.v)); else if (c.cmd === 'mute' && video) video.muted = typeof c.on === 'boolean' ? c.on : !video.muted;
  pushState();
}
async function profiles() {
  if (ctx?.player) await ctx.player.stop();
  const boot = await api('/api/boot');
  authDispose?.(); routeDispose?.(); shellDispose?.();
  authDispose = createRoot(dispose => {
    const grid = el('div', { class: 'profiles-grid' });
    let choosing = false;
    // A profile behind a PIN opens without it when this device was trusted with it lately; otherwise the pad asks.
    const choose = async (p: Profile) => {
      if (choosing) return; choosing = true;
      try {
        const select = (pin?: string) => api(`/api/profiles/${key(p.id)}/select`, pin === undefined ? {} : { pin, remember: true });
        try { await select(); }
        catch (e) { if (!(e instanceof ApiError) || e.status !== 401 || !p.hasPin) throw e; if (!await pinPad({ title: 'profile.pin', profile: p, check: pin => select(pin) })) return; }
        await enter();
      } catch (e) { notifyError(e); } finally { choosing = false; }
    };
    let last: HTMLElement | undefined;
    for (const p of [...boot.profiles, ...(boot.guest ? [boot.guest] : [])] as Profile[]) {
      const card = el('button', { type: 'button', class: 'profile-card', 'data-focus-id': 'profile:' + p.id, 'aria-label': p.hasPin ? `${p.name}, ${t('locked')}` : p.name, onclick: () => choose(p) }, el('span', { class: 'profile-pic' }, avatar(p, 'large'), p.hasPin ? el('span', { class: 'profile-lock' }, icon('lock')) : null), el('strong', { content: p.name }));
      if (p.id === boot.current) { last = card; card.classList.add('is-last'); }
      grid.append(card);
    }
    grid.append(el('button', { type: 'button', class: 'profile-card profile-add', onclick: async () => { try { const name = await prompt('name'); if (name) { await api('/api/profiles', { name }); await profiles(); } } catch (e) { notifyError(e); } } }, el('span', { class: 'profile-pic' }, el('span', { class: 'avatar large add', 'aria-hidden': 'true' }, icon('list'))), el('strong', { text: 'profiles.add' })));
    app.replaceChildren(el('main', { class: 'auth-screen' }, el('h1', { text: 'whoWatching' }), grid)); app.removeAttribute('aria-busy');
    // The one who watched last on this device is already chosen: OK goes in.
    requestAnimationFrame(() => (last || grid.querySelector<HTMLElement>('.profile-card'))?.focus({ preventScroll: true }));
    return dispose;
  });
}
function auth(setup: boolean, brand: string) {
  authDispose?.(); authDispose = createRoot(dispose => {
    const password = el('input', { class: 'input', type: 'password', label: 'password', required: true, autocomplete: setup ? 'new-password' : 'current-password' });
    const name = el('input', { class: 'input', label: 'name', value: '', required: true, autocomplete: 'name' });
    const pin = el('input', { class: 'input', type: 'password', label: 'pin', pattern: '[0-9]{4,8}', inputmode: 'numeric', required: true, autocomplete: 'new-password' });
    const form = el('form', { class: 'auth-form panel', onsubmit: async (e: Event) => { e.preventDefault(); const b = form.querySelector('button')!; b.disabled = true; try { await api(setup ? '/api/setup' : '/api/login', setup ? { password: password.value, name: name.value, pin: pin.value } : { password: password.value }); setCookie('iptv_ui', 'modern'); const boot = await api('/api/boot'); if (straightIn(boot.current)) await enter(); else await profiles(); } catch (e) { notifyError(e); } finally { b.disabled = false; } } }, el('h1', { content: brand }), el('p', { text: setup ? 'setup.welcome' : 'signIn.welcome' }), setup ? field('name', name) : null, setup ? field('pin', pin) : null, field('password', password), el('button', { type: 'submit', class: 'button primary', text: setup ? 'setup.create' : 'signIn' }), link('legacy', '/legacy', undefined, 'button glass'));
    app.replaceChildren(el('main', { class: 'auth-screen' }, form)); app.removeAttribute('aria-busy'); return dispose;
  });
}
window.addEventListener('hashchange', () => { toggleDrawer(false, false); if (ctx?.me && main?.isConnected) render(); });
window.addEventListener('pagehide', () => { if (ctx) nav.save(currentRoute); eventSource?.close(); void ctx?.player?.stop(); });
void (async () => { await initI18n(); if ('serviceWorker' in navigator && window.isSecureContext) { void navigator.serviceWorker.register('/modern/sw.js', { scope: '/modern', updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then(registration => { const send = () => registration.active?.postMessage({ type: 'language', code: locale() }); send(); onLanguage(send); }).catch(() => {}); } const info = await api('/api/modern/bootstrap'); if (!info.signedIn) auth(info.setup, info.brand); else { const boot = await api('/api/boot'); if (straightIn(boot.current)) await enter(); else await profiles(); } })().catch(error => { createRoot(() => {
  const owner = getOwner(), view = el('main', { class: 'view' });
  app.replaceChildren(view); app.removeAttribute('aria-busy');
  const offline = { mount: (fn: () => void) => runWithOwner(owner, fn), refresh: () => { void downloads(offline, view).catch(notifyError); } };
  if (error instanceof TypeError || navigator.onLine === false) { void downloads(offline, view).then(() => runWithOwner(owner, () => { view.prepend(el('p', { class: 'panel', text: 'offline' })); view.append(button('retry', () => location.reload())); })).catch(notifyError); }
  else { view.append(el('h1', { text: 'error.startup' }), button('retry', () => location.reload()), link('legacy', '/legacy', undefined, 'button')); notifyError(error); }
}); });
