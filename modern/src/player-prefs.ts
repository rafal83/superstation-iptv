// The player's settings, as in Legacy: how far the skip buttons jump (the profile's), and on this device how much it
// buffers, how much live TV it keeps for going back, and what it plays when the app opens.
import { isTelevision } from './platform';
import type { RecordData } from './types';

export const SKIP_CHOICES = [5, 10, 15, 30, 60];
/** Seconds Back (-1) or Forward (1) jumps: the buttons, the arrows, the media keys and the phone remote. */
export function skipLength(prefs: RecordData = {}, direction: number) {
  const n = Number(prefs[direction < 0 ? 'skipBack' : 'skipFwd']);
  return SKIP_CHOICES.includes(n) ? n : 10;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const local = (): Store | undefined => { try { return localStorage; } catch { return undefined; } };
const read = (k: string, store = local()) => { try { return store?.getItem(k) ?? null; } catch { return null; } };
const write = (k: string, v: string | null, store = local()) => { try { if (v === null) store?.removeItem(k); else store?.setItem(k, v); } catch { /* Private mode: not kept. */ } };
const KEYS = { buffer: 'superstation.modern.bufferSize', rewind: 'superstation.modern.rewindMinutes', open: 'superstation.modern.onOpen', openChannel: 'superstation.modern.onOpenChannel', last: 'superstation.modern.lastChannel' };

// ---- Buffer: normal is what Modern always used (light enough for a TV); larger ones ride out a patchy provider.
export type BufferKind = 'normal' | 'large' | 'xlarge';
export const BUFFERS: Record<BufferKind, { goal: number; max: number; mb: number; liveCount: number; rebuffer: number; stash: number }> = {
  normal: { goal: 25, max: 45, mb: 60, liveCount: 3, rebuffer: 2, stash: 0 },
  large: { goal: 60, max: 120, mb: 120, liveCount: 5, rebuffer: 5, stash: 1024 * 1024 },
  xlarge: { goal: 120, max: 240, mb: 200, liveCount: 8, rebuffer: 10, stash: 2048 * 1024 },
};
export function bufferKind(store = local()): BufferKind { const v = read(KEYS.buffer, store); return v === 'large' || v === 'xlarge' ? v : 'normal'; }
export function setBufferKind(kind: string, store = local()) { write(KEYS.buffer, kind === 'large' || kind === 'xlarge' ? kind : null, store); }

// ---- Going back on live TV: only what this device has already received is kept (nothing on the server). Off by
// default on a TV, where memory is short; a quarter of an hour elsewhere, as in Legacy.
export const REWIND_CHOICES = [0, 5, 15, 30];
export function rewindMinutes(store = local(), tv = isTelevision()) {
  const v = read(KEYS.rewind, store);
  if (v === null) return tv ? 0 : 15;
  const n = Number(v); return REWIND_CHOICES.includes(n) ? n : 0;
}
export function setRewindMinutes(minutes: number, store = local()) { write(KEYS.rewind, String(REWIND_CHOICES.includes(minutes) ? minutes : 0), store); }

/** hls.js options for a stream: the buffer chosen, the live TV kept behind, and less ahead while saving data. */
export function hlsOptions(live: boolean, kind: BufferKind, rewindSeconds: number, saver = false) {
  const b = BUFFERS[kind];
  return {
    maxBufferLength: saver ? Math.min(15, b.goal) : b.goal, maxMaxBufferLength: b.max, maxBufferSize: b.mb * 1000 * 1000,
    backBufferLength: live && rewindSeconds ? rewindSeconds : 15,
    ...(live ? { liveSyncDurationCount: b.liveCount } : {}),
  };
}
/** mpegts.js options: the live TV kept behind, and a larger first read for a provider that sends in bursts. */
export function mpegtsOptions(live: boolean, kind: BufferKind, rewindSeconds: number) {
  const b = BUFFERS[kind], out: RecordData = {};
  if (b.stash) out.stashInitialSize = b.stash;
  if (live && rewindSeconds) { out.autoCleanupMaxBackwardDuration = rewindSeconds; out.autoCleanupMinBackwardDuration = Math.max(30, rewindSeconds - 60); }
  return out;
}
/** Shaka's streaming options. */
export function shakaOptions(live: boolean, kind: BufferKind, rewindSeconds: number) {
  return { streaming: { rebufferingGoal: BUFFERS[kind].rebuffer, ...(live ? { bufferBehind: rewindSeconds || 30 } : {}) } };
}
/** The part of a live stream the device can go back over, from the video's seekable (else buffered) ranges. */
export function liveRange(video: Pick<HTMLVideoElement, 'seekable' | 'buffered'>): { start: number; end: number } | null {
  for (const ranges of [video.seekable, video.buffered]) {
    if (ranges?.length) { const start = ranges.start(0), end = ranges.end(ranges.length - 1); if (end - start > 1) return { start, end }; }
  }
  return null;
}

// ---- When the app opens (on Home, once per visit): Home, the last channel watched, or a chosen one.
export type OnOpen = 'home' | 'last' | 'channel';
export function onOpen(store = local()): OnOpen { const v = read(KEYS.open, store); return v === 'last' || v === 'channel' ? v : 'home'; }
export function setOnOpen(mode: string, store = local()) { write(KEYS.open, mode === 'last' || mode === 'channel' ? mode : null, store); }
export function openChannel(store = local()) { return read(KEYS.openChannel, store) || ''; }
export function setOpenChannel(k: string, store = local()) { write(KEYS.openChannel, k || null, store); }
export function rememberChannel(k: string, store = local()) { write(KEYS.last, k || null, store); }
/** The channel to play as the app opens, if this device wants one. */
export function startupChannel(store = local()) { const mode = onOpen(store); return mode === 'last' ? read(KEYS.last, store) || '' : mode === 'channel' ? openChannel(store) : ''; }
