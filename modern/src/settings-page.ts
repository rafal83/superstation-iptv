import { createSignal } from 'solid-js';
import { api, cookie, setCookie } from './api';
import { el, button, link, tr, live, field, select, modal, confirm, prompt, notice, notifyError, icon } from './dom';
import { t, changeLanguage, languages } from './i18n';
import type { Context } from './context';
import type { RecordData } from './types';
import { avatar } from './avatar';
import { pickAvatar } from './avatar-picker';
import { pinPad } from './pin-pad';
import { asksWhoIsWatching, setAskWhoIsWatching } from './who';
import { deviceName, setDeviceName, liteCatalog, setLiteCatalog } from './device';
import { dataSaverMode } from './playback-prefs';
import { subtitleStyleDialog } from './subtitle-style';
import { permission, askPermission } from './notifications';
import { isTelevision, isTouch } from './platform';
import { SKIP_CHOICES, REWIND_CHOICES, bufferKind, setBufferKind, rewindMinutes, setRewindMinutes, onOpen, setOnOpen, openChannel, setOpenChannel } from './player-prefs';
import { connectionTest } from './connection-test';
import { install, installWay, shortcutsHelp, phoneRemoteDialog, directHelperBrowser, directHelperSection } from './device-dialogs';

/** What a profile can say it likes (kept in English on the profile, shown in the app's language). */
export const INTERESTS = ['Action', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'Thriller', 'War', 'Western', 'Reality', 'Sport', 'News', 'Kids'];
export const interestId = (name: string) => 'interest.' + name.replace(/\s+/g, '');
export const SECTIONS = ['profile', 'languages', 'display', 'playback', 'notifications', 'device'] as const;
const SECTION_LABELS: Record<string, string> = { profile: 'profile', languages: 'languages', display: 'display', playback: 'playback', notifications: 'alerts', device: 'thisDevice' };
/** The data saver's three settings, as Legacy keeps them: false, true or 'away'. */
export const dataSaverValue = (mode: string) => mode === 'on' ? true : mode === 'away' ? 'away' : false;

/** The profile's own settings, a section at a time. */
export function settingsPage(ctx: Context, view: HTMLElement, _args?: string[], params = new URLSearchParams(location.hash.split('?')[1] || '')) {
  const asked = params.get('section') || 'profile', current = (SECTIONS as readonly string[]).includes(asked) ? asked : 'profile';
  view.append(el('header', { class: 'page-heading' }, el('div', {}, el('h1', { text: 'settings' }))));
  const tabs = el('nav', { class: 'settings-tabs', label: 'settings.sections' });
  for (const id of SECTIONS) { const a = link(SECTION_LABELS[id], `#/settings?section=${id}`, undefined, 'settings-tab' + (id === current ? ' active' : '')); if (id === current) a.setAttribute('aria-current', 'page'); tabs.append(a); }
  view.append(tabs);
  const page = { profile, languages: languagesSection, display, playback, notifications, device }[current as typeof SECTIONS[number]];
  for (const section of page(ctx)) { section.dataset.section = current; view.append(section); }
  view.append(el('p', { class: 'muted settings-version', content: [ctx.settings.brand?.name || 'Superstation', t('settings.version', { version: ctx.settings.version || '' })].join(' · ') }));
  if (ctx.settings.tmdb) view.append(el('p', { class: 'muted settings-version', text: 'settings.tmdb' }));
}

