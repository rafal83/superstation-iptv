// The TV's own "Continue watching" row: what is started, what comes next, and what never shows.
const test = require('node:test');
const assert = require('node:assert');
const { watchNext } = require('../lib/watchnext');

const DAY = 86400000, now = 1_800_000_000_000;
const items = {
  film: { k: 'film', t: 'movie', n: 'Heat', y: 1995, poster: 'https://image.tmdb.org/t/p/original/heat.jpg', bd: 'https://image.tmdb.org/t/p/original/heat-bd.jpg' },
  show: { k: 'show', t: 'show', n: 'Dark', poster: 'http://p/dark.jpg', bd: 'http://p/dark-bd.jpg' },
  e1: { k: 'e1', t: 'episode', sk: 'show', s: 1, e: 1, et: 'Secrets', n: 'Dark S01E01 Secrets' },
  e2: { k: 'e2', t: 'episode', sk: 'show', s: 1, e: 2, et: 'Lies', n: 'Dark S01E02 Lies', d: 3000 },
  e3: { k: 'e3', t: 'episode', sk: 'show', s: 1, e: 3, n: 'Dark S01E03' },
  other: { k: 'other', t: 'movie', n: 'Locked' },
};
const options = (extra = {}) => ({ now, find: (k) => (k === 'other' ? null : (k !== 'e2' && items[k]) || null), episodes: async () => [items.e1, items.e2, items.e3], ...extra });

test('films and episodes started come first, latest first, with their position and pictures', async () => {
  const data = { progress: { film: { p: 600, d: 6000, at: now - 1000 }, e2: { p: 100, d: 3000, sk: 'show', at: now - 500 }, other: { p: 600, d: 6000, at: now } } };
  const out = await watchNext(data, options());
  assert.deepStrictEqual(out.map((x) => [x.k, x.kind]), [['e2', 'continue'], ['film', 'continue']], 'a title the profile may not see is left out');
  assert.deepStrictEqual(out[0], { k: 'e2', kind: 'continue', t: 'episode', n: 'Dark', p: 100, d: 3000, at: now - 500, s: 1, e: 2, et: 'Lies', wide: 'http://p/dark-bd.jpg', tall: 'http://p/dark.jpg' }, 'an episode found through its series');
  assert.strictEqual(out[1].wide, 'https://image.tmdb.org/t/p/w780/heat-bd.jpg');
  assert.strictEqual(out[1].tall, 'https://image.tmdb.org/t/p/w342/heat.jpg');
});

test('the next episode after one finished; nothing once seen, hidden, too old or at the end', async () => {
  const finished = { e1: { p: 0, d: 3000, w: true, sk: 'show', at: now - DAY } };
  assert.deepStrictEqual((await watchNext({ progress: finished }, options())).map((x) => [x.k, x.kind, x.at]), [['e2', 'next', now - DAY]]);
  assert.strictEqual((await watchNext({ progress: finished, seen: { e2: true } }, options())).length, 0, 'marked seen');
  assert.strictEqual((await watchNext({ progress: finished, seen: { show: true } }, options())).length, 0, 'the series marked seen');
  assert.strictEqual((await watchNext({ progress: finished, hidden: ['show'] }, options())).length, 0, 'the series hidden');
  assert.strictEqual((await watchNext({ progress: { e1: { ...finished.e1, at: now - 90 * DAY } } }, options())).length, 0, 'left months ago');
  assert.strictEqual((await watchNext({ progress: { e3: { p: 0, d: 3000, w: true, sk: 'show', at: now } } }, options())).length, 0, 'the last episode');
  assert.strictEqual((await watchNext({ progress: finished }, options({ episodes: async () => { throw new Error('slow'); } }))).length, 0, 'the provider did not answer');
});

test('finished films, barely started ones and an episode in progress are not offered twice', async () => {
  const data = { progress: { film: { p: 0, d: 6000, w: true, at: now }, e1: { p: 10, d: 3000, sk: 'show', at: now - 5 }, e2: { p: 0, d: 3000, w: true, sk: 'show', at: now - 10 } } };
  assert.deepStrictEqual(await watchNext(data, options()), [], 'a film watched, an episode started 10 s in, and its series\' latest is not finished');
});
