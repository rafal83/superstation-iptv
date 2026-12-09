import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/programmes.ts'], bundle: true, write: false, platform: 'browser', conditions: ['browser'], format: 'esm' });
const { programmeAt, isLive } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const channel = { k: 'tv', n: 'Channel', t: 'live', d: 9999 };
test('live progress and duration belong to the current programme, not the channel runtime', () => {
  const p = programmeAt([{ t: 'Morning', s: 100000, e: 3700000 }], channel, 1900000);
  assert.equal(p.fraction, .5); assert.equal(p.e - p.s, 3600000); assert.equal(p.remaining, 1800);
  assert.equal(isLive(channel), true); assert.equal(isLive({ ...channel, t: 'catchup' }), false);
});
test('programme boundaries select the next show and respect channel time shifts', () => {
  const listings = [{ t: 'First', s: 0, e: 3600000 }, { t: 'Next', s: 3600000, e: 7200000 }];
  assert.equal(programmeAt(listings, channel, 3600000).t, 'Next');
  const shifted = programmeAt(listings, { ...channel, sh: 2 }, 9000000);
  assert.equal(shifted.t, 'First'); assert.equal(shifted.s, 7200000); assert.equal(shifted.fraction, .5);
});
test('missing, future, expired and invalid schedules never invent programme progress', () => {
  for (const listings of [[], [{ s: 0, e: 100 }], [{ s: 2000, e: 3000 }], [{ s: 1500, e: 500 }]]) assert.equal(programmeAt(listings, channel, 1000), undefined);
});