// ---- Shared pieces
const panel = (title: string, ...children: (Node | false | null | undefined)[]) => el('section', { class: 'panel' }, el('h2', { text: title }), ...children);
const help = (id: string) => el('small', { class: 'field-help', text: id });
/** Saves part of the profile's preferences: shown straight away, put back if the server refuses. */
function savePrefs(ctx: Context, patch: RecordData, quiet = false) {
  const before = ctx.personal.read().prefs || {};
  ctx.personal.update({ prefs: { ...before, ...patch } });
  return api('/api/me/prefs', patch, 'PUT').then(prefs => { ctx.personal.update({ prefs }); if (!quiet) notice('saved'); }, error => { ctx.personal.update({ prefs: before }); throw error; });
}
function toggle(label: string, checked: boolean, change: (on: boolean) => unknown, hint?: string) {
  const input = el('input', { type: 'checkbox', checked, onchange: () => { Promise.resolve(change(input.checked)).catch(error => { input.checked = !input.checked; notifyError(error); }); } });
  const control = field(label, input); control.classList.add('toggle-field');
  if (hint) control.append(help(hint));
  return control;
}
const prefToggle = (ctx: Context, name: string, label: string, hint?: string, on = (v: unknown) => !!v) => toggle(label, on(ctx.data.prefs?.[name]), value => savePrefs(ctx, { [name]: value }), hint);
const prefSelect = (ctx: Context, name: string, label: string, options: { value: string; label?: string; text?: string | (() => string) }[], value: string, toValue: (v: string) => unknown = v => v) => field(label, select(label, options, value, v => savePrefs(ctx, { [name]: toValue(v) })));

// ---- Profile: picture, name, PIN, what they like, and removing it.
function profile(ctx: Context) {
  const me = ctx.me;
  const picture = el('button', { type: 'button', class: 'avatar-edit', label: 'avatar.change', onclick: async () => { try { if (await pickAvatar(me.avatar)) { await ctx.reloadMe(); ctx.refresh(); notice('avatar.updated'); } } catch (error) { notifyError(error); } } }, avatar(me, 'xl'), el('span', { class: 'avatar-edit-mark' }, icon('edit')));
  const name = el('input', { class: 'input', value: me.name, label: 'name', maxlength: 24, enterkeyhint: 'done' });
  const saveName = async () => { const value = name.value.trim(); if (!value) { notice('profile.nameNeeded', true); name.focus(); return; } await api('/api/me', { name: value }, 'PUT'); await ctx.reloadMe(); notice('saved'); };
  name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); void saveName().catch(notifyError); } });
  const pins = el('div', { class: 'actions' }, button(me.hasPin ? 'profile.changePin' : 'pin.add', () => changePin(ctx), 'lock'));
  if (me.hasPin && !me.admin) pins.append(button('pin.remove', async () => {
    if (await pinPad({ title: 'pin.removeTitle', profile: me, check: pin => api('/api/me', { pin: '', currentPin: pin }, 'PUT') })) { await ctx.reloadMe(); ctx.refresh(); notice('pin.removed'); }
  }));
  const top = panel('profile', el('div', { class: 'profile-row' }, picture, el('div', { class: 'profile-fields' }, el('label', { class: 'field' }, tr('name'), el('div', { class: 'inline-field' }, name, button('save', saveName))), pins)),
    me.kids && el('p', { class: 'note' }, icon('lock'), ' ', tr('profile.kidsNote')),
    el('div', { class: 'actions' }, button('switchProfile', ctx.selectProfile, 'user')));
  const sections = [top];
  if (!me.guest) {
    const chosen = new Set<string>((me.interests as string[]) || []);
    const chips = el('div', { class: 'chip-checks' });
    for (const name of INTERESTS) {
      const input = el('input', { type: 'checkbox', checked: chosen.has(name), onchange: () => {
        if (input.checked) chosen.add(name); else chosen.delete(name);
        void api('/api/me', { interests: INTERESTS.filter(n => chosen.has(n)) }, 'PUT').then(p => { if (p?.id) Object.assign(ctx.me, p); }).catch(error => { input.checked = !input.checked; if (input.checked) chosen.add(name); else chosen.delete(name); notifyError(error); });
      } });
      chips.append(el('label', { class: 'chip-check' }, input, el('span', { text: interestId(name) })));
    }
    sections.push(panel('interests', el('p', { class: 'muted', text: 'interests.help' }), chips));
  }
  if (!me.admin && !me.guest) sections.push(panel('profile.remove', el('p', { class: 'muted', text: 'profile.removeHelp' }), el('div', { class: 'actions' }, button('profile.removeMine', async () => {
    if (!await confirm('profile.removeConfirm')) return;
    const remove = (pin: string) => api('/api/me', { pin }, 'DELETE');
    if (me.hasPin) { if (!await pinPad({ title: 'profile.pin', profile: me, check: remove })) return; }
    else await remove('');
    notice('profile.removed'); ctx.selectProfile();
  }, 'trash', 'danger'))));
  sections[sections.length - 1].classList.toggle('danger-zone', !me.admin && !me.guest);
  return sections;
}
/** Adding or changing the profile's PIN on the number pad: the current one first, then the new one twice. */
async function changePin(ctx: Context) {
  const me = ctx.me;
  let currentPin = '', fresh = '';
  if (me.hasPin && !await pinPad({ title: 'profile.currentPin', profile: me, check: async pin => { currentPin = pin; } })) return;
  if (!await pinPad({ title: 'pin.new', profile: me, check: async pin => { fresh = pin; } })) return;
  const saved = await pinPad({ title: 'pin.repeat', profile: me, check: async pin => { if (pin !== fresh) throw new Error(t('pin.mismatch')); await api('/api/me', { pin: fresh, currentPin }, 'PUT'); } });
  if (saved) { await ctx.reloadMe(); ctx.refresh(); notice('pin.saved'); }
}

