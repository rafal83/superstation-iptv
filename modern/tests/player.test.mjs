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
test('server-converted playback uses total time and restarts only outside the current segment', async () => {
  const starts = [], player = fixture({ session: 'fixture', offset: 60, video: { duration: 30, currentTime: 10 }, data: { duration: 120 }, startSession: async position => starts.push(position) });
  await Player.prototype.seek.call(player, 80); assert.equal(player.video.currentTime, 20); assert.deepEqual(starts, []);
  await Player.prototype.seek.call(player, 100); assert.deepEqual(starts, [100]);
  await Player.prototype.seek.call(player, 500); assert.deepEqual(starts, [100, 120]);
});
