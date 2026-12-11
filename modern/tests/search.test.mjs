import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/catalog-worker.ts'], bundle: true, write: false, platform: 'browser', format: 'iife' });
const rules = await build({ entryPoints: ['src/matching.ts'], bundle: true, write: false, platform: 'browser', format: 'esm' });
const { distance } = await import('data:text/javascript;base64,' + Buffer.from(rules.outputFiles[0].text).toString('base64'));
async function catalogue(items) {
  const answers = [], self = { postMessage: value => answers.push(JSON.parse(JSON.stringify(value))) };
  const context = vm.createContext({ self, fetch: async () => ({ ok: true, headers: { get: () => 'fixture' }, json: async () => ({ items, pages: 1, total: items.length }) }) });
  vm.runInContext(bundle.outputFiles[0].text, context); await self.onmessage({ data: { id: 1, action: 'load' } });
  return async options => { await self.onmessage({ data: { id: 2, action: 'query', options } }); return answers.at(-1).data; };
}
const films = ['Stranger Things', 'The Stranger', 'Les Étrangers', 'Stranger', 'Interstellar', 'Spider-Man', 'Cast Away'].map((n, i) => ({ k: 'f' + i, n, t: 'movie', r: i }));
const found = result => result.items.map(it => it.n);
test('the best match comes first: the name itself, how it starts, then the rest', async () => {
  const query = await catalogue(films); const result = await query({ search: 'stranger', sort: 'match' });
  assert.deepEqual(found(result), ['Stranger', 'Stranger Things', 'The Stranger']); assert.equal(result.close, false);
});
test('a misspelt title is found, and said to be a close one', async () => {
  const query = await catalogue(films);
  for (const [typed, name] of [['interstelar', 'Interstellar'], ['strangre thigns', 'Stranger Things'], ['spiderman', 'Spider-Man'], ['etrangres', 'Les Étrangers']]) { const result = await query({ search: typed, sort: 'match' }); assert.equal(result.close, true, typed); assert.ok(found(result).includes(name), typed); }
  assert.equal((await query({ search: 'zzzzqqqq' })).total, 0); assert.equal((await query({ search: 'xyz' })).total, 0, 'short words are never guessed');
});
test('titles found through a person come after those whose name matches', async () => {
  const query = await catalogue(films); const result = await query({ search: 'cast', sort: 'match', also: ['f4'] }); assert.deepEqual(found(result), ['Cast Away', 'Interstellar']); assert.equal((await query({ search: '', also: ['f4'] })).total, films.length);
});
test('the position of a channel is known, and locked ones are passed over except the one playing', async () => {
  const query = await catalogue([{ k: 'a', n: 'A' }, { k: 'b', n: 'B', lk: 1 }, { k: 'c', n: 'C' }].map(c => ({ ...c, t: 'live', g: 'X' })));
  const free = await query({ type: 'live', unlocked: 'a', at: 'c' }); assert.equal(free.total, 2); assert.equal(free.index, 1);
  assert.equal((await query({ type: 'live', unlocked: 'b', at: 'b' })).total, 3); assert.equal((await query({ type: 'live', at: 'gone' })).index, -1);
});
test('one slip costs one, a swap included, and far words stop early', () => { assert.equal(distance('abc', 'acb', 2), 1); assert.equal(distance('abcd', 'abd', 2), 1); assert.equal(distance('abcdef', 'uvwxyz', 2), 3); });
