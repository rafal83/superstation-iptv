import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/player.ts'], bundle: true, write: false, platform: 'browser', conditions: ['browser'], format: 'esm' });
const { Player } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
function fixture(overrides = {}) {
  return { video: { duration: 120, currentTime: 50 }, item: { t: 'movie', d: 120 }, data: {}, offset: 0, broadcastParty() {}, ...overrides };
}
test('seeking clamps to the actual media duration and ignores invalid positions', async () => {
  const player = fixture();
  await Player.prototype.seek.call(player, 200); assert.equal(player.video.currentTime, 120);
  await Player.prototype.seek.call(player, -10); assert.equal(player.video.currentTime, 0);
  await Player.prototype.seek.call(player, NaN); assert.equal(player.video.currentTime, 0);
  await Player.prototype.seek.call(player, Infinity); assert.equal(player.video.currentTime, 0);
});
test('live channels and radio cannot be advanced by finite-video skip controls', async () => {
  for (const t of ['live', 'radio']) { const player = fixture({ item: { t } }); await Player.prototype.seek.call(player, 60); assert.equal(player.video.currentTime, 50); }
});

test('playback requests sound first and falls back once when the browser denies audible autoplay', async () => {
  let attempts = 0, shown = 0; const player = { showControls: () => shown++ }, video = { muted: false, play: async () => { attempts++; if (!video.muted) { const error = new Error('blocked'); error.name = 'NotAllowedError'; throw error; } } };
  await Player.prototype.playVideo.call(player, video); assert.equal(attempts, 2); assert.equal(video.muted, true); assert.equal(shown, 0);
});
test('server-converted playback uses total time and restarts only outside the current segment', async () => {
  const starts = [], player = fixture({ session: 'fixture', offset: 60, video: { duration: 30, currentTime: 10 }, data: { duration: 120 }, startSession: async position => starts.push(position) });
  await Player.prototype.seek.call(player, 80); assert.equal(player.video.currentTime, 20); assert.deepEqual(starts, []);
  await Player.prototype.seek.call(player, 100); assert.deepEqual(starts, [100]);
  await Player.prototype.seek.call(player, 500); assert.deepEqual(starts, [100, 120]);
});

test('restoring button focus leaves only one idle timer, so old timers cannot hide controls during navigation', () => {
  const original = { setTimeout, clearTimeout, document: globalThis.document }, timers = new Map(); let id = 0;
  try {
    globalThis.setTimeout = callback => { timers.set(++id, callback); return id; }; globalThis.clearTimeout = key => timers.delete(key);
    const classes = new Set(), player = fixture(), layer = { isConnected: true, classList: { add: value => classes.add(value), remove: value => classes.delete(value) }, querySelectorAll: () => [], querySelector: () => button, contains: value => value === button, focus: () => { document.activeElement = layer; } };
    const button = { isConnected: true, hidden: false, focus: () => { document.activeElement = button; Player.prototype.showControls.call(player); } };
    globalThis.document = { activeElement: layer, querySelector: () => null }; Object.assign(player, { layer, video: { paused: false } });
    Player.prototype.showControls.call(player, true); assert.equal(timers.size, 1);
    Player.prototype.showControls.call(player); assert.equal(timers.size, 1);
    const [key, timeout] = timers.entries().next().value; timers.delete(key); timeout(); assert.equal(classes.has('controls-visible'), false); assert.equal(timers.size, 0);
  } finally { globalThis.setTimeout = original.setTimeout; globalThis.clearTimeout = original.clearTimeout; if (original.document === undefined) delete globalThis.document; else globalThis.document = original.document; }
});
