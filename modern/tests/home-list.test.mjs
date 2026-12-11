import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/home-list.ts'], bundle: true, write: false, platform: 'browser', format: 'esm' });
const { homeRows, rowName, moveRow, removeRow, putRow, newRowId, sortsFor, mineKeys, newEpisodeKeys, DEFAULTS } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const t = id => `<${id}>`, ids = rows => rows.map(r => r.id), original = id => DEFAULTS.find(r => r.id === id), [onNow, topMovies] = ['onNow', 'topMovies'].map(original);
test('a profile without its own lists follows the original ones; an emptied home page stays empty', () => {
  assert.deepEqual(homeRows({}), DEFAULTS); assert.deepEqual(homeRows({ homeRows: null }), DEFAULTS); assert.deepEqual(homeRows({ homeRows: [] }), []);
});
test('lists move within bounds, and changing one keeps its place', () => {
  assert.deepEqual(ids(moveRow(DEFAULTS, 'newEpisodes', -1)).slice(0, 2), ['newEpisodes', 'continueWatching']);
  assert.equal(moveRow(DEFAULTS, 'continueWatching', -1), DEFAULTS); assert.equal(moveRow(DEFAULTS, 'newSeries', 1), DEFAULTS); assert.equal(moveRow(DEFAULTS, 'gone', 1), DEFAULTS);
  const changed = putRow(DEFAULTS, { id: 'topMovies', name: 'Comédies', t: 'movie', g: 'Comedy', sort: 'new' });
  assert.deepEqual(ids(changed), ids(DEFAULTS)); assert.equal(changed.find(r => r.id === 'topMovies').g, 'Comedy'); assert.equal(topMovies.g, '');
  assert.equal(putRow(DEFAULTS, { id: newRowId(), t: 'movie', g: '', sort: 'new' }).length, DEFAULTS.length + 1); assert.equal(removeRow(DEFAULTS, 'onNow').length, DEFAULTS.length - 1);
});
test('names follow the choice, the original title, then what the list holds', () => {
  assert.equal(rowName({ id: 'topMovies', name: 'Soirée', t: 'movie', g: '', sort: 'rating' }, t), 'Soirée');
  assert.equal(rowName(topMovies, t), '<topMovies>'); assert.equal(rowName({ id: 'recommended' }, t), '<recommended>');
  assert.equal(rowName({ ...topMovies, g: 'Comedy' }, t), 'Comedy');
  assert.equal(rowName({ id: 'x', t: 'movie', g: '', sort: 'new' }, t), '<movies> · <sort.new>');
});
test('favourites and My List have their own name and contents', () => {
  assert.equal(rowName({ id: 'x', t: 'live', g: '', sort: 'new', mine: true }, t), '<catalog.favourites>'); assert.equal(rowName({ id: 'x', t: 'show', g: '', sort: 'new', mine: true }, t), '<myList> · <series>');
  assert.equal(rowName({ ...onNow, mine: true }, t), '<catalog.favourites>');
  assert.deepEqual(mineKeys({ favs: ['c'], list: ['m'] }, 'live'), ['c']); assert.deepEqual(mineKeys({ list: ['m'] }, 'movie'), ['m']); assert.deepEqual(mineKeys({}, 'movie'), []);
});
test('channels are not offered a release year or a rating', () => { assert.deepEqual(sortsFor('live'), ['new', 'az']); assert.ok(sortsFor('movie').includes('year')); });
test('new episodes follow their arrival, without the series already caught up', () => { assert.deepEqual(newEpisodeKeys({ newEps: { a: { n: 1, at: 1 }, b: { n: 2, at: 9 }, c: { n: 0, at: 99 } } }), ['b', 'a']); assert.deepEqual(newEpisodeKeys({}), []); });