// ---- Languages: what's shown, and the audio and subtitles picked first.
function languagesSection(ctx: Context) {
  const langs = ctx.boot.languages || [];
  const section = panel('languages', el('p', { class: 'muted', text: 'languages.help' }));
  for (const [name, label] of [['audioLang', 'audioLanguage'], ['subLang', 'subtitleLanguage']]) section.append(prefSelect(ctx, name, label, [{ value: '', label: 'noPreference' }, ...langs.map((l: any) => ({ value: l.code, text: l.name }))], ctx.data.prefs?.[name] || ''));
  const choices = el('div', { class: 'language-checks' });
  for (const l of langs) choices.append(el('label', {}, el('input', { type: 'checkbox', value: l.code, checked: (ctx.me.langs || ctx.settings.defaultLangs || []).includes(l.code) }), l.name));
  const unknown = el('input', { type: 'checkbox', checked: typeof ctx.me.unknownLang === 'boolean' ? ctx.me.unknownLang : ctx.settings.showUnknownLang !== false });
  const unknownField = field('languages.unknown', unknown); unknownField.classList.add('toggle-field');
  section.append(field('contentLanguage', choices), unknownField, button('saveLanguages', async () => {
    const picked = Array.from(choices.querySelectorAll<HTMLInputElement>('input:checked')).map(i => i.value);
    await api('/api/me', { langs: picked.length ? picked : null, unknownLang: unknown.checked }, 'PUT'); await ctx.reloadMe(); await ctx.catalog.load(); notice('languages.saved');
  }, undefined, 'primary'));
  return [section];
}

