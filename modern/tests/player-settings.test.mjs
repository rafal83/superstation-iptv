import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
globalThis.window ??= globalThis; globalThis.navigator ??= { userAgent: 'node' };
const load = async entry => { const bundle = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'browser' }); return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')); };
const P = await load('src/player-prefs.ts');
const { dueReminders } = await load('src/reminders.ts');
const { mbps, verdict } = await load('src/connection-test.ts');
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const ranges = list => ({ length: list.length, start: i => list[i][0], end: i => list[i][1] });

test('skip lengths come from the profile, 10 seconds unless one of the choices', () => {
  assert.equal(P.skipLength({}, 1), 10); assert.equal(P.skipLength({ skipFwd: 30 }, 1), 30); assert.equal(P.skipLength({ skipBack: 5, skipFwd: 30 }, -1), 5); assert.equal(P.skipLength({ skipBack: 7 }, -1), 10);
});
test('the buffer and live TV kept behind are this device’s, off by default on a TV', () => {
  const s = store();
  assert.equal(P.bufferKind(s), 'normal'); P.setBufferKind('xlarge', s); assert.equal(P.bufferKind(s), 'xlarge'); P.setBufferKind('huge', s); assert.equal(P.bufferKind(s), 'normal');
  assert.equal(P.rewindMinutes(store(), true), 0); assert.equal(P.rewindMinutes(store(), false), 15);
  P.setRewindMinutes(30, s); assert.equal(P.rewindMinutes(s, true), 30); P.setRewindMinutes(0, s); assert.equal(P.rewindMinutes(s, false), 0);
});
test('engine options: normal is what Modern always used, live keeps what was chosen behind, the data saver buffers less', () => {
  assert.deepEqual(P.hlsOptions(false, 'normal', 0), { maxBufferLength: 25, maxMaxBufferLength: 45, maxBufferSize: 60e6, backBufferLength: 15 });
  const live = P.hlsOptions(true, 'large', 900, true);
  assert.equal(live.backBufferLength, 900); assert.equal(live.maxBufferLength, 15); assert.equal(live.liveSyncDurationCount, 5);
  assert.deepEqual(P.mpegtsOptions(true, 'normal', 0), {});
  assert.deepEqual(P.mpegtsOptions(true, 'large', 300), { stashInitialSize: 1024 * 1024, autoCleanupMaxBackwardDuration: 300, autoCleanupMinBackwardDuration: 240 });
  assert.equal(P.shakaOptions(true, 'xlarge', 0).streaming.bufferBehind, 30);
});
test('live TV can go back over what the video keeps', () => {
  assert.deepEqual(P.liveRange({ seekable: ranges([[100, 400]]), buffered: ranges([]) }), { start: 100, end: 400 });
  assert.deepEqual(P.liveRange({ seekable: ranges([]), buffered: ranges([[5, 20], [20, 80]]) }), { start: 5, end: 80 });
  assert.equal(P.liveRange({ seekable: ranges([]), buffered: ranges([]) }), null);
});
test('the app opens on Home, the last channel or a chosen one', () => {
  const s = store();
  P.rememberChannel('c1', s); assert.equal(P.startupChannel(s), '');
  P.setOnOpen('last', s); assert.equal(P.startupChannel(s), 'c1');
  P.setOnOpen('channel', s); assert.equal(P.startupChannel(s), ''); P.setOpenChannel('c9', s); assert.equal(P.startupChannel(s), 'c9');
  P.setOnOpen('nonsense', s); assert.equal(P.onOpen(s), 'home');
});
test('a reminder shows once, from a minute before its start to ten minutes after', () => {
  const now = 1e12, shown = {};
  const list = [{ k: 'a', s: now + 30e3 }, { k: 'b', s: now - 5 * 60e3 }, { k: 'c', s: now - 20 * 60e3 }, { k: 'd', s: now + 5 * 60e3 }];
  assert.deepEqual(dueReminders(list, shown, now).map(r => r.k), ['a', 'b']);
  assert.deepEqual(dueReminders(list, shown, now), []);
});
test('connection speeds say what they are good for', () => {
  assert.equal(mbps(12.5e6, 1000), 100);
  assert.equal(verdict(0), 'speed.none'); assert.equal(verdict(30), 'speed.great'); assert.equal(verdict(13), 'speed.hd'); assert.equal(verdict(7), 'speed.hd720'); assert.equal(verdict(4), 'speed.sd'); assert.equal(verdict(1), 'speed.slow');
});
