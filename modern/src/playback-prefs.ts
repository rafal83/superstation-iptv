// What the profile's playback settings mean on this device right now.
import type { RecordData } from './types';
let away = false;
/** The server says (hello) whether this device reached it from outside the home network. */
export function setAway(value: boolean) { away = value; }
type Connection = { saveData?: boolean; type?: string } | undefined;
const connection = (): Connection => (typeof navigator !== 'undefined' ? (navigator as any).connection : undefined);
/** Data saver: off, always, or only away from home (outside the home network, or on mobile data where the browser says). */
export function dataSaverMode(prefs: RecordData = {}): 'off' | 'on' | 'away' {
  const v = prefs.dataSaver;
  return v === true || v === 'on' ? 'on' : v === 'away' ? 'away' : 'off';
}
export function dataSaverOn(prefs: RecordData = {}, remote = away, conn: Connection = connection()) {
  const mode = dataSaverMode(prefs);
  return mode === 'on' || (mode === 'away' && !!(remote || conn?.saveData || conn?.type === 'cellular'));
}
/** The size chosen in Settings → Playback → Quality: 0 for automatic. */
export function preferredQuality(prefs: RecordData = {}) { const n = parseInt(String(prefs.quality ?? ''), 10); return n > 0 ? n : 0; }
/** The tallest picture to pick from a stream that comes in several sizes: the chosen quality, or 480p to save data. */
export function qualityCap(prefs: RecordData = {}, remote = away, conn: Connection = connection()) { return preferredQuality(prefs) || (dataSaverOn(prefs, remote, conn) ? 480 : 0); }
/** The index of the tallest level within the cap (-1: no cap). Levels as hls.js and Shaka give them. */
export function cappedLevel(levels: { height?: number }[], cap: number) {
  if (!cap || !levels.length) return -1;
  let best = -1, bestHeight = 0;
  levels.forEach((l, i) => { const h = l.height || 0; if (h && h <= cap && h >= bestHeight) { best = i; bestHeight = h; } });
  // Every level above the cap: the smallest one.
  if (best < 0) levels.forEach((l, i) => { if (best < 0 || (l.height || Infinity) < (levels[best].height || Infinity)) best = i; });
  return best;
}
/** Trailers that start by themselves (Home's banner, a title's page): on unless turned off, never while saving data. */
export function previewsOn(prefs: RecordData = {}, reduced = false) { return prefs.bannerTrailer !== false && !prefs.reduceMotion && !reduced && !dataSaverOn(prefs); }
