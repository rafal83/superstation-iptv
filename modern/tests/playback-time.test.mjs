import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async entry => { const bundle = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm' }); return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')); };
const { playbackEnd } = await load('src/playback-time.ts');
const { isTelevision } = await load('src/platform.ts');
test('estimated finish respects resume, speed, seeking and crossing midnight', () => {
  const now = Date.parse('2026-12-09T23:45:00Z');
  assert.equal(playbackEnd(7200, 3600, 1, now), now + 3600000);
  assert.equal(playbackEnd(7200, 3600, 2, now), now + 1800000);
  assert.equal(playbackEnd(7200, 5400, 1, now), now + 1800000);
  assert.equal(playbackEnd(7200, -20, 1, now), now + 7200000);
  assert.equal(playbackEnd(7200, 8000, 1, now), now);
  assert.equal(playbackEnd(7200, 3600, 1, now + 60000), now + 3660000);
});
test('missing/infinite durations or invalid speed never invent an end time', () => {
  for (const total of [0, -1, NaN, Infinity, undefined]) assert.equal(playbackEnd(total, 0, 1), undefined);
  for (const rate of [0, -1, NaN, Infinity]) assert.equal(playbackEnd(100, 0, rate), undefined);
  assert.equal(playbackEnd(100, NaN, 1), undefined);
});
test('TV browsers and native bridges suppress redundant fullscreen controls without classifying desktop/mobile as TVs', () => {
  for (const ua of ['SMART-TV Tizen 7.0', 'Web0S; LG Browser', 'Android TV', 'BRAVIA', 'AFTMM', 'HbbTV', 'MIBOX']) assert.equal(isTelevision(ua, {}), true);
  for (const host of [{ TvApp: {} }, { tizen: { application: {} } }, { PalmSystem: {} }, { webOS: {} }]) assert.equal(isTelevision('Generic WebView', host), true);
  for (const ua of ['Windows Chrome', 'iPhone Mobile Safari', 'Android Mobile Chrome', 'Android; SM-T970 Chrome']) assert.equal(isTelevision(ua, {}), false);
});
