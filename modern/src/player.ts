import { createRoot, createEffect, createSignal, onCleanup } from 'solid-js';
import { api, key } from './api';
import { el, button, field, select, modal, notifyError, live, notice, icon } from './dom';
import { duration, t, locale, message, number, clock } from './i18n';
import { isTelevision } from './platform';
import { playbackEnd } from './playback-time';
import type { Item, RecordData } from './types';
import { isLive, programmeFeed, programmeInfo } from './programmes';
import { isBackKey } from './remote-back';
declare global { interface Window { Hls: any; mpegts: any; shaka: any; cast: any; __onGCastApiAvailable?: (available: boolean) => void } }
const scripts = new Map<string, Promise<void>>();
function script(src: string) { let p = scripts.get(src); if (!p) { p = new Promise<void>((resolve, reject) => { const s = el('script', { src }); s.onload = () => resolve(); s.onerror = reject; document.head.append(s); }); scripts.set(src, p); } return p; }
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
  private abort?: AbortController;
  private previewMode = false;
  private playReady = false;
  private markedPlayed = false;
  private statsStart?: () => void;
  onStop?: () => void;
  onMini?: (mini: boolean) => void;
  onNext?: () => void;
  onStarted?: (item: Item) => void;
  onProgress?: (k: string, value: RecordData) => void;
  onPresence?: (playing: RecordData | null) => void;
  private keyListener = (e: KeyboardEvent) => this.keydown(e);
  constructor(private prefs: () => RecordData, private progress: () => RecordData, private container?: HTMLElement, private capabilities: () => RecordData = () => ({})) { document.addEventListener('keydown', this.keyListener); }
  destroy() { document.removeEventListener('keydown', this.keyListener); return this.stop(); }
  get position() { return this.offset + (this.video?.currentTime || 0); }
  get previewing() { return this.previewMode; }
  private markStarted() { if (this.previewMode || this.markedPlayed || !this.item || !this.playReady) return; this.markedPlayed = true; const item = this.item; void api('/api/played', { k: item.k, n: item.n, t: item.t, sk: item.sk }).catch(() => {}); this.onStarted?.(item); }
  promote() {
    if (!this.previewMode || !this.layer || !this.video) return;
    this.previewMode = false; this.layer.classList.remove('background-player'); this.layer.removeAttribute('aria-hidden'); (this.layer as HTMLElement & { inert: boolean }).inert = false;
    document.getElementById('playback')!.append(this.layer); document.body.classList.add('is-playing'); this.video.muted = !!this.prefs().muted; this.video.defaultMuted = this.video.muted;
    this.markStarted(); if (this.playReady) this.statsStart?.(); this.showControls(); (this.layer.querySelector('.player-top button') as HTMLElement)?.focus();
  }
  async play(item: Item, options: RecordData = {}) {
    await this.stop(); const ticket = ++this.version;
    this.previewMode = !!options.preview; this.playReady = false; this.markedPlayed = false;
    this.item = item; this.isCatchup = item.t === 'catchup'; this.alt = options.alt ?? -1; this.offset = 0;
    this.startedAt = Date.now(); this.statsId = '';
    this.abort = new AbortController(); const signal = this.abort.signal;
    const liveStream = isLive(item), resume = liveStream ? 0 : options.start ?? this.progress()[item.k]?.p ?? 0;
    createRoot(dispose => {
      this.dispose = dispose;
      const [paused, setPaused] = createSignal(true);
      const video = this.video = el('video', { playsinline: true, autoplay: true, preload: 'auto', class: 'video' });
      video.volume = this.prefs().volume ?? 1; video.muted = !!this.prefs().muted;
      const close = button('back', () => this.stop(), 'back', 'icon-button');
      this.layer = el('section', { class: 'player', 'data-focus-scope': 'player', label: 'player', tabindex: -1 }, video,
        el('div', { class: 'player-top' }, el('div', {}, el('strong', { content: item.et || item.n }), live(() => liveStream ? t('live') : [item.y, item.d ? duration(item.d) : ''].filter(Boolean).join(' · '))), close));
      this.layer.dataset.seekable = String(!liveStream);
      const seek = el('input', { type: 'range', min: 0, max: item.d || 100, value: resume, step: 1, label: 'seek', class: 'seek', oninput: () => { this.seek(Number(seek.value)); } });
      seek.hidden = liveStream;
      const elapsed = el('span'), ending = el('span', { class: 'player-ending', hidden: true });
      const time = el('span', { class: 'player-time' }, liveStream ? live(() => t('live')) : elapsed, ending);
      const updateTime = () => { if (liveStream) return; const total = this.data.duration || item.d || video.duration; seek.hidden = !Number.isFinite(total) || total <= 0; seek.max = String(Number.isFinite(total) ? total : 100); seek.value = String(this.position); seek.style.setProperty('--seek-progress', `${Number.isFinite(total) && total > 0 ? Math.min(100, this.position / total * 100) : 0}%`); seek.setAttribute('aria-valuetext', `${duration(this.position, true)} / ${Number.isFinite(total) && total > 0 ? duration(total, true) : ''}`); elapsed.textContent = Number.isFinite(total) && total > 0 ? `${duration(this.position, true)} / ${duration(total, true)}` : duration(this.position, true); const end = playbackEnd(total, this.position, video.playbackRate); ending.hidden = end === undefined; ending.textContent = end === undefined ? '' : t('player.endsAt', { time: clock(end) }); };
      video.addEventListener('timeupdate', () => { updateTime(); if (!liveStream && Date.now() - this.lastProgress > 15000) { this.lastProgress = Date.now(); void this.save(); } });
      video.addEventListener('loadedmetadata', updateTime); updateTime();
      video.addEventListener('ratechange', updateTime); createEffect(() => { locale(); updateTime(); });
      const clockTimer = setInterval(updateTime, 15000); onCleanup(() => clearInterval(clockTimer));
      seek.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); void this.seek(this.position + (e.key === 'ArrowRight' ? 10 : -10)).then(updateTime).catch(notifyError); this.showControls(); } });
      video.addEventListener('ended', () => { if (!this.previewMode) { void this.save(true); this.onNext?.(); } });
      let statsRequested = false;
      this.statsStart = () => { if (!this.previewMode && !this.statsId && !statsRequested) { statsRequested = true; void api('/api/stats/play', { k: item.k, alt: this.alt, route: this.mode === 'direct' ? 'direct' : 'server', ms: Date.now() - this.startedAt, started: true }).then(d => { if (ticket === this.version) this.statsId = d.id; }).catch(() => {}); } };
      video.addEventListener('playing', () => { this.layer?.classList.add('preview-ready'); this.statsStart?.(); });
      video.addEventListener('pause', () => { setPaused(true); void this.save(); this.broadcastParty(); this.showControls(); }); video.addEventListener('play', () => { setPaused(false); this.broadcastParty(); this.showControls(); });
      video.addEventListener('error', () => { void this.fallback(this.position || resume).catch(notifyError); });
      const skip = (forward: boolean) => el('button', { type: 'button', class: 'button skip-button', label: forward ? 'forward' : 'backward', onclick: () => { void this.seek(this.position + (forward ? 10 : -10)).catch(notifyError); this.showControls(); } }, icon(forward ? 'next' : 'back'), live(() => t('player.skipSeconds', { seconds: (forward ? '+' : '−') + number(10) })));
      const control = (id: string, action: () => unknown, symbol: string) => { const b = button(id, action, symbol, 'icon-button'); createEffect(() => { b.setAttribute('aria-label', t(id)); b.title = t(id); }); return b; };
      const audio = control('audio', () => this.tracks('audio'), 'audio'), subs = control('subtitles', () => this.tracks('subs'), 'globe');
      const quality = control('quality', () => this.settings(), 'settings'), sources = control('sources', () => this.sources(), 'series');
      const sound = control('player.mute', () => { video.muted = !video.muted; }, 'volume');
      const updateSound = () => { const id = video.muted ? 'player.unmute' : 'player.mute'; sound.dataset.control = id; sound.setAttribute('aria-label', t(id)); sound.title = t(id); sound.querySelector('svg')?.replaceWith(icon(video.muted ? 'mute' : 'volume')); };
      video.addEventListener('volumechange', updateSound); createEffect(updateSound);
      const casting = control('cast', () => this.cast(), 'cast'), fullscreen = control('fullscreen', () => this.fullscreen(), 'full');
      sources.disabled = true;
      casting.hidden = !(window as any).chrome || !!(window as any).TvApp;
      fullscreen.hidden = !this.layer.requestFullscreen || document.fullscreenEnabled === false || isTelevision();
      const updateOptions = () => { audio.disabled = (this.engine?.audioTracks?.length || this.data.audio?.length || (video as any).audioTracks?.length || 0) < 2; subs.disabled = !this.engine?.subtitleTracks?.length && !this.data.subs?.length && !video.textTracks?.length && (liveStream || !this.capabilities().subtitles); quality.disabled = liveStream && !this.capabilities().ffmpeg; };
      updateOptions(); for (const event of ['loadedmetadata', 'playing', 'canplay']) video.addEventListener(event, updateOptions);
      this.layer.addEventListener('player-options', updateOptions);
      video.textTracks?.addEventListener?.('addtrack', updateOptions); video.textTracks?.addEventListener?.('removetrack', updateOptions);
      const controlName = el('span', { class: 'player-control-name' });
      const minimize = control('miniPlayer', () => this.minimize(), 'grid'); minimize.hidden = !!this.container;
      const playPause = button('playPause', () => this.toggle(), 'play', 'icon-button primary');
      createEffect(() => { const id = paused() ? 'play' : 'player.pause'; playPause.setAttribute('aria-label', t(id)); playPause.replaceChildren(icon(paused() ? 'play' : 'pause'), el('span', { class: 'sr-only', content: t(id) })); });
      const controls = el('div', { class: 'player-controls' }, seek, controlName, el('div', { class: 'player-buttons' },
        !liveStream ? skip(false) : null,
        playPause,
        !liveStream ? skip(true) : null, time,
        sound, audio, subs, quality, sources, casting, fullscreen,
        minimize));
      if (liveStream) { const feed = programmeFeed(signal); feed.watch([item]); controls.prepend(programmeInfo(item, () => feed.current(item))); createEffect(() => { const p = feed.current(item); ending.hidden = !p; ending.textContent = p ? t('player.endsAt', { time: clock(p.e) }) : ''; }); }
      this.layer.append(controls); (options.host || this.container || document.getElementById('playback')!).append(this.layer);
      this.layer.append(button('player.return', () => this.expand(), 'full', 'mini-return'));
      if (this.previewMode) { this.layer.classList.add('background-player'); this.layer.setAttribute('aria-hidden', 'true'); (this.layer as HTMLElement & { inert: boolean }).inert = true; }
      else { document.body.classList.add('is-playing'); this.layer.focus(); }
      this.layer.addEventListener('pointermove', () => this.showControls()); this.layer.addEventListener('focusin', e => { if (e.target !== this.layer) this.showControls(); });
      this.layer.addEventListener('player-wake', e => { this.showControls(true); if ((e as CustomEvent).detail === 'timeline' && !seek.hidden) seek.focus(); });
      this.layer.addEventListener('player-activity', () => this.showControls());
      this.layer.addEventListener('player-seek', e => { void this.seek(this.position + Number((e as CustomEvent).detail)).catch(notifyError); this.showControls(); });
      this.layer.addEventListener('player-expand', () => this.expand());
      this.layer.addEventListener('focusin', e => { const target = e.target as HTMLElement; controlName.textContent = target.closest('.player-buttons') ? target.getAttribute('aria-label') || t(target.dataset.control || '') : ''; });
      video.addEventListener('click', () => { if (this.layer?.classList.contains('mini')) this.expand(); });
      this.layer.addEventListener('player-sources', e => { sources.disabled = Number((e as CustomEvent).detail) < 2; });
    });
    try {
      if (item.lk) { const { prompt } = await import('./dom'); const pin = await prompt('parental.pin', 'password'); if (pin === null) return this.stop(); await api('/api/parental/unlock', { pin }, 'POST', signal); }
      const copies = await api('/api/play/sources', { k: item.k, sk: item.sk, origin: location.origin }, 'POST', signal);
      if (ticket !== this.version) return;
      if (copies.allBusy) throw new Error(t('sources.busy'));
      this.layer?.dispatchEvent(new CustomEvent('player-sources', { detail: copies.sources.filter((s: any) => !s.busy && !s.bump?.length).length }));
      const source = options.alt !== undefined ? copies.sources.find((s: any) => s.alt === options.alt) : copies.sources.find((s: any) => !s.busy && !s.bump?.length);
      if (!source) throw new Error(t('sources.busy'));
      this.alt = source.alt;
      if (options.url || options.mode || this.prefs().quality === 'transcode') await this.startSession(resume, options.mode || 'auto', options.url);
      else await this.startExternal(resume, source, signal);
      if (ticket !== this.version) return;
      this.playReady = true; this.markStarted();
      this.onPresence?.({ k: item.k, n: item.n, pos: this.position, alt: this.alt });
      this.timer = setInterval(() => { if (this.session) void api(`/api/session/${key(this.session)}/ping`, {}).catch(() => {}); this.onPresence?.({ k: this.item?.k, n: this.item?.n, pos: this.position, alt: this.alt }); const video = this.video; if (this.statsId && video && !video.paused) void api('/api/stats/watch', { id: this.statsId, sec: 20 }).catch(() => {}); if (video && this.conn) { const quality = video.getVideoPlaybackQuality?.(); void api('/api/presence/stats', { conn: this.conn, s: { route: this.mode, w: video.videoWidth, h: video.videoHeight, frames: quality?.totalVideoFrames || 0, dropped: quality?.droppedVideoFrames || 0, buf: video.buffered.length ? Math.max(0, video.buffered.end(video.buffered.length - 1) - video.currentTime) : 0 } }).catch(() => {}); } }, 20000);
      this.showControls();
    } catch (error) { if ((error as Error).name !== 'AbortError' && ticket === this.version) { if (!this.previewMode) notifyError(error); await this.stop(); } }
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
    const ticket = this.version;
    if (!this.item) return;
    if (!this.canDirect(undefined, source)) { await this.startRelay(start, signal); return; }
    const { url } = await api('/api/play/external', { k: this.item.k, alt: this.alt }, 'POST', signal);
    if (ticket !== this.version) return;
    if (!this.canDirect(url, source)) { await this.startRelay(start, signal); return; }
    this.mode = 'direct';
    await this.attach(url, start);
  }
  private async startRelay(start: number, signal?: AbortSignal) {
    const ticket = this.version;
    if (!this.item) return;
    this.mode = 'relay';
    try {
      const data = await api('/api/play/relay', { k: this.item.k, sk: this.item.sk, alt: this.alt, sniff: true }, 'POST', signal);
      if (ticket === this.version) await this.attach(data.url, start, data.kind);
      return;
    } catch (error) {
      if ((error as Error).name === 'AbortError' || ticket !== this.version) throw error;
    }
    if (this.capabilities().routing === 'direct-only') { notice('error.playback', true); return; }
    await this.startSession(start);
  }
  private async attach(url: string, start = 0, kind = '') {
    const video = this.video!, ticket = this.version;
    const resolved = new URL(url, location.href).href;
    const mixedHttp = location.protocol === 'https:' && /^http:/i.test(resolved);
    this.engine?.destroy?.(); this.engine = null; video.removeAttribute('src'); video.load();
    if ((kind === 'hls' || /\.m3u8(?:[?]|$)/i.test(resolved)) && !video.canPlayType('application/vnd.apple.mpegurl')) {
      await script('/vendor/hls.min.js'); if (ticket !== this.version) return;
      if (!window.Hls.isSupported()) throw new Error(t('error.playback'));
      const hls = this.engine = new window.Hls({ maxBufferLength: 25, backBufferLength: 15, maxMaxBufferLength: 45, startPosition: Math.max(0, start - this.offset), enableWorker: !mixedHttp });
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => { const audio = hls.audioTracks?.findIndex((a: any) => a.lang?.startsWith(this.prefs().audioLang)); if (audio >= 0 && this.prefs().audioLang) hls.audioTrack = audio; const sub = hls.subtitleTracks?.findIndex((a: any) => a.lang?.startsWith(this.prefs().subLang)); if (sub >= 0 && this.prefs().subsMode === 'always') hls.subtitleTrack = sub; void this.playVideo(video); });
      hls.on(window.Hls.Events.ERROR, (_: any, d: any) => { if (d.fatal && ticket === this.version && this.engine === hls) void this.fallback(this.position || start).catch(notifyError); });
      hls.loadSource(resolved); hls.attachMedia(video);
    } else if (kind === 'ts' || /\.ts(?:[?]|$)/i.test(resolved)) {
      await script('/vendor/mpegts.js'); if (ticket !== this.version) return;
      if (!window.mpegts?.isSupported()) { await this.startSession(start); return; }
      const live = this.item?.t === 'live';
      const engine = this.engine = window.mpegts.createPlayer({ type: 'mpegts', url: resolved, isLive: live }, { enableWorker: !mixedHttp, lazyLoad: !live, autoCleanupSourceBuffer: true });
      engine.on(window.mpegts.Events.ERROR, () => { if (ticket === this.version && this.engine === engine) void this.fallback(this.position || start).catch(notifyError); });
      engine.attachMediaElement(video); engine.load(); await this.playVideo(video);
    } else if (kind === 'dash' || /\.mpd(?:[?]|$)/i.test(resolved)) {
      await script('/vendor/shaka-player.compiled.js'); if (ticket !== this.version) return;
      const engine = this.engine = new window.shaka.Player();
      engine.addEventListener('error', () => { if (ticket === this.version && this.engine === engine) void this.fallback(this.position || start).catch(notifyError); });
      await engine.attach(video); await engine.load(resolved, start); await this.playVideo(video);
    } else { video.src = resolved; video.addEventListener('loadedmetadata', () => { if (start > this.offset && Number.isFinite(video.duration)) video.currentTime = start - this.offset; }, { once: true }); await this.playVideo(video); }
  }
  private fallback(start: number): Promise<void> {
    if (this.fallbackPending) return this.fallbackPending;
    const ticket = this.version;
    const work = async () => {
      if (!this.item) return;
      if (this.mode === 'direct') {
        await this.startRelay(start, this.abort?.signal);
        return;
      }
      if (ticket !== this.version) return;
      if (this.mode === 'transcode' || this.capabilities().routing === 'direct-only') { notice('error.playback', true); return; }
      await this.startSession(start, this.mode === 'remux' ? 'transcode' : 'auto');
    };
    this.fallbackPending = work().finally(() => { if (ticket === this.version) this.fallbackPending = undefined; }); return this.fallbackPending;
  }
  async startSession(start = this.position, mode = 'auto', url?: string) {
    if (!this.item) return;
    const ticket = this.version, old = this.session; this.session = '';
    if (old) await api(`/api/session/${key(old)}`, undefined, 'DELETE').catch(() => {});
    const data = await api('/api/play/session', { k: this.item.k, sk: this.item.sk, alt: this.alt, seek: start, mode, url, live: this.isCatchup ? false : undefined, audioLang: this.prefs().audioLang, audio: this.data.selectedAudio, height: this.quality, codecs: ['h264'], saver: !!this.prefs().dataSaver }, 'POST', this.abort?.signal);
    if (ticket !== this.version) { if (data.sessionId) void api(`/api/session/${key(data.sessionId)}`, undefined, 'DELETE'); return; }
    this.session = data.sessionId; this.data = data; this.offset = data.offset || 0; this.mode = data.mode; await this.attach(data.url, start);
  }
  async seek(pos: number) { if (!this.video || (this.item && isLive(this.item)) || !Number.isFinite(pos)) return; const total = this.data.duration || (Number.isFinite(this.video.duration) ? this.offset + this.video.duration : this.item?.d); pos = Math.max(0, Number.isFinite(total) && total > 0 ? Math.min(pos, total) : pos); if (this.session && (pos < this.offset || pos > this.offset + this.video.duration)) await this.startSession(pos); else this.video.currentTime = Math.max(0, pos - this.offset); this.broadcastParty(); }
  toggle() { if (this.video?.paused) return this.video.play(); this.video?.pause(); }
  private async save(ended = false) { if (!this.item || !this.video || this.item.t === 'live' || this.item.t === 'radio') return; const p = this.position, d = this.data.duration || this.item.d || this.video.duration; if (!Number.isFinite(d)) return; const it = this.item, progress = this.progress(); const rec = await api('/api/progress', { k: it.k, n: it.n, t: it.t, sk: it.sk, p: ended ? d : p, d }).catch(() => null); if (rec) { progress[it.k] = rec; this.onProgress?.(it.k, rec); } }
  async stop() { const restore = !!this.layer && !this.previewMode; this.version++; this.fallbackPending = undefined; this.abort?.abort(); clearInterval(this.timer); clearTimeout(this.autoHide); void this.save(); this.engine?.destroy?.(); this.engine = null; if (this.video) { this.video.pause(); this.video.removeAttribute('src'); this.video.load(); } const session = this.session; this.session = ''; if (session) void api(`/api/session/${key(session)}`, undefined, 'DELETE').catch(() => {}); this.onMini?.(false); this.layer?.remove(); this.dispose?.(); this.item = undefined; this.video = undefined; this.layer = undefined; this.data = {}; this.offset = 0; this.previewMode = false; this.playReady = false; this.statsStart = undefined; if (!document.querySelector('.player:not(.background-player)')) document.body.classList.remove('is-playing'); this.onPresence?.(null); if (restore) this.onStop?.(); }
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
      if (layer.contains(focused) && focused !== layer) { this.controlFocus = focused; layer.focus({ preventScroll: true }); }
      for (const controls of Array.from(layer.querySelectorAll<HTMLElement>('.player-top,.player-controls'))) { (controls as HTMLElement & { inert: boolean }).inert = true; controls.setAttribute('inert', ''); controls.setAttribute('aria-hidden', 'true'); }
      layer.classList.remove('controls-visible');
    }, 5000);
  }
  private keydown(e: KeyboardEvent) { if (this.previewMode || !this.video || document.querySelector('dialog[open]') || (this.container && !this.container.contains(document.activeElement))) return; const code = e.keyCode; if (isBackKey(e)) { if (this.layer?.classList.contains('mini')) return; e.preventDefault(); void this.stop(); return; } if (['MediaPlayPause', ' '].includes(e.key) || code === 10252) { e.preventDefault(); void this.toggle(); } else if (e.key === 'MediaPlay' || code === 415) void this.video.play(); else if (e.key === 'MediaPause' || code === 19) this.video.pause(); else if (e.key === 'MediaStop' || code === 413) void this.stop(); else if (e.key === 'MediaFastForward' || code === 417) void this.seek(this.position + 10); else if (e.key === 'MediaRewind' || code === 412) void this.seek(this.position - 10); this.showControls(); }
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
  private subtitle(url: string, label: string) { if (!this.video) return; this.video.querySelectorAll('track').forEach(n => n.remove()); const track = el('track', { kind: 'subtitles', src: url, srclang: this.prefs().subLang || locale(), label, default: true }); this.video.append(track); track.addEventListener('load', () => { track.track.mode = 'showing'; }); }
  private async searchSubtitles() { const data = await api(`/api/opensubs/search?k=${key(this.item!.k)}&langs=${key(this.prefs().subLang || locale())}`); await modal('subtitles.search', (body, close) => { for (const sub of data.list || []) body.append(el('button', { class: 'button block', content: sub.name || sub.release || sub.lang, onclick: async () => { try { const file = await api('/api/opensubs/get', { k: this.item!.k, ...sub }); this.subtitle(file.url, sub.lang); close(); } catch (e) { notifyError(e); } } })); if (!(data.list || []).length) body.append(el('p', { text: 'empty' })); }); }
  private async sources() { if (!this.item) return; const d = await api('/api/play/sources', { k: this.item.k, origin: location.origin }); await modal('sources', (body, close) => { for (const s of d.sources) body.append(el('button', { class: 'button block', disabled: s.busy || !!s.bump?.length, content: s.name || String(s.alt + 2), onclick: () => { this.alt = s.alt; close(); if (this.mode === 'direct' || this.mode === 'relay') void this.startExternal(this.position, s, this.abort?.signal).catch(notifyError); else void this.startSession(this.position).catch(notifyError); } })); }); }
  private settings() { return modal('quality', (body, close) => {
    const quality = select('quality', [{ value: '0', label: 'automatic' }, ...[2160, 1080, 720, 480].map(h => ({ value: String(h), text: `${h}p` }))], String(this.quality), async v => { this.quality = Number(v); close(); await this.startSession(this.position, v === '0' ? 'auto' : 'transcode'); });
    quality.disabled = !this.capabilities().ffmpeg;
    const speed = select('speed', [.5, .75, 1, 1.25, 1.5, 2].map(n => ({ value: String(n), text: `${number(n)}×` })), String(this.video?.playbackRate || 1), v => { if (this.video) this.video.playbackRate = Number(v); });
    speed.disabled = !!this.item && isLive(this.item);
    body.append(field('quality', quality), field('speed', speed));
  }); }
  private async fullscreen() { if (document.fullscreenElement) await document.exitFullscreen(); else await this.layer?.requestFullscreen?.(); }
  async cast() { if (!this.item) return; await script('https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1'); if (!window.cast?.framework) throw new Error(t('cast.unavailable')); const context = window.cast.framework.CastContext.getInstance(); context.setOptions({ receiverApplicationId: 'CC1AD845', autoJoinPolicy: 'origin_scoped' }); await context.requestSession(); const media = await api('/api/play/external', { k: this.item.k, alt: this.alt }); const chromeCast = (window as any).chrome.cast; const info = new chromeCast.media.MediaInfo(media.url, /m3u8/.test(media.url) ? 'application/x-mpegURL' : 'video/mp4'); const request = new chromeCast.media.LoadRequest(info); request.currentTime = this.position; await context.getCurrentSession().loadMedia(request); }
  applyParty(state: RecordData) { if (!this.video) return; this.applyingParty = true; setTimeout(() => { this.applyingParty = false; }, 250); if (Math.abs(this.position - state.pos) > 2) void this.seek(state.pos); if (state.playing) void this.video.play().catch(() => {}); else this.video.pause(); }
  private broadcastParty() { if (this.party && this.video && !this.applyingParty) void api(`/api/party/${key(this.party)}/state`, { playing: !this.video.paused, pos: this.position }).catch(() => {}); }
}
