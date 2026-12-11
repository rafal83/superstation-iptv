import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async file => { const b = await build({ entryPoints: [file], bundle: true, write: false, platform: 'browser', conditions: ['browser'], format: 'esm' }); return import('data:text/javascript;base64,' + Buffer.from(b.outputFiles[0].text).toString('base64')); };
const { cueAt } = await load('src/cues.ts'), { episodeAfter } = await load('src/up-next.ts'), { around, channelLists } = await load('src/zapping.ts'), { Player } = await load('src/player.ts');
test('skip intro shows during the intro only, and nothing is offered without times from the server', () => {
  const markers = { intro: { start: 30, end: 90 }, credits: null };
  assert.equal(cueAt(10, 1200, markers), undefined); assert.equal(cueAt(30, 1200, markers), 'intro'); assert.equal(cueAt(89, 1200, markers), undefined);
  assert.equal(cueAt(1190, 1200, markers), undefined); assert.equal(cueAt(40, 1200, {}), undefined);
});
test('the credits lead to the next episode, except when a scene follows them', () => {
  assert.equal(cueAt(1150, 1200, { credits: { start: 1140, end: 1200 } }), 'next'); assert.equal(cueAt(1100, 1200, { credits: { start: 1140, end: 1200 } }), undefined);
  assert.equal(cueAt(1010, 1200, { credits: { start: 1000, end: 1060 } }), 'credits'); assert.equal(cueAt(1100, 1200, { credits: { start: 1000, end: 1060 } }), undefined);
  assert.equal(cueAt(110, 1200, { credits: { start: 100, end: 1200 } }), undefined, 'credits in the first half are a mistake');
});
test('the next episode follows the series order and never restarts it', () => {
  const episodes = ['a', 'b', 'c'].map(k => ({ k })); assert.equal(episodeAfter(episodes, 'a').k, 'b'); assert.equal(episodeAfter(episodes, 'c'), undefined); assert.equal(episodeAfter(episodes, 'gone'), undefined);
});
test('zapping wraps around, and looks first in the list on screen', () => {
  assert.equal(around(0, -1, 5), 4); assert.equal(around(4, 1, 5), 0); assert.equal(around(1, -12, 5), 4); assert.equal(around(0, 1, 0), 0);
  const item = { k: 'c', t: 'live', g: 'News' }, live = { group: 'Sport', sort: 'az', search: '', favourites: false }, guide = { group: '', search: '', favourites: true };
  assert.deepEqual(channelLists('live', item, live, guide, ['x']).map(l => l.group), ['Sport', 'News', undefined]);
  assert.deepEqual(channelLists('guide', item, live, guide, ['x'])[0].keys, ['x']);
  assert.equal(channelLists('home', item, live, guide, [])[0].group, 'News');
  assert.equal(channelLists('channel', item, { group: '', sort: 'new', search: '', favourites: false }, guide, [])[0].group, 'News');
});
function broken(overrides = {}) {
  const log = [], player = Object.create(Player.prototype);
  Object.assign(player, { item: { k: 'x', t: 'live' }, version: 1, way: 'direct', tried: new Set(), copies: [{ alt: -1 }], alt: -1, capabilities: () => ({}), announce: () => {}, ...overrides });
  player.startRelay = async () => { player.way = 'relay'; log.push(`relay ${player.alt}`); throw new Error('relay'); };
  player.startSession = async (_, way) => { player.way = way; log.push(`${way} ${player.alt}`); throw new Error(way); };
  player.startExternal = async () => { player.way = 'direct'; log.push(`direct ${player.alt}`); if (player.alt !== overrides.works) throw new Error('direct'); };
  return { player, log };
}
test('every way of playing a source is tried once, then the error is reported', async () => {
  const { player, log } = broken(); await assert.rejects(player.recover(0), /transcode/); assert.deepEqual(log, ['relay -1', 'auto -1', 'transcode -1']);
});
test('a source that cannot be played gives way to another, never to a busy one', async () => {
  const { player, log } = broken({ copies: [{ alt: -1 }, { alt: 0, busy: true }, { alt: 1 }], works: 1 });
  await player.recover(0); assert.equal(player.alt, 1); assert.deepEqual(log.slice(-1), ['direct 1']); assert.ok(!log.some(l => l.endsWith(' 0')));
});
test('sources that answer the server are tried before the silent ones', async () => {
  const original = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ order: [{ alt: 1, ok: true }, { alt: 0, ok: false }] }) });
  try { const { player, log } = broken({ copies: [{ alt: -1 }, { alt: 0 }, { alt: 1 }], works: 1 }); await player.recover(0); assert.deepEqual(log.filter(l => l.startsWith('direct')), ['direct 1']); } finally { globalThis.fetch = original; }
});
test('a preview never opens another source, and stays silent about it', async () => {
  const { player, log } = broken({ copies: [{ alt: -1 }, { alt: 1 }], works: 1, previewMode: true }); await player.recover(0); assert.ok(!log.some(l => l.startsWith('direct')));
});
test('a failure during a change of source is looked at afterwards, not lost', async () => {
  const { player } = broken({ attempt: 4 }); let runs = 0, release; player.recover = () => { runs++; return runs === 1 ? new Promise(ok => { release = ok; }) : Promise.resolve(); };
  const first = player.fallback(0); player.attempt = 5; void player.fallback(0); release(); await first; await new Promise(ok => setTimeout(ok)); assert.equal(runs, 2);
});
