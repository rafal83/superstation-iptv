import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/browse-state.ts'], bundle: true, write: false, platform: 'browser', format: 'esm' });
const { readBrowseState, writeBrowseState } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const values = new Map();
globalThis.localStorage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
test('category, sort and search persist independently per profile and catalogue', () => {
  writeBrowseState('adult', 'live', { group: 'France HD', sort: 'rating', search: '' });
  writeBrowseState('adult', 'movies', { group: 'Drama', sort: 'az', search: 'film' });
  writeBrowseState('child', 'live', { group: 'Kids', sort: 'new', search: '' });
  assert.deepEqual(readBrowseState('adult', 'live'), { group: 'France HD', sort: 'rating', search: '' });
  assert.deepEqual(readBrowseState('adult', 'movies'), { group: 'Drama', sort: 'az', search: 'film' });
  assert.deepEqual(readBrowseState('child', 'live'), { group: 'Kids', sort: 'new', search: '' });
});
test('unknown or damaged storage falls back without blocking navigation', () => {
  assert.deepEqual(readBrowseState('unknown', 'live'), { group: '', sort: 'new', search: '' });
  values.set('superstation.modern.browse.bad.live', '{broken');
  assert.deepEqual(readBrowseState('bad', 'live'), { group: '', sort: 'new', search: '' });
});
test('invalid saved sort and excessive query lengths are normalized', () => {
  writeBrowseState('invalid', 'live', { group: 'x'.repeat(1000), sort: 'invalid', search: 'q'.repeat(1000) });
  const state = readBrowseState('invalid', 'live'); assert.equal(state.sort, 'new'); assert.equal(state.group.length, 300); assert.equal(state.search.length, 300);
});
