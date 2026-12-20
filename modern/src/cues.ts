import { createRoot, createSignal } from 'solid-js';
import { api, key } from './api';
import { el, icon, live } from './dom';
import { number, t } from './i18n';
import { picture } from './virtual';
import type { Item, RecordData } from './types';
export type Span = { start: number; end: number };
export type Markers = { intro?: Span | null; credits?: Span | null };
export type Cue = 'intro' | 'credits' | 'next';
export const COUNTDOWN = 10;
/** More than this left after the credits is a scene, not the end of the file. */
const SCENE = 45;
/** What the viewer is offered at this moment. The times come from the server; nothing is guessed without them. */
export function cueAt(position: number, total: number, { intro, credits }: Markers): Cue | undefined {
  if (intro && position >= intro.start - .5 && position < intro.end - 1.5) return 'intro';
  if (!credits || position < credits.start || (total > 0 && credits.start < total / 2)) return undefined;
  if (total > 0 && total - credits.end > SCENE) return position < credits.end - 2 ? 'credits' : undefined;
  return 'next';
}
export interface CueHost {
  layer: HTMLElement; video: HTMLVideoElement; item: Item;
  position: () => number; total: () => number; prefs: () => RecordData;
  seek: (position: number) => unknown;
  /** What plays after this, if anything. */
  next: () => Promise<Item | undefined>;
  /** automatic: it started by itself (the countdown, or credits skipped by the setting), not by someone's press. */
  play: (item: Item, automatic: boolean) => unknown;
  /** The video is over and nothing follows. */
  leave: () => void;
}
/** Skip intro, skip credits, and the card that leads to the next episode. One of them is shown at a time, above the controls. */
export class PlaybackCues {
  readonly node = el('div', { class: 'player-cue', hidden: true });
  private markers: Markers = {};
  private shown?: Cue;
  private passed = new Set<Cue>();
  private ended = false;
  private looking = false;
  private alive = true;
  private release?: () => void;
  private again?: ReturnType<typeof setTimeout>;
  constructor(private host: CueHost) { host.layer.append(this.node); }
  /** Asking also makes the server look for them, which takes a moment the first time. */
  load() {
    if (this.host.item.t !== 'episode' && this.host.item.t !== 'movie') return;
    const ask = () => api<Markers>(`/api/markers/${key(this.host.item.k)}`).then(markers => { if (this.alive && markers) this.markers = markers; return !!(markers?.intro || markers?.credits); }).catch(() => true);
    void ask().then(found => { if (!found && this.alive) this.again = setTimeout(() => { void ask(); }, 90000); });
  }
  tick() {
    if (!this.alive || this.ended) return;
    const position = this.host.position(), intro = this.markers.intro;
    if (intro && position < intro.start - 5) this.passed.delete('intro');
    const cue = cueAt(position, this.host.total(), this.markers);
    if (this.shown && this.shown !== cue) this.close();
    if (!cue || this.shown || this.passed.has(cue)) return;
    if (cue === 'next') { void this.offerNext(); return; }
    const end = this.markers[cue]!.end;
    if (cue === 'intro' && this.host.prefs().autoSkipIntro) { this.passed.add(cue); void this.host.seek(end); return; }
    if (cue === 'credits' && this.host.prefs().autoSkipCredits) { this.passed.add(cue); void this.host.seek(end); return; }
    this.open(cue, () => [el('button', { type: 'button', class: 'button cue-skip', 'data-control': 'cue.' + cue, onclick: () => { this.passed.add(cue); this.close(); void this.host.seek(end); } }, icon('next'), live(() => t('cue.' + cue)))]);
  }
  /** The video reached its end: the card shows now when the credits didn't already bring it. */
  finish() {
    if (!this.alive || this.ended) return;
    this.ended = true;
    if (this.shown === 'next') return;
    this.close();
    if (this.passed.has('next')) this.host.leave(); else void this.offerNext();
  }
  /** Back closes the card before it closes the player. */
  back() {
    if (this.shown !== 'next') return false;
    this.passed.add('next'); this.close(); if (this.ended) this.host.leave();
    return true;
  }
  /** Where the remote goes when the controls leave. */
  focus() { const first = this.shown && this.node.querySelector<HTMLElement>('button'); first?.focus({ preventScroll: true }); return !!first; }
  destroy() { this.alive = false; clearTimeout(this.again); this.release?.(); this.release = undefined; this.node.remove(); }
  private async offerNext() {
    if (this.looking) return; this.looking = true;
    const next = await this.host.next().catch(() => undefined); this.looking = false;
    if (!this.alive) return;
    if (!next) { this.passed.add('next'); if (this.ended) this.host.leave(); return; }
    if (this.shown || (!this.ended && cueAt(this.host.position(), this.host.total(), this.markers) !== 'next')) return;
    const automatic = this.host.prefs().autoplayNext !== false, [left, setLeft] = createSignal(automatic ? COUNTDOWN : 0);
    const play = (byItself = false) => { clearInterval(timer); this.passed.add('next'); void this.host.play(next, byItself); };
    // Skipping the end credits by the setting: the next episode at once, without its countdown.
    if (automatic && this.host.prefs().autoSkipCredits && !this.ended) { this.passed.add('next'); void this.host.play(next, true); return; }
    const timer = setInterval(() => { if (!automatic || (this.host.video.paused && !this.ended)) return; if (left() <= 1) play(true); else setLeft(left() - 1); }, 1000);
    this.open('next', () => {
      const art = el('div', { class: 'cue-art' }), still = picture([next.i2, next.i, next.bd], 342, () => art.prepend(icon('play'))); if (still) art.append(still);
      const episode = next.t === 'episode' && !!next.s && !!next.e;
      return [art, el('div', { class: 'cue-body' },
        live(() => t(episode ? 'cue.nextEpisode' : 'cue.upNext')),
        live(() => [episode ? t('episode.short', { s: number(next.s!), n: number(next.e!) }) : '', next.et || next.n].filter(Boolean).join(' · '), 'strong'),
        el('div', { class: 'cue-actions' },
          el('button', { type: 'button', class: 'button primary', 'data-control': 'cue.play', onclick: () => play() }, icon('play'), live(() => left() ? t('cue.playIn', { seconds: number(left()) }) : t('play'))),
          el('button', { type: 'button', class: 'button', 'data-control': 'cancel', text: 'cancel', onclick: () => { this.back(); } })))];
    }, () => clearInterval(timer));
  }
  private open(cue: Cue, render: () => HTMLElement[], cleanup?: () => void) {
    this.close(); this.shown = cue;
    // Someone moving through the controls keeps their place; otherwise OK answers the offer straight away.
    const active = document.activeElement, free = !active || active === document.body || active === this.host.layer;
    createRoot(dispose => { this.release = () => { cleanup?.(); dispose(); }; this.node.className = 'player-cue ' + (cue === 'next' ? 'cue-card' : 'cue-single'); this.node.replaceChildren(...render()); });
    this.node.hidden = false; if (free && !this.host.layer.classList.contains('mini')) this.focus();
  }
  private close() {
    if (!this.shown) return; const held = this.node.contains(document.activeElement);
    this.shown = undefined; this.release?.(); this.release = undefined; this.node.hidden = true; this.node.replaceChildren();
    if (held) this.host.layer.focus({ preventScroll: true });
  }
}