// ---- Display: the app's language and size, and what moves.
function display(ctx: Context) {
  const prefs = ctx.data.prefs || {};
  const scale = select('display.size', [{ value: '0.8', label: 'display.compact' }, { value: '0.9', label: 'display.balanced' }, { value: '1', label: 'display.comfortable' }], String(Number(prefs.uiScale) < .9 ? .8 : Number(prefs.uiScale) < 1 ? .9 : 1), v => savePrefs(ctx, { uiScale: Number(v) }));
  const section = panel('display',
    field('interfaceLanguage', select('interfaceLanguage', [{ value: '', label: 'automatic' }, ...languages.map(l => ({ value: l.code, text: l.name }))], cookie('iptv_lang'), v => changeLanguage(v))),
    field('display.size', scale), help('display.help'),
    prefToggle(ctx, 'movingBg', 'display.movingBg', 'display.movingBgHelp', v => v === true),
    !ctx.settings.off?.trailers && prefToggle(ctx, 'bannerTrailer', 'display.bannerTrailer', 'display.bannerTrailerHelp', v => v !== false),
    prefSelect(ctx, 'idleScreen', 'idle.setting', [{ value: '', label: 'idle.automatic' }, { value: 'off', label: 'idle.never' }, ...[5, 10, 20, 30].map(n => ({ value: String(n), text: () => t('idle.after', { n }) }))], String(prefs.idleScreen ?? '')),
    prefToggle(ctx, 'reduceMotion', 'reduceMotion'));
  return [section];
}

// ---- Playback.
function playback(ctx: Context) {
  const prefs = ctx.data.prefs || {};
  const quality = String(prefs.quality || 'auto');
  const section = panel('playback',
    prefToggle(ctx, 'autoplayNext', 'autoplayNext'),
    prefToggle(ctx, 'autoSkipIntro', 'skipIntro'),
    prefToggle(ctx, 'autoSkipCredits', 'skipCredits'),
    isTouch() && !isTelevision() && ctx.settings.phoneDock !== false && prefToggle(ctx, 'phoneDock', 'phoneDock', 'phoneDock.help', v => v !== false),
    prefSelect(ctx, 'quality', 'quality', [{ value: 'auto', label: 'quality.auto' }, ...['1080', '720', '480', '360'].map(size => ({ value: size, text: () => t('quality.upTo', { size: size + 'p' }) }))], ['1080', '720', '480', '360'].includes(quality) ? quality : 'auto'),
    prefSelect(ctx, 'subsMode', 'subtitles', [{ value: 'off', label: 'off' }, { value: 'foreign', label: 'subtitles.foreign' }, { value: 'always', label: 'always' }], prefs.subsMode || 'off'),
    el('div', { class: 'actions' }, button('subStyle.open', () => subtitleStyleDialog(ctx.data.prefs || {}, style => savePrefs(ctx, { subStyle: style })), 'chat')),
    prefToggle(ctx, 'stillWatching', 'stillWatching.setting', 'stillWatching.help', v => v !== false),
    prefSelect(ctx, 'dataSaver', 'dataSaver', [{ value: 'off', label: 'off' }, { value: 'on', label: 'dataSaver.on' }, { value: 'away', label: 'dataSaver.away' }], dataSaverMode(prefs), dataSaverValue),
    help('dataSaver.help'));
  const seconds = SKIP_CHOICES.map(n => ({ value: String(n), text: () => t('player.seconds', { n }) }));
  const skipping = (name: string, label: string) => prefSelect(ctx, name, label, seconds, String(SKIP_CHOICES.includes(Number(prefs[name])) ? prefs[name] : 10), Number);
  const player = panel('player.settings',
    el('div', { class: 'settings-pair' }, skipping('skipBack', 'player.skipBack'), skipping('skipFwd', 'player.skipForward')),
    prefSelect(ctx, 'reminderAction', 'reminder.action', [{ value: 'note', label: 'reminder.note' }, { value: 'switch', label: 'reminder.switch' }], prefs.reminderAction === 'switch' ? 'switch' : 'note'),
    (ctx.settings.subtitles || ctx.settings.opensubtitles) && prefToggle(ctx, 'autoFetchSubs', 'subtitles.auto', 'subtitles.autoHelp'));
  // On this device: it depends on its connection and its memory.
  const local = (label: string, control: HTMLElement, hint?: string) => { const f = field(label, control); if (hint) f.append(help(hint)); return f; };
  const saved = (id = 'player.savedNext') => notice(id);
  const channelField = el('div');
  const drawChannel = async () => {
    const k = openChannel(), item = k ? await ctx.catalog.detail(k).catch(() => undefined) : undefined;
    channelField.replaceChildren(el('div', { class: 'field' }, tr('player.openChannel'), el('div', { class: 'inline-field' }, el('span', { class: 'chosen-channel', content: item ? [item.no, item.n].filter(Boolean).join(' · ') : t('player.noChannel') }), button('player.chooseChannel', async () => { const picked = await pickChannel(ctx); if (picked) { setOpenChannel(picked); saved('saved'); void drawChannel(); } }, 'live'))));
    channelField.hidden = onOpen() !== 'channel';
  };
  void drawChannel();
  const device = panel('player.onDevice',
    local('player.buffer', select('player.buffer', [{ value: 'normal', label: 'player.bufferNormal' }, { value: 'large', label: 'player.bufferLarge' }, { value: 'xlarge', label: 'player.bufferXlarge' }], bufferKind(), v => { setBufferKind(v); saved(); }), 'player.bufferHelp'),
    local('player.rewind', select('player.rewind', REWIND_CHOICES.map(n => n ? { value: String(n), text: () => t('player.rewindUpTo', { n }) } : { value: '0', label: 'off' }), String(rewindMinutes()), v => { setRewindMinutes(Number(v)); saved(); }), 'player.rewindHelp'),
    local('player.onOpen', select('player.onOpen', [{ value: 'home', label: 'home' }, { value: 'last', label: 'player.openLast' }, { value: 'channel', label: 'player.openChosen' }], onOpen(), v => { setOnOpen(v); saved('saved'); void drawChannel(); })),
    channelField);
  const privacy = panel('privacy', prefToggle(ctx, 'presence', 'presence'), prefToggle(ctx, 'historyPaused', 'history.pause'), el('div', { class: 'actions' }, link('history', '#/history', 'guide', 'button'), link('viewing', '#/viewing', 'info', 'button')));
  return [section, player, device, privacy];
}

