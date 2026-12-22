import { createRoot, createEffect, createSignal, onCleanup } from 'solid-js';
import { api, key } from './api';
import { el, button, field, select, modal, notifyError, live, notice, icon } from './dom';
import { duration, t, locale, message, number, clock } from './i18n';
import { isTelevision } from './platform';
import { playbackEnd } from './playback-time';
import type { Item, RecordData } from './types';
import { isLive, programmeFeed, programmeInfo } from './programmes';
import { isBackKey } from './remote-back';
import { PlaybackCues } from './cues';
import { around, channelPanel, type Channels } from './zapping';
import { cappedLevel, dataSaverOn, preferredQuality, qualityCap } from './playback-prefs';
import { ask as askStillWatching, countAutomatic, liveTooLong, listen as listenForSomeone } from './still-watching';
import { picture } from './virtual';
import { BUFFERS, bufferKind, hlsOptions, liveRange, mpegtsOptions, rewindMinutes, shakaOptions, skipLength } from './player-prefs';
declare global { interface Window { Hls: any; mpegts: any; shaka: any; cast: any; __onGCastApiAvailable?: (available: boolean) => void } }
const scripts = new Map<string, Promise<void>>();
function script(src: string) { let p = scripts.get(src); if (!p) { p = new Promise<void>((resolve, reject) => { const s = el('script', { src }); s.onload = () => resolve(); s.onerror = reject; document.head.append(s); }); scripts.set(src, p); } return p; }
/** The ways of playing one copy, from the lightest to the heaviest. */
const WAYS = ['direct', 'relay', 'auto', 'transcode'];
const ZAP_DELAY = 500;
export class Player {
  item?: Item;
  video?: HTMLVideoElement;
  layer?: HTMLElement;
  conn = '';
  party = '';
  private dispose?: () => void;
  private engine: any;
  private session = '';
  private timer?: ReturnType<typeof setInterval>;
  private autoHide?: ReturnType<typeof setTimeout>;
  private controlFocus?: HTMLElement;
  private version = 0;
  private offset = 0;
  private alt = -1;
  private data: RecordData = {};
  private quality = 0;
  private mode = 'direct';
  private isCatchup = false;
  private applyingParty = false;
  private lastProgress = 0;
  private statsId = '';
  private startedAt = 0;
  private fallbackPending?: Promise<void>;
  private way = 'direct';
  private attempt = 0;
  private missed = 0;
  private arriving = false;
  private startTimer?: ReturnType<typeof setTimeout>;
  private copies: RecordData[] = [];
  private tried = new Set<number>();
  private playingSince = 0;
  private url?: string;
  private cues?: PlaybackCues;
  private finished = false;
  private list?: Promise<Channels | undefined>;
  private recent: Item[] = [];
  private zapSteps = 0;
  private zapTurn = 0;
  private zapTimer?: ReturnType<typeof setTimeout>;
  private status?: HTMLElement;
  private abort?: AbortController;
  private previewMode = false;
  private playReady = false;
  private markedPlayed = false;
  private statsStart?: () => void;
  onStop?: () => void;
  onMini?: (mini: boolean) => void;
  /** What plays after an item: the queue first, then the next episode. */
  next?: (item: Item) => Promise<Item | undefined>;
  /** The channels around an item, for moving from one to the next without leaving the picture. */
  channels?: (item: Item) => Promise<Channels | undefined>;
  onStarted?: (item: Item) => void;
  onProgress?: (k: string, value: RecordData) => void;
  onPresence?: (playing: RecordData | null) => void;
  private keyListener = (e: KeyboardEvent) => this.keydown(e);
  constructor(private prefs: () => RecordData, private progress: () => RecordData, private container?: HTMLElement, private capabilities: () => RecordData = () => ({})) { if (!container) listenForSomeone(); document.addEventListener('keydown', this.keyListener); }
  destroy() { document.removeEventListener('keydown', this.keyListener); return this.stop(); }
  get position() { return this.offset + (this.video?.currentTime || 0); }
  /** The length of what plays (0 for live TV), for a phone remote-controlling this screen. */
  get runtime() { return this.item && isLive(this.item) ? 0 : this.total; }
  get previewing() { return this.previewMode; }
  /** The length of the file being played when it is known; the catalogue's is sometimes another version's. A stream still arriving only knows what it has received. */
  private get total() { const own = this.session || this.arriving ? 0 : this.video?.duration, real = Number.isFinite(own) ? own : 0; return Number(this.data.duration || real || this.item?.d || this.video?.duration) || 0; }
  private markStarted() { if (this.previewMode || this.markedPlayed || !this.item || !this.playReady) return; this.markedPlayed = true; const item = this.item; if (isLive(item)) this.recent = [item, ...this.recent.filter(c => c.k !== item.k)].slice(0, 2); void api('/api/played', { k: item.k, n: item.n, t: item.t, sk: item.sk }).catch(() => {}); this.onStarted?.(item); }
  promote() {
    if (!this.previewMode || !this.layer || !this.video) return;
    this.previewMode = false; this.layer.classList.remove('background-player'); this.layer.removeAttribute('aria-hidden'); (this.layer as HTMLElement & { inert: boolean }).inert = false;
    document.getElementById('playback')!.append(this.layer); document.body.classList.add('is-playing'); this.video.muted = !!this.prefs().muted; this.video.defaultMuted = this.video.muted;
    this.markStarted(); if (this.playReady) this.statsStart?.(); this.showControls(); (this.layer.querySelector('.player-top button') as HTMLElement)?.focus();
  }
  async play(item: Item, options: RecordData = {}) {
    // From one video to the next the player stays in charge: same place, same size, no detour by the page behind.
    const handover = !!options.handover && !!this.layer && !this.previewMode, mini = handover && this.layer!.classList.contains('mini');
    await this.stop(handover); const ticket = ++this.version;
    this.previewMode = !!options.preview; this.playReady = false; this.markedPlayed = false;
    this.item = item; this.isCatchup = item.t === 'catchup'; this.alt = options.alt ?? -1; this.offset = 0;
    this.startedAt = Date.now(); this.statsId = ''; this.finished = false; this.url = options.url; this.way = 'direct'; this.mode = 'direct'; this.playingSince = 0;
    this.abort = new AbortController(); const signal = this.abort.signal;
    const liveStream = isLive(item), resume = liveStream ? 0 : options.start ?? this.progress()[item.k]?.p ?? 0;
    createRoot(dispose => {
      this.dispose = dispose;
      const [paused, setPaused] = createSignal(true);
      const video = this.video = el('video', { playsinline: true, autoplay: true, preload: 'auto', class: 'video' });
      video.volume = this.prefs().volume ?? 1; video.muted = !!this.prefs().muted;
      const close = button('back', () => this.stop(), 'back', 'icon-button');
      // On a channel the top says which one and what is on (it shows again after each channel change).
      const feed = liveStream ? programmeFeed(signal) : undefined; feed?.watch([item]);
      const logo = liveStream ? picture([item.i, item.i2], 185, () => {}) : null;
      const heading = feed
        ? el('div', { class: 'player-channel' }, logo ? el('span', { class: 'player-channel-logo' }, logo) : null, el('div', { class: 'player-channel-text' }, el('strong', { content: item.n }), programmeInfo(item, () => feed.current(item))))
        : el('div', {}, el('strong', { content: item.et || item.n }), live(() => [item.y, item.d ? duration(item.d) : ''].filter(Boolean).join(' · ')));
      this.layer = el('section', { class: 'player', 'data-focus-scope': 'player', label: 'player', tabindex: -1 }, video,
        el('div', { class: 'player-top' }, heading, close));
      // Live TV can go back over what this device has kept (Settings → Playback → Go back on live TV).
      const rewind = liveStream && !this.container && rewindMinutes() > 0;
      this.layer.dataset.seekable = String(!liveStream || rewind);
      const [behind, setBehind] = createSignal(0);
      const seek = el('input', { type: 'range', min: 0, max: item.d || 100, value: resume, step: 1, label: 'seek', class: 'seek', oninput: () => { this.seek(Number(seek.value)); } });
      seek.hidden = liveStream;
      const elapsed = el('span'), ending = el('span', { class: 'player-ending', hidden: true });
      const time = el('span', { class: 'player-time' }, liveStream ? live(() => behind() > 10 ? t('player.behindLive', { time: duration(behind(), true) }) : t('live')) : elapsed, ending);
      const updateTime = () => { if (liveStream) { if (rewind) setBehind(this.behindLive); return; } const total = this.total; seek.hidden = !Number.isFinite(total) || total <= 0; seek.max = String(Number.isFinite(total) ? total : 100); seek.value = String(this.position); seek.style.setProperty('--seek-progress', `${Number.isFinite(total) && total > 0 ? Math.min(100, this.position / total * 100) : 0}%`); seek.setAttribute('aria-valuetext', `${duration(this.position, true)} / ${Number.isFinite(total) && total > 0 ? duration(total, true) : ''}`); elapsed.textContent = Number.isFinite(total) && total > 0 ? `${duration(this.position, true)} / ${duration(total, true)}` : duration(this.position, true); const end = playbackEnd(total, this.position, video.playbackRate); ending.hidden = end === undefined; ending.textContent = end === undefined ? '' : t('player.endsAt', { time: clock(end) }); };
      video.addEventListener('timeupdate', () => { updateTime(); this.cues?.tick(); if (!liveStream && Date.now() - this.lastProgress > 15000) { this.lastProgress = Date.now(); void this.save(); } });
      video.addEventListener('loadedmetadata', updateTime); updateTime();
      video.addEventListener('ratechange', updateTime); createEffect(() => { locale(); updateTime(); });
      const clockTimer = setInterval(updateTime, 15000); onCleanup(() => clearInterval(clockTimer));
      seek.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); void this.skipBy(e.key === 'ArrowRight' ? 1 : -1).then(updateTime).catch(notifyError); this.showControls(); } });
      video.addEventListener('ended', () => { if (!this.previewMode) { void this.save(true); this.cues?.finish(); } });
      if (!liveStream && !this.container && !options.preview) this.cues = new PlaybackCues({
        layer: this.layer, video, item, position: () => this.position, total: () => this.total, prefs: this.prefs,
        seek: position => this.seek(position).catch(notifyError), next: async () => this.party ? undefined : this.next?.(item),
        // Skipping the credits is finishing the episode, not leaving it half way.
        // Three episodes in a row by themselves, nobody touching anything: "Are you still watching?" first.
        play: async (next, automatic) => {
          if (automatic && countAutomatic(this.prefs())) { video.pause(); if (!await askStillWatching(next.n || item.n)) { await this.save(true).catch(() => {}); return this.stop(); } }
          return this.save(true).then(() => { this.finished = true; return this.play(next, { handover: true }); }).catch(notifyError);
        },
        leave: () => { if (!this.party) void this.stop(); },
      });
      let statsRequested = false;
      this.statsStart = () => { if (!this.previewMode && !this.statsId && !statsRequested) { statsRequested = true; void api('/api/stats/play', { k: item.k, alt: this.alt, route: this.mode === 'direct' ? 'direct' : 'server', ms: Date.now() - this.startedAt, started: true }).then(d => { if (ticket === this.version) this.statsId = d.id; }).catch(() => {}); } };
      video.addEventListener('playing', () => { this.layer?.classList.add('preview-ready'); clearTimeout(this.startTimer); this.announce(); this.playingSince ||= Date.now(); if (!this.playReady) { this.playReady = true; this.cues?.load(); if (!this.previewMode && !this.container) this.autoSubtitles(item, ticket); } this.markStarted(); this.statsStart?.(); });
      video.addEventListener('loadeddata', () => clearTimeout(this.startTimer));
      video.addEventListener('pause', () => { setPaused(true); void this.save(); this.broadcastParty(); this.showControls(); }); video.addEventListener('play', () => { setPaused(false); this.broadcastParty(); this.showControls(); });
      video.addEventListener('error', () => { if (video.error) void this.fallback(this.position || resume).catch(notifyError); });
      const skip = (forward: boolean) => el('button', { type: 'button', class: 'button skip-button', label: forward ? 'forward' : 'backward', onclick: () => { void this.skipBy(forward ? 1 : -1).catch(notifyError); this.showControls(); } }, icon(forward ? 'next' : 'back'), live(() => t('player.skipSeconds', { seconds: (forward ? '+' : '−') + number(skipLength(this.prefs(), forward ? 1 : -1)) })));
      const control = (id: string, action: () => unknown, symbol: string) => { const b = button(id, action, symbol, 'icon-button'); createEffect(() => { b.setAttribute('aria-label', t(id)); b.title = t(id); }); return b; };
      const audio = control('audio', () => this.tracks('audio'), 'audio'), subs = control('subtitles', () => this.tracks('subs'), 'globe');
      const quality = control('quality', () => this.settings(), 'settings'), sources = control('sources', () => this.sources(), 'series');
      const sound = control('player.mute', () => { video.muted = !video.muted; }, 'volume');
      const updateSound = () => { const id = video.muted ? 'player.unmute' : 'player.mute'; sound.dataset.control = id; sound.setAttribute('aria-label', t(id)); sound.title = t(id); sound.querySelector('svg')?.replaceWith(icon(video.muted ? 'mute' : 'volume')); };
      video.addEventListener('volumechange', updateSound); createEffect(updateSound);
      const casting = control('cast', () => this.cast(), 'cast'), pip = control('pip', () => this.pip(), 'pip'), fullscreen = control('fullscreen', () => this.fullscreen(), 'full');
      sources.disabled = true;
      casting.hidden = !(window as any).chrome || !!(window as any).TvApp;
      pip.hidden = isTelevision() || !document.pictureInPictureEnabled || typeof (video as any).requestPictureInPicture !== 'function';
      const updatePip = () => pip.setAttribute('aria-pressed', String(document.pictureInPictureElement === video));
      video.addEventListener('enterpictureinpicture', updatePip); video.addEventListener('leavepictureinpicture', updatePip); updatePip();
      fullscreen.hidden = !this.layer.requestFullscreen || document.fullscreenEnabled === false || isTelevision();
      const updateOptions = () => { audio.disabled = (this.engine?.audioTracks?.length || this.data.audio?.length || (video as any).audioTracks?.length || 0) < 2; subs.disabled = !this.engine?.subtitleTracks?.length && !this.data.subs?.length && !video.textTracks?.length && (liveStream || !this.capabilities().subtitles); quality.disabled = liveStream && !this.capabilities().ffmpeg; pip.disabled = video.readyState < 1; };
      updateOptions(); for (const event of ['loadedmetadata', 'playing', 'canplay']) video.addEventListener(event, updateOptions);
      this.layer.addEventListener('player-options', updateOptions);
      video.textTracks?.addEventListener?.('addtrack', updateOptions); video.textTracks?.addEventListener?.('removetrack', updateOptions);
      const controlName = el('span', { class: 'player-control-name' });
      const zaps = liveStream && !this.container && !!this.channels, previous = zaps ? this.recent.find(c => c.k !== item.k) : undefined; this.layer.dataset.zaps = String(zaps);
      const channels = zaps ? [control('channel.next', () => this.zap(1), 'up'), control('channel.previous', () => this.zap(-1), 'down'), control('channels', () => this.browseChannels(), 'live'), previous ? control('channel.last', () => this.tune(previous), 'swap') : null] : [];
      const minimize = control('miniPlayer', () => this.minimize(), 'grid'); minimize.hidden = !!this.container;
      // Behind live (paused, or gone back): a way straight back to it.
      const toLive = rewind ? button('player.toLive', () => { this.backToLive(); this.showControls(); }, 'live', 'to-live') : null;
      if (toLive) createEffect(() => { toLive.hidden = behind() <= 10; });
      if (rewind) { const keep = () => this.keepLiveBehind(); for (const event of ['pause', 'play', 'seeking']) video.addEventListener(event, keep); }
      const playPause = button('playPause', () => this.toggle(), 'play', 'icon-button primary');
      createEffect(() => { const id = paused() ? 'play' : 'player.pause'; playPause.setAttribute('aria-label', t(id)); playPause.replaceChildren(icon(paused() ? 'play' : 'pause'), el('span', { class: 'sr-only', content: t(id) })); });
      const controls = el('div', { class: 'player-controls' }, seek, controlName, el('div', { class: 'player-buttons' },
        !liveStream || rewind ? skip(false) : null,
        playPause,
        !liveStream || rewind ? skip(true) : null, time, toLive,
        ...channels, sound, audio, subs, quality, sources, casting, pip, fullscreen,
        minimize));
      if (feed) createEffect(() => { const p = feed.current(item); ending.hidden = !p; ending.textContent = p ? t('player.endsAt', { time: clock(p.e) }) : ''; });
      this.layer.append(controls); (options.host || this.container || document.getElementById('playback')!).append(this.layer);
      this.layer.append(button('player.return', () => this.expand(), 'full', 'mini-return'));
      if (this.previewMode) { this.layer.classList.add('background-player'); this.layer.setAttribute('aria-hidden', 'true'); (this.layer as HTMLElement & { inert: boolean }).inert = true; }
      else if (mini) this.layer.classList.add('mini');
      else { document.body.classList.add('is-playing'); this.layer.focus(); }
      this.layer.addEventListener('pointermove', () => this.showControls()); this.layer.addEventListener('focusin', e => { if (e.target !== this.layer && !(e.target as HTMLElement).closest('.player-cue')) this.showControls(); });
      // Down always reaches the bottom row: the last button used there, else Play/Pause, never a remembered top button.
      this.layer.addEventListener('player-wake', e => { const where = (e as CustomEvent).detail; this.showControls(true); if (where === 'timeline' && !seek.hidden) seek.focus(); else if (where === 'controls' && !(document.activeElement as HTMLElement)?.closest('.player-buttons')) this.layer?.querySelector<HTMLElement>('[data-control=playPause]')?.focus({ preventScroll: true }); });
      this.layer.addEventListener('player-activity', () => this.showControls());
      this.layer.addEventListener('player-seek', e => { void this.skipBy(Math.sign(Number((e as CustomEvent).detail))).catch(notifyError); this.showControls(); });
      this.layer.addEventListener('player-expand', () => this.expand());
      this.layer.addEventListener('player-zap', e => { void this.zap(Number((e as CustomEvent).detail)).catch(notifyError); });
      this.layer.addEventListener('player-channels', () => { void this.browseChannels().catch(notifyError); });
      this.layer.addEventListener('focusin', e => { const target = e.target as HTMLElement; controlName.textContent = target.closest('.player-buttons') ? target.getAttribute('aria-label') || t(target.dataset.control || '') : ''; });
      video.addEventListener('click', () => { if (this.layer?.classList.contains('mini')) this.expand(); });
      this.layer.addEventListener('player-sources', e => { sources.disabled = Number((e as CustomEvent).detail) < 2; });
    });
    try {
      if (item.lk) { const { pinPad } = await import('./pin-pad'); if (!await pinPad({ title: 'parental.pin', check: pin => api('/api/parental/unlock', { pin }, 'POST', signal) })) return this.stop(); }
      const copies = await api('/api/play/sources', { k: item.k, sk: item.sk, origin: location.origin }, 'POST', signal);
      if (ticket !== this.version) return;
      if (copies.allBusy) throw new Error(t('sources.busy'));
      this.layer?.dispatchEvent(new CustomEvent('player-sources', { detail: copies.sources.filter((s: any) => !s.busy && !s.bump?.length).length }));
      const source = options.alt !== undefined ? copies.sources.find((s: any) => s.alt === options.alt) : copies.sources.find((s: any) => !s.busy && !s.bump?.length);
      if (!source) throw new Error(t('sources.busy'));
      this.alt = source.alt; this.copies = copies.sources; this.tried.clear();
      try {
        if (options.url || options.mode || this.prefs().quality === 'transcode') await this.startSession(resume, options.mode || 'auto');
        else await this.startExternal(resume, source, signal);
      } catch (error) { if ((error as Error).name === 'AbortError' || ticket !== this.version) throw error; await this.fallback(resume); }
      if (ticket !== this.version) return;
      this.onPresence?.({ k: item.k, n: item.n, pos: this.position, alt: this.alt });
      this.timer = setInterval(() => { if (this.playingSince && Date.now() - this.playingSince > 60000) this.tried.clear(); if (this.session) void api(`/api/session/${key(this.session)}/ping`, {}).catch(() => {}); this.onPresence?.({ k: this.item?.k, n: this.item?.n, pos: this.position, alt: this.alt }); const video = this.video; if (video && this.item && isLive(this.item) && !this.previewMode && !video.paused && liveTooLong(this.prefs())) { video.pause(); const name = this.item.n; void askStillWatching(name).then(go => { if (go && this.video === video) void this.playVideo(video); else if (!go) void this.stop(); }); } if (this.statsId && video && !video.paused) void api('/api/stats/watch', { id: this.statsId, sec: 20 }).catch(() => {}); if (video && this.conn) { const quality = video.getVideoPlaybackQuality?.(); void api('/api/presence/stats', { conn: this.conn, s: { route: this.mode, w: video.videoWidth, h: video.videoHeight, frames: quality?.totalVideoFrames || 0, dropped: quality?.droppedVideoFrames || 0, buf: video.buffered.length ? Math.max(0, video.buffered.end(video.buffered.length - 1) - video.currentTime) : 0 } }).catch(() => {}); } }, 20000);
      this.showControls();
    } catch (error) { if ((error as Error).name !== 'AbortError' && ticket === this.version) { if (!this.previewMode) notifyError(error); if (options.zapped) this.showControls(); else await this.stop(); } }
  }
  /** A line over the picture: the channel about to play, or that another source is being tried. */
  private announce(text = '', logo?: Item) {
    this.status?.remove(); this.status = undefined; if (!text || !this.layer) return;
    const art = logo && picture([logo.i, logo.i2], 185, () => {});
    this.status = el('div', { class: 'player-status', role: 'status' }, art || null, el('strong', { content: text })); this.layer.append(this.status);
  }
  /** Each press moves one channel further at once; the stream only opens on the channel the viewer stops at. */
  async zap(step: number) {
    if (!this.item || !isLive(this.item) || !this.channels || this.previewMode || this.container) return;
    const item = this.item, ticket = this.version, turn = ++this.zapTurn; this.zapSteps += step; clearTimeout(this.zapTimer);
    const list = await (this.list ||= this.channels(item)), current = () => ticket === this.version && turn === this.zapTurn; if (!current()) return;
    const at = list ? await list.locate(item.k) : -1; if (!current()) return;
    if (!list || at < 0) { this.zapSteps = 0; this.list = undefined; notice('channel.alone'); return; }
    const [next] = await list.slice(around(at, this.zapSteps, list.total), 1); if (!current() || !next) return;
    this.announce(next.n, next);
    this.zapTimer = setTimeout(() => { if (next.k === item.k) { this.zapSteps = 0; this.announce(); } else void this.tune(next).catch(notifyError); }, ZAP_DELAY);
  }
  private tune(item: Item) { return this.play(item, { handover: true, zapped: true }); }
  async browseChannels() {
    const item = this.item, ticket = this.version; if (!item || !this.channels) return;
    const list = await (this.list ||= this.channels(item)); if (ticket !== this.version) return;
    if (!list) { this.list = undefined; notice('channel.alone'); return; }
    await channelPanel(list, item, next => { void this.tune(next).catch(notifyError); });
  }
  minimize() { if (!this.layer || this.previewMode) return; this.layer.classList.add('mini'); document.body.classList.remove('is-playing'); this.onMini?.(true); }
  expand() { if (!this.layer) return; this.layer.classList.remove('mini'); document.body.classList.add('is-playing'); this.onMini?.(false); this.controlFocus = undefined; this.showControls(true); }
  private async playVideo(video: HTMLVideoElement) { try { await video.play(); } catch (error) { if ((error as Error).name === 'NotAllowedError' && !video.muted) { video.muted = true; await video.play().catch(() => this.showControls()); } else this.showControls(); } }
  private canDirect(url?: string, source?: RecordData) {
    if (this.capabilities().routing === 'server' || source?.proxy) return false;
    if (location.protocol === 'https:' && (!!source?.mixed || (!!url && /^http:/i.test(url)))) return false;
    return true;
  }
  private async startExternal(start: number, source?: RecordData, signal?: AbortSignal) {
    const ticket = this.version; this.way = 'direct'; this.mode = 'direct';
    if (!this.item) return;
    if (!this.canDirect(undefined, source)) { await this.startRelay(start, signal); return; }
    const { url } = await api('/api/play/external', { k: this.item.k, alt: this.alt }, 'POST', signal);
    if (ticket !== this.version) return;
    if (!this.canDirect(url, source)) { await this.startRelay(start, signal); return; }
    await this.attach(url, start);
  }
  private async startRelay(start: number, signal?: AbortSignal) {
    const ticket = this.version;
    if (!this.item) return;
    this.way = 'relay'; this.mode = 'relay';
    const data = await api('/api/play/relay', { k: this.item.k, sk: this.item.sk, alt: this.alt, sniff: true }, 'POST', signal);
    if (ticket === this.version) await this.attach(data.url, start, data.kind);
  }
  private async attach(url: string, start = 0, kind = '') {
    const video = this.video!, ticket = this.version, attempt = ++this.attempt;
    // A source that stays silent never reports an error: past this delay it counts as one.
    clearTimeout(this.startTimer); this.startTimer = setTimeout(() => { if (ticket === this.version && attempt === this.attempt && video.readyState < 2) void this.fallback(start).catch(notifyError); }, this.way === 'direct' ? 20000 : 40000);
    const resolved = new URL(url, location.href).href; this.arriving = kind === 'ts' || /.ts(?:[?]|$)/i.test(resolved);
    const mixedHttp = location.protocol === 'https:' && /^http:/i.test(resolved);
    this.engine?.destroy?.(); this.engine = null; video.removeAttribute('src'); video.load();
    if ((kind === 'hls' || /\.m3u8(?:[?]|$)/i.test(resolved)) && !video.canPlayType('application/vnd.apple.mpegurl')) {
      await script('/vendor/hls.min.js'); if (ticket !== this.version) return;
      if (!window.Hls.isSupported()) throw new Error(t('error.playback'));
      const liveNow = !!this.item && isLive(this.item), keep = liveNow ? rewindMinutes() * 60 : 0;
      const hls = this.engine = new window.Hls({ ...hlsOptions(liveNow, bufferKind(), keep, dataSaverOn(this.prefs())), startPosition: liveNow ? -1 : Math.max(0, start - this.offset), enableWorker: !mixedHttp });
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => { const cap = cappedLevel(hls.levels || [], qualityCap(this.prefs())); if (cap >= 0) hls.autoLevelCapping = cap; const audio = hls.audioTracks?.findIndex((a: any) => a.lang?.startsWith(this.prefs().audioLang)); if (audio >= 0 && this.prefs().audioLang) hls.audioTrack = audio; const sub = hls.subtitleTracks?.findIndex((a: any) => a.lang?.startsWith(this.prefs().subLang)); if (sub >= 0 && this.prefs().subsMode === 'always') hls.subtitleTrack = sub; void this.playVideo(video); });
      hls.on(window.Hls.Events.ERROR, (_: any, d: any) => { if (d.fatal && ticket === this.version && this.engine === hls) void this.fallback(this.position || start).catch(notifyError); });
      hls.loadSource(resolved); hls.attachMedia(video);
    } else if (kind === 'ts' || /\.ts(?:[?]|$)/i.test(resolved)) {
      await script('/vendor/mpegts.js'); if (ticket !== this.version) return;
      if (!window.mpegts?.isSupported()) { await this.startSession(start); return; }
      const live = this.item?.t === 'live';
      const engine = this.engine = window.mpegts.createPlayer({ type: 'mpegts', url: resolved, isLive: live }, { enableWorker: !mixedHttp, lazyLoad: !live, autoCleanupSourceBuffer: true, ...mpegtsOptions(live, bufferKind(), live ? rewindMinutes() * 60 : 0) });
      engine.on(window.mpegts.Events.ERROR, () => { if (ticket === this.version && this.engine === engine) void this.fallback(this.position || start).catch(notifyError); });
      engine.attachMediaElement(video); engine.load(); void this.playVideo(video);
    } else if (kind === 'dash' || /\.mpd(?:[?]|$)/i.test(resolved)) {
      await script('/vendor/shaka-player.compiled.js'); if (ticket !== this.version) return;
      const engine = this.engine = new window.shaka.Player();
      engine.addEventListener('error', () => { if (ticket === this.version && this.engine === engine) void this.fallback(this.position || start).catch(notifyError); });
      await engine.attach(video); const liveNow = !!this.item && isLive(this.item); engine.configure(shakaOptions(liveNow, bufferKind(), liveNow ? rewindMinutes() * 60 : 0)); const cap = qualityCap(this.prefs()); if (cap) engine.configure({ restrictions: { maxHeight: cap } }); await engine.load(resolved, start); void this.playVideo(video);
    } else { video.src = resolved; video.addEventListener('loadedmetadata', () => { if (start > this.offset && Number.isFinite(video.duration)) video.currentTime = start - this.offset; }, { once: true }); void this.playVideo(video); }
  }
  private fallback(start: number): Promise<void> {
    // A failure while another way is being opened is looked at once that is done, not forgotten.
    if (this.fallbackPending) { this.missed = this.attempt; return this.fallbackPending; }
    const ticket = this.version; this.missed = 0; this.playingSince = 0;
    this.fallbackPending = this.recover(start).finally(() => {
      if (ticket !== this.version) return; this.fallbackPending = undefined;
      if (this.missed && this.missed === this.attempt) void this.fallback(start).catch(notifyError);
    });
    return this.fallbackPending;
  }
  /** The next way of playing this copy; when none is left, the next copy. */
  private async recover(start: number): Promise<void> {
    const ticket = this.version, signal = this.abort?.signal; let last: unknown;
    for (const way of WAYS.slice(WAYS.indexOf(this.way) + 1)) {
      if (way !== 'relay' && this.capabilities().routing === 'direct-only') break;
      if (way === 'relay' && this.url) continue;
      try { if (way === 'relay') await this.startRelay(start, signal); else await this.startSession(start, way); return; }
      catch (error) { if ((error as Error).name === 'AbortError' || ticket !== this.version) return; last = error; }
    }
    if (await this.switchCopy(start)) return;
    if (ticket === this.version) this.announce();
    if (!this.previewMode) throw last || new Error(t('error.playback'));
  }
  /** Another copy of the same title or channel, on the same provider or another one. False when there is none left. */
  private async switchCopy(start: number): Promise<boolean> {
    if (!this.item || this.previewMode || this.isCatchup) return false;
    const ticket = this.version, item = this.item, signal = this.abort?.signal; this.tried.add(this.alt);
    let left = this.copies.filter(s => !this.tried.has(s.alt) && !s.busy && !s.bump?.length);
    if (!left.length) return false;
    this.announce(t('sources.switching'));
    // The copy given up on frees its connection before another one is opened.
    clearTimeout(this.startTimer); this.engine?.destroy?.(); this.engine = null; this.video?.removeAttribute('src'); this.video?.load();
    if (this.session) { const old = this.session; this.session = ''; await api(`/api/session/${key(old)}`, undefined, 'DELETE').catch(() => {}); if (ticket !== this.version) return true; }
    if (left.length > 1) {
      // The server looks at all of them at once, so a dead copy is not tried before a living one.
      const { order = [] } = await api('/api/play/race', { k: item.k, sk: item.sk, exclude: [...this.tried] }, 'POST', signal).catch(() => ({} as RecordData)); if (ticket !== this.version) return true;
      const rank = new Map<number, number>(order.map((e: RecordData, i: number) => [e.alt, e.ok || e.untested ? i : 1000 + i])); left = left.sort((a, b) => (rank.get(a.alt) ?? 500) - (rank.get(b.alt) ?? 500));
    }
    const source = left[0]; this.alt = source.alt; this.offset = 0; this.data = {};
    try { await this.startExternal(start, source, signal); }
    catch (error) { if ((error as Error).name === 'AbortError' || ticket !== this.version) return true; await this.recover(start); }
    return true;
  }
  async startSession(start = this.position, mode = this.mode === 'transcode' ? 'transcode' : 'auto', url = this.url) {
    if (!this.item) return; this.way = mode === 'transcode' ? 'transcode' : 'auto';
    const ticket = this.version, old = this.session; this.session = '';
    if (old) await api(`/api/session/${key(old)}`, undefined, 'DELETE').catch(() => {});
    const data = await api('/api/play/session', { k: this.item.k, sk: this.item.sk, alt: this.alt, seek: start, mode, url, live: this.isCatchup ? false : undefined, audioLang: this.prefs().audioLang, audio: this.data.selectedAudio, height: this.quality || preferredQuality(this.prefs()), codecs: ['h264'], saver: dataSaverOn(this.prefs()) }, 'POST', this.abort?.signal);
    if (ticket !== this.version) { if (data.sessionId) void api(`/api/session/${key(data.sessionId)}`, undefined, 'DELETE'); return; }
    this.session = data.sessionId; this.data = data; this.offset = data.offset || 0; this.mode = data.mode; if (data.mode === 'transcode') this.way = 'transcode'; await this.attach(data.url, start);
  }
  /** Back (-1) or forward (1) by the profile's skip length; on live TV, within what this device kept. */
  skipBy(direction: number) { return this.skipSeconds(skipLength(this.prefs(), direction) * Math.sign(direction)); }
  async skipSeconds(delta: number) {
    if (!this.item || !this.video || !Number.isFinite(delta)) return;
    if (!isLive(this.item)) return this.seek(this.position + delta);
    const range = rewindMinutes() > 0 ? liveRange(this.video) : null; if (!range) return;
    this.video.currentTime = Math.max(range.start + 1, Math.min(range.end - 2, this.video.currentTime + delta));
  }
  /** Seconds behind the live edge (0 when at it, or not live). */
  get behindLive() { const v = this.video, range = v && this.item && isLive(this.item) ? liveRange(v) : null; return range ? Math.max(0, Math.round(range.end - v!.currentTime - 3)) : 0; }
  backToLive() { const v = this.video, range = v ? liveRange(v) : null; if (!v || !range) return; const edge = Number(this.engine?.liveSyncPosition); v.currentTime = Number.isFinite(edge) && edge > 0 ? edge : range.end - 3; if (v.paused) void v.play().catch(() => {}); }
  /** hls.js: while live TV is paused or behind, keep loading what follows, so it carries on from there. */
  private keepLiveBehind() {
    const hls = this.engine; if (!hls?.config || !this.video || !this.item || !isLive(this.item)) return;
    const keep = rewindMinutes() * 60, b = BUFFERS[bufferKind()], behind = keep > 0 && (this.video.paused || this.behindLive > 15);
    const want = behind ? Math.max(b.goal, keep) : b.goal;
    hls.config.maxBufferLength = want; hls.config.maxMaxBufferLength = Math.max(b.max, want); hls.config.maxBufferSize = (behind ? Math.max(b.mb, 250) : b.mb) * 1000 * 1000;
  }
  async seek(pos: number) { if (!this.video || (this.item && isLive(this.item)) || !Number.isFinite(pos)) return; const total = this.data.duration || (Number.isFinite(this.video.duration) ? this.offset + this.video.duration : this.item?.d); pos = Math.max(0, Number.isFinite(total) && total > 0 ? Math.min(pos, total) : pos); if (this.session && (pos < this.offset || pos > this.offset + this.video.duration)) await this.startSession(pos); else this.video.currentTime = Math.max(0, pos - this.offset); this.broadcastParty(); }
  toggle() { if (this.video?.paused) return this.video.play(); this.video?.pause(); }
  private async save(ended = false) { if (this.finished || !this.item || !this.video || this.item.t === 'live' || this.item.t === 'radio') return; const p = this.position, d = this.total; if (!Number.isFinite(d) || d <= 0) return; const it = this.item, progress = this.progress(); const rec = await api('/api/progress', { k: it.k, n: it.n, t: it.t, sk: it.sk, p: ended ? d : p, d }).catch(() => null); if (rec) { progress[it.k] = rec; this.onProgress?.(it.k, rec); } }
  async stop(handover = false) { const restore = !!this.layer && !this.previewMode && !handover; if (this.item && !this.previewMode && !isLive(this.item)) (window as any).TvApp?.watchNextChanged?.(); // (the TV's home screen row follows)
    this.version++; this.fallbackPending = undefined; this.abort?.abort(); clearInterval(this.timer); clearTimeout(this.autoHide); clearTimeout(this.startTimer); clearTimeout(this.zapTimer); this.zapSteps = 0; this.cues?.destroy(); this.cues = undefined; this.status = undefined; if (!handover) this.list = undefined; void this.save(); this.engine?.destroy?.(); this.engine = null; if (this.video) { if (document.pictureInPictureElement === this.video) void document.exitPictureInPicture().catch(() => {}); this.video.pause(); this.video.removeAttribute('src'); this.video.load(); } const session = this.session; this.session = ''; if (session) void api(`/api/session/${key(session)}`, undefined, 'DELETE').catch(() => {}); if (!handover) { this.onMini?.(false); if (restore && document.fullscreenElement && document.fullscreenElement === this.stage) void document.exitFullscreen().catch(() => {}); } this.layer?.remove(); this.dispose?.(); this.item = undefined; this.video = undefined; this.layer = undefined; this.data = {}; this.offset = 0; this.previewMode = false; this.playReady = false; this.statsStart = undefined; if (!document.querySelector('.player:not(.background-player)')) document.body.classList.remove('is-playing'); if (!handover) this.onPresence?.(null); if (restore) this.onStop?.(); }
  private showControls(restoreFocus = false) {
    if (this.previewMode || !this.layer?.isConnected) return;
    const layer = this.layer;
    for (const controls of Array.from(layer.querySelectorAll<HTMLElement>('.player-top,.player-controls'))) { (controls as HTMLElement & { inert: boolean }).inert = false; controls.removeAttribute('inert'); controls.removeAttribute('aria-hidden'); }
    layer.classList.add('controls-visible'); clearTimeout(this.autoHide);
    if (restoreFocus) { const target = this.controlFocus?.isConnected && layer.contains(this.controlFocus) && !this.controlFocus.hidden ? this.controlFocus : layer.querySelector<HTMLElement>('[data-control=playPause]'); target?.focus({ preventScroll: true }); }
    clearTimeout(this.autoHide);
    this.autoHide = setTimeout(() => {
      if (this.layer !== layer || !this.video || this.video.paused || document.querySelector('dialog[open]')) return;
      const focused = document.activeElement as HTMLElement;
      if (layer.contains(focused) && !focused.closest?.('.player-cue')) { if (focused !== layer) this.controlFocus = focused; if (!this.cues?.focus() && focused !== layer) layer.focus({ preventScroll: true }); }
      for (const controls of Array.from(layer.querySelectorAll<HTMLElement>('.player-top,.player-controls'))) { (controls as HTMLElement & { inert: boolean }).inert = true; controls.setAttribute('inert', ''); controls.setAttribute('aria-hidden', 'true'); }
      layer.classList.remove('controls-visible');
    }, 5000);
  }
  private keydown(e: KeyboardEvent) { if (this.previewMode || !this.video || document.querySelector('dialog[open]') || (this.container && !this.container.contains(document.activeElement))) return; const code = e.keyCode; if (isBackKey(e)) { if (this.layer?.classList.contains('mini')) return; e.preventDefault(); if (!this.cues?.back()) void this.stop(); return; }
    if (['Enter', ' '].includes(e.key) && (e.target as Element | null)?.closest?.('.player-cue')) return;
    if (this.layer?.dataset.zaps === 'true' && !this.layer.classList.contains('mini')) {
      const step = ['ChannelUp', 'PageUp'].includes(e.key) || code === 427 || code === 33 ? 1 : ['ChannelDown', 'PageDown'].includes(e.key) || code === 428 || code === 34 ? -1 : 0;
      if (step) { e.preventDefault(); void this.zap(step).catch(notifyError); return; }
      if (code === 10190) { const last = this.recent.find(c => c.k !== this.item?.k); if (last) void this.tune(last).catch(notifyError); return; }
    }
    if (['MediaPlayPause', ' '].includes(e.key) || code === 10252) { e.preventDefault(); void this.toggle(); } else if (!e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'p' || e.key === 'P') && !isTelevision() && !(e.target as Element | null)?.closest?.('input,textarea,select')) { e.preventDefault(); void this.pip().catch(notifyError); } else if (e.key === 'MediaPlay' || code === 415) void this.video.play(); else if (e.key === 'MediaPause' || code === 19) this.video.pause(); else if (e.key === 'MediaStop' || code === 413) void this.stop(); else if (e.key === 'MediaFastForward' || code === 417) void this.skipBy(1); else if (e.key === 'MediaRewind' || code === 412) void this.skipBy(-1); this.showControls(); }
  private async tracks(kind: 'audio' | 'subs') {
    if (!this.item || !this.video) return;
    const hls = this.engine, nativeAudio = (this.video as any).audioTracks;
    const tracks = kind === 'audio' ? (hls?.audioTracks?.length ? hls.audioTracks : this.data.audio?.length ? this.data.audio : Array.from(nativeAudio || [])) : (hls?.subtitleTracks?.length ? hls.subtitleTracks : this.data.subs?.length ? this.data.subs : Array.from(this.video.textTracks || []));
    await modal(kind === 'audio' ? 'audio' : 'subtitles', (body, close) => {
      if (kind === 'subs') body.append(button('off', () => { if (hls) hls.subtitleTrack = -1; for (const track of Array.from(this.video!.textTracks)) track.mode = 'disabled'; close(); }));
      for (const [i, track] of tracks.entries()) { const label = track.name || track.label || track.lang || number(i + 1); const b = el('button', { type: 'button', class: 'button block', content: label, onclick: async () => { try { if (kind === 'audio') { if (hls?.audioTracks) hls.audioTrack = i; else if (nativeAudio?.length) { for (let n = 0; n < nativeAudio.length; n++) nativeAudio[n].enabled = n === i; } else { this.data.selectedAudio = track.i ?? i; await this.startSession(this.position); } } else if (hls?.subtitleTracks) hls.subtitleTrack = i; else if (this.video!.textTracks?.length && !this.data.subs?.length) { for (let n = 0; n < this.video!.textTracks.length; n++) this.video!.textTracks[n].mode = n === i ? 'showing' : 'disabled'; } else this.subtitle(`/api/subs/${key(this.item!.k)}/${track.i ?? i}`, label); close(); } catch (e) { notifyError(e); } } }); body.append(b); }
      if (!tracks.length) body.append(el('p', { text: 'tracks.none' }));
      if (kind === 'subs' && !isLive(this.item!) && this.capabilities().subtitles) body.append(button('subtitles.search', async () => { close(); await this.searchSubtitles(); }, 'search'));
    });
  }
  /** Does what plays already have subtitles in this language (from the stream, the file, or added)? */
  private hasSubtitles(lang: string) {
    const same = (code: unknown) => String(code || '').slice(0, 2).toLowerCase() === lang;
    return Array.from(this.video?.textTracks || []).some(track => same(track.language)) || (this.engine?.subtitleTracks || []).some((track: any) => same(track.lang)) || (this.data.subs || []).some((track: any) => same(track.lang));
  }
  /**
   * Settings → Playback → Fetch subtitles automatically: the free sources ~15 seconds in; if they have nothing, the
   * costly one (a few downloads a day) once 3 minutes have been watched, so quick peeks don't use it up. As in Legacy.
   */
  private autoSubtitles(item: Item, ticket: number) {
    const prefs = this.prefs(), caps = this.capabilities();
    if ((item.t !== 'movie' && item.t !== 'episode') || !prefs.autoFetchSubs || prefs.subsMode === 'off' || !(caps.subtitles || caps.opensubtitles)) return;
    const lang = String(prefs.subLang || locale()).slice(0, 2).toLowerCase();
    const still = () => ticket === this.version && this.item === item && !!this.video;
    const fetchSome = async (costly: boolean) => {
      const r = await api('/api/opensubs/auto', { k: item.k, lang, costly, dur: Math.round(this.total) || undefined }).catch(() => null);
      if (!r?.url || !still() || this.hasSubtitles(lang)) return false;
      this.subtitle(r.url, [r.lang, r.from].filter(Boolean).join(' · ') || t('subtitles'));
      notice(r.unsure ? 'subtitles.autoUnsure' : 'subtitles.autoFound');
      return true;
    };
    setTimeout(async () => {
      if (!still() || this.hasSubtitles(lang) || await fetchSome(false)) return;
      let watched = 0;
      const tick = setInterval(() => { if (!still()) { clearInterval(tick); return; } if (this.video!.paused) return; watched += 5; if (watched < 165) return; clearInterval(tick); if (!this.hasSubtitles(lang)) void fetchSome(true); }, 5000);
    }, 15000);
  }
  private subtitle(url: string, label: string) { if (!this.video) return; this.video.querySelectorAll('track').forEach(n => n.remove()); const track = el('track', { kind: 'subtitles', src: url, srclang: this.prefs().subLang || locale(), label, default: true }); this.video.append(track); track.addEventListener('load', () => { track.track.mode = 'showing'; }); }
  private async searchSubtitles() { const data = await api(`/api/opensubs/search?k=${key(this.item!.k)}&langs=${key(this.prefs().subLang || locale())}`); await modal('subtitles.search', (body, close) => { for (const sub of data.list || []) body.append(el('button', { class: 'button block', content: sub.name || sub.release || sub.lang, onclick: async () => { try { const file = await api('/api/opensubs/get', { k: this.item!.k, ...sub }); this.subtitle(file.url, sub.lang); close(); } catch (e) { notifyError(e); } } })); if (!(data.list || []).length) body.append(el('p', { text: 'empty' })); }); }
  private async sources() { if (!this.item) return; const d = await api('/api/play/sources', { k: this.item.k, origin: location.origin }); await modal('sources', (body, close) => { for (const s of d.sources) body.append(el('button', { class: 'button block', disabled: s.busy || !!s.bump?.length, content: s.name || String(s.alt + 2), onclick: () => { const position = this.item && isLive(this.item) ? 0 : this.position, external = this.mode === 'direct' || this.mode === 'relay'; this.alt = s.alt; this.copies = d.sources; this.tried.clear(); close(); void (external ? this.startExternal(position, s, this.abort?.signal) : this.startSession(position)).catch(error => { if (error?.name !== 'AbortError') return this.fallback(position); }).catch(notifyError); } })); }); }
  private settings() { return modal('quality', (body, close) => {
    const quality = select('quality', [{ value: '0', label: 'automatic' }, ...[2160, 1080, 720, 480].map(h => ({ value: String(h), text: `${h}p` }))], String(this.quality), async v => { this.quality = Number(v); close(); await this.startSession(this.position, v === '0' ? 'auto' : 'transcode'); });
    quality.disabled = !this.capabilities().ffmpeg;
    const speed = select('speed', [.5, .75, 1, 1.25, 1.5, 2].map(n => ({ value: String(n), text: `${number(n)}×` })), String(this.video?.playbackRate || 1), v => { if (this.video) this.video.playbackRate = Number(v); });
    speed.disabled = !!this.item && isLive(this.item);
    body.append(field('quality', quality), field('speed', speed));
  }); }
  /** What fills the screen outlives each video, so the next one stays full screen. */
  private get stage() { return this.container || document.getElementById('playback'); }
  private async fullscreen() { if (document.fullscreenElement) await document.exitFullscreen(); else await this.stage?.requestFullscreen?.(); }
  private async pip() { if (!this.video || !document.pictureInPictureEnabled || typeof (this.video as any).requestPictureInPicture !== 'function') return; if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return; } if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); await (this.video as any).requestPictureInPicture(); }
  async cast() { if (!this.item) return; await script('https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'); if (!window.cast?.framework) throw new Error(t('cast.unavailable')); const context = window.cast.framework.CastContext.getInstance(); context.setOptions({ receiverApplicationId: 'CC1AD845', autoJoinPolicy: 'origin_scoped' }); await context.requestSession(); const media = await api('/api/play/external', { k: this.item.k, alt: this.alt }); const chromeCast = (window as any).chrome.cast; const info = new chromeCast.media.MediaInfo(media.url, /m3u8/.test(media.url) ? 'application/x-mpegURL' : 'video/mp4'); const request = new chromeCast.media.LoadRequest(info); request.currentTime = this.position; await context.getCurrentSession().loadMedia(request); }
  applyParty(state: RecordData) { if (!this.video) return; this.applyingParty = true; setTimeout(() => { this.applyingParty = false; }, 250); if (Math.abs(this.position - state.pos) > 2) void this.seek(state.pos); if (state.playing) void this.video.play().catch(() => {}); else this.video.pause(); }
  private broadcastParty() { if (this.party && this.video && !this.applyingParty) void api(`/api/party/${key(this.party)}/state`, { playing: !this.video.paused, pos: this.position }).catch(() => {}); }
}
