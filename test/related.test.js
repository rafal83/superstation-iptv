'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Recs } = require('../lib/recs');

function fixture(remote) {
  const items = [
    { k: 'seed', n: 'Original', col: 7, gn: ['Crime'], cast: 'A Person' },
    { k: 'saga', n: 'Next chapter', col: 7 },
    { k: 'tmdb', n: 'Titre français', y: 2020 },
    { k: 'genre', n: 'Another crime', gn: ['Crime'] },
    { k: 'show', n: 'Crime series', t: 'show', gn: ['Crime'] },
    { k: 'cast', n: 'Actor reunion', cast: 'A Person' },
    { k: 'unrelated', n: 'Romantic comedy', gn: ['Romance'], r: 10 },
    { k: 'seen', n: 'Completed', col: 7 }, { k: 'disliked', n: 'Rejected', col: 7 },
    { k: 'hidden', n: 'Hidden', col: 7 }, { k: 'restricted', n: 'Adults', col: 7 },
    { k: 'locked', n: 'Locked', col: 7 }, { k: 'broken', n: 'Unavailable', col: 7 },
    { k: 'duplicate', n: 'Another copy', col: 7 },
    { k: 'duplicate-seen', n: 'Completed copy', col: 7 },
    { k: 'duplicate-result', n: 'Next chapter', col: 7 },
    { k: 'episode', n: 'An episode', t: 'episode', col: 7 },
    { k: 'live', n: 'Live channel', t: 'live', col: 7 },
    { k: 'wrong-year', n: 'Remake', y: 1990 },
  ].map(it => ({ t: 'movie', lg: ['en'], y: 2020, ...it }));
  const data = { progress: { seen: { w: true } }, seen: {}, ratings: { disliked: -1 }, hidden: ['hidden'] };
  const catalog = { version: 'v1', items, get: k => items.find(i => i.k === k), filterFor: () => ({ test: it => it.k !== 'restricted' }), findTitle: n => items.filter(it => it.n === n).map(it => it.k) };
  const tmdb = { enabled: () => !!remote, related: remote, map: { data: { m: { seed: { id: 1, type: 'movie' }, duplicate: { id: 1, type: 'movie' }, seen: { id: 2, type: 'movie' }, 'duplicate-seen': { id: 2, type: 'movie' }, tmdb: { id: 3, type: 'movie' } } } } };
  const recs = new Recs({ catalog, userdata: { of: () => ({ data }) }, accounts: { profile: () => ({ id: 'p' }) }, tmdb });
  return { recs, items, data, options: { allow: it => !['locked', 'broken'].includes(it.k) }, seed: items[0] };
}

test('related titles rank saga, TMDB and metadata links, keeping only available distinct unseen titles', async () => {
  const f = fixture(async () => [{ id: 3, type: 'movie', title: 'English title', year: 2020, w: 1 }, { id: 4, type: 'movie', title: 'Remake', year: 2020, w: 1 }, { id: 5, type: 'movie', title: 'Absent from catalogue', w: 1 }]);
  const keys = await f.recs.related('p', f.seed, f.options);
  assert.deepEqual(keys.slice(0, 2), ['duplicate-result', 'tmdb']);
  assert.deepEqual(new Set(keys), new Set(['duplicate-result', 'tmdb', 'genre', 'show', 'cast']));
});

test('related metadata fallback works without TMDB, on failures and on a slow network', async () => {
  for (const remote of [null, async () => { throw Error('Offline'); }, () => new Promise(() => {})]) {
    const f = fixture(remote);
    const keys = await f.recs.related('p', f.seed, { ...f.options, waitMs: 5, limit: 3 });
    assert.equal(keys.length, 3);
    assert.ok(keys.includes('duplicate-result'));
    assert.ok(!keys.includes('unrelated'));
  }
});

test('new seen preferences are applied after TMDB completes; marking unseen restores eligibility', async () => {
  let release;
  const f = fixture(() => new Promise(resolve => { release = resolve; }));
  const job = f.recs.related('p', f.seed, f.options);
  f.data.seen.saga = true;
  release([]);
  assert.ok(!(await job).includes('saga'));
  f.recs.tmdb.enabled = () => false;
  f.data.seen.seen = false;
  assert.ok((await f.recs.related('p', f.seed, f.options)).some(k => ['seen', 'duplicate-seen'].includes(k)));
});

test('no links produces an empty row; live and episodes never seed recommendations', async () => {
  const f = fixture(null);
  assert.deepEqual(await f.recs.related('p', { k: 'unknown', n: 'Unique', t: 'movie', y: 2020, lg: ['en'] }), []);
  assert.deepEqual(await f.recs.related('p', { ...f.seed, t: 'live' }), []);
  assert.deepEqual(await f.recs.related('p', { ...f.seed, t: 'episode' }), []);
});