// ---- Notifications: what's worth one, and on this device's system too.
function notifications(ctx: Context) {
  const [state, setState] = createSignal(permission());
  const section = panel('alerts',
    prefToggle(ctx, 'newEpisodeAlerts', 'notifications.episodes', 'notifications.episodesHelp', v => v !== false),
    prefToggle(ctx, 'wishlistAlerts', 'notifications.wishlist', 'notifications.wishlistHelp', v => v !== false),
    help('notifications.inbox'));
  if (state() !== 'unsupported') {
    const ask = el('button', { type: 'button', class: 'button', onclick: async () => { if (state() === 'default') setState(await askPermission()); } }, icon('bell'), live(() => t(state() === 'granted' ? 'notifications.systemOn' : state() === 'denied' ? 'notifications.systemBlocked' : 'notifications.systemAsk')));
    section.append(el('div', { class: 'actions' }, ask));
  }
  section.append(el('div', { class: 'actions' }, link('alerts', '#/alerts', 'bell', 'button')));
  return [section];
}

// ---- This device.
function device(ctx: Context) {
  const tv = isTelevision();
  const name = el('input', { class: 'input', value: deviceName(), label: 'device.name', maxlength: 40, enterkeyhint: 'done' });
  const saveName = () => { const value = name.value.trim(); if (!value) { notice('device.nameNeeded', true); name.focus(); return; } setDeviceName(value); ctx.reconnect(); notice('device.nameSaved'); };
  name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); saveName(); } });
  const ask = toggle('whoWatching.ask', asksWhoIsWatching(), on => { setAskWhoIsWatching(on); notice(on ? 'whoWatching.asks' : 'whoWatching.straight'); });
  const lite = toggle('device.lite', liteCatalog(), async on => { setLiteCatalog(on); notice(on ? 'device.liteOn' : 'device.liteOff'); await ctx.catalog.load(); }, 'device.liteHelp');
  const main = panel('thisDevice',
    el('label', { class: 'field' }, tr('device.name'), el('div', { class: 'inline-field' }, name, button('save', saveName))),
    field('interface', select('interface', [{ value: 'modern', label: 'modern' }, { value: 'legacy', label: 'legacy' }], 'modern', async v => { if (v === 'legacy') { await ctx.player.stop(); setCookie('iptv_ui', 'legacy'); location.assign('/legacy' + (location.hash || '#/home')); } })),
    ask, lite);
  const way = installWay(), actions = el('div', { class: 'actions' });
  if (way) actions.append(button('install.button', install, 'download'));
  if (!isTouch()) actions.append(button('shortcuts.title', shortcutsHelp, 'info'));
  actions.append(button('speed.open', connectionTest, 'refresh'));
  if (actions.childElementCount) main.append(actions);
  if (!window.isSecureContext) main.append(el('p', { class: 'note' }, icon('info'), ' ', tr('device.notSecure')));
  const phone = panel('phoneRemote.section', el('p', { class: 'muted', text: tv ? 'phoneRemote.tvHelp' : 'phoneRemote.phoneHelp' }),
    el('div', { class: 'actions' }, tv ? button('phoneRemote.title', () => phoneRemoteDialog(ctx.me.name, deviceName()), 'cast', 'primary') : link('phoneRemote.use', '#/remote', 'cast', 'button primary'), !tv && button('pairTV', async () => { const code = await prompt('pair.code'); if (code) await api('/api/pair/approve', { code }).then(() => notice('pair.done')); }, 'live')));
  const sections = [main, phone];
  const browser = ctx.settings.routing === 'server' ? null : directHelperBrowser();
  if (browser) sections.push(directHelperSection(browser));
  sections.push(panel('account', el('div', { class: 'actions' }, button('parental.lock', () => api('/api/parental/lock', {}).then(() => notice('saved')), 'lock'), button('signOut', async () => { if (await confirm('signOut.confirm')) { await ctx.player.stop(); await api('/api/logout', {}); location.assign('/modern'); } })),
    el('div', { class: 'app-refresh' }, button('app.refresh', ctx.reloadApp, 'refresh'), el('p', { class: 'muted', text: 'app.refreshHelp' }))));
  sections.push(panel('advanced', el('div', { class: 'actions' }, link('bookmarks', '#/bookmarks', 'list', 'button'), link('downloads', '#/downloads', 'download', 'button'), link('sports', '#/sports', 'star', 'button'), link('sharedLists', '#/sharedLists', 'user', 'button'), link('wishlist', '#/wishlist', 'star', 'button'), link('queue', '#/queue', 'series', 'button'))));
  return sections;
}

/** A channel picked from all of them, by name or number: favourites first. */
function pickChannel(ctx: Context): Promise<string | undefined> {
  let picked: string | undefined;
  return modal('player.chooseChannel', (body, close) => {
    const list = el('div', { class: 'channel-pick' });
    const search = el('input', { class: 'input', type: 'search', label: 'player.findChannel', placeholder: 'player.findChannel' });
    let ticket = 0;
    const draw = async () => {
      const mine = ++ticket, words = search.value.trim();
      const { items } = await ctx.catalog.query({ type: 'live,radio', search: words, offset: 0, limit: 40 });
      if (mine !== ticket) return;
      const favs = new Set<string>(ctx.data.favs || []);
      const sorted = words ? items : [...items.filter(i => favs.has(i.k)), ...items.filter(i => !favs.has(i.k))];
      list.replaceChildren(...sorted.map(item => el('button', { type: 'button', class: 'button block', content: [item.no, item.n].filter(Boolean).join(' · '), onclick: () => { picked = item.k; close(); } })));
      if (!sorted.length) list.append(el('p', { class: 'muted', text: 'empty' }));
    };
    search.addEventListener('input', () => { void draw(); });
    body.append(search, list); void draw();
  }).then(() => picked);
}
