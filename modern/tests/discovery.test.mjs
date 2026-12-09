import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
import policy from '../shared/seen.js';
const bundle = await build({ entryPoints: ['src/catalog-worker.ts'], bundle: true, write: false, platform: 'browser', format: 'iife' });
test('discovery exclusions are applied before pagination and are part of the worker query cache', async () => {
  const items = ['seen1', 'seen2', 'eligible1', 'eligible2'].map((k, i) => ({ k, n: k, t: 'movie', r: 10 - i })), answers = [];
  const self = { postMessage: value => answers.push(JSON.parse(JSON.stringify(value))) };
  const context = vm.createContext({ self, fetch: async () => ({ ok: true, headers: { get: () => 'fixture' }, json: async () => ({ items, pages: 1, total: items.length }) }) });
  vm.runInContext(bundle.outputFiles[0].text, context);
  await self.onmessage({ data: { id: 1, action: 'load' } });
  await self.onmessage({ data: { id: 2, action: 'query', options: { type: 'movie', sort: 'rating', exclude: ['seen1', 'seen2'], limit: 2 } } });
  assert.deepEqual(answers.at(-1).data.items.map(it => it.k), ['eligible1', 'eligible2']); assert.equal(answers.at(-1).data.total, 2);
  await self.onmessage({ data: { id: 3, action: 'query', options: { type: 'movie', sort: 'rating', exclude: [], limit: 2 } } });
  assert.deepEqual(answers.at(-1).data.items.map(it => it.k), ['seen1', 'seen2']); assert.equal(answers.at(-1).data.total, 4);
});
test('one shared exclusion policy covers manual seen, completed playback and rejected titles', () => {
  const data = { progress: { finished: { w: true }, episode: { w: true, sk: 'unfinished-show' }, undone: { w: true } }, seen: { series: true, undone: false }, hidden: ['hidden'], ratings: { disliked: -1, liked: 1 } };
  assert.deepEqual(policy.excludedKeys(data), ['disliked', 'episode', 'finished', 'hidden', 'series']);
  assert.equal(policy.isSeen(data, { k: 'unfinished-show' }), false); assert.equal(policy.isSeen(data, { k: 'undone' }), false);
});

test('live category choices never include film-only groups, including after the full catalogue has loaded', async () => {
  const answers = [], items = [{ k: 'live', n: 'Channel', t: 'live', g: 'France HD' }, { k: 'movie', n: 'Film', t: 'movie', g: 'Cinema only' }];
  const self = { postMessage: value => answers.push(JSON.parse(JSON.stringify(value))) };
  const context = vm.createContext({ self, fetch: async () => ({ ok: true, headers: { get: () => 'fixture' }, json: async () => ({ items, pages: 1, total: items.length }) }) });
  vm.runInContext(bundle.outputFiles[0].text, context); await self.onmessage({ data: { id: 1, action: 'load' } });
  await self.onmessage({ data: { id: 2, action: 'query', options: { type: 'live' } } }); assert.deepEqual(answers.at(-1).data.groups, ['France HD']);
  await self.onmessage({ data: { id: 3, action: 'query', options: { type: 'movie' } } }); assert.deepEqual(answers.at(-1).data.groups, ['Cinema only']);
});
