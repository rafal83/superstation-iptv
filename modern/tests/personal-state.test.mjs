import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/personal-state.ts'], bundle: true, write: false, platform: 'browser', conditions: ['browser'], format: 'esm' });
const { PersonalState } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const initial = () => ({ list: ['saved'], favs: ['channel'], ratings: { saved: 1 }, queue: [{ k: 'queued', n: 'Q', t: 'movie' }], prefs: { volume: .5 } });
const deferred = () => { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no; }); return { promise, resolve, reject }; };

test('saved, favourite, liked, queued and followed states hydrate from server data', () => {
  const state = new PersonalState(initial(), { follow: ['series'], mute: [] });
  assert.equal(state.has('list', 'saved'), true); assert.equal(state.has('favs', 'channel'), true);
  assert.equal(state.rating('saved'), 1); assert.equal(state.queued('queued'), true); assert.equal(state.followed('series'), true);
});
test('list actions update immediately, coalesce repeated presses and accept the server result', async () => {
  const pending = deferred(), calls = [];
  const state = new PersonalState(initial(), {}, (...args) => { calls.push(args); return pending.promise; });
  const first = state.toggle('list', 'new'), repeated = state.toggle('list', 'new');
  assert.equal(first, repeated); assert.equal(state.has('list', 'new'), true); assert.equal(state.busy('list:list:new'), true);
  await Promise.resolve(); assert.equal(calls.length, 1); assert.deepEqual(calls[0][1], { field: 'list', k: 'new', on: true });
  pending.resolve({ on: true }); await first;
  assert.equal(state.busy('list:list:new'), false); assert.deepEqual(state.read().list, ['new', 'saved']);
});
test('failed actions roll back while preserving independent incoming changes', async () => {
  const pending = deferred(), state = new PersonalState(initial(), {}, () => pending.promise);
  const work = state.toggle('list', 'saved'); assert.equal(state.has('list', 'saved'), false);
  state.replace({ ...initial(), list: ['saved', 'other'], prefs: { volume: .8 } });
  pending.reject(new Error('offline')); await assert.rejects(work, /offline/);
  assert.equal(state.has('list', 'saved'), true); assert.equal(state.has('list', 'other'), true); assert.equal(state.read().prefs.volume, .8);
});
test('like and dislike are exclusive and selecting an active vote removes it', async () => {
  const writes = [], state = new PersonalState(initial(), {}, async (_path, body) => { writes.push(body); return { ok: true }; });
  await state.rate('saved', 1); assert.equal(state.rating('saved'), 0);
  await state.rate('saved', -1); assert.equal(state.rating('saved'), -1);
  await state.rate('saved', 1); assert.equal(state.rating('saved'), 1);
  await state.rate('saved', 1); assert.equal(state.rating('saved'), 0);
  assert.deepEqual(writes.map(x => x.v), [0, -1, 1, 0]);
});
test('queue add and remove reflect the canonical queue returned by the backend', async () => {
  let queue = initial().queue;
  const state = new PersonalState(initial(), {}, async (_path, body) => { queue = body.op === 'add' ? [...queue, body.item] : queue.filter(it => it.k !== body.k); return { queue }; });
  await state.queue({ k: 'queued', n: 'Q', t: 'movie' }); assert.equal(state.queued('queued'), false);
  await state.queue({ k: 'queued', n: 'Q', t: 'movie' }); assert.equal(state.queued('queued'), true); assert.equal(state.read().queue.length, 1);
});
test('series follow toggles both follow and mute states', async () => {
  const state = new PersonalState(initial(), { follow: ['series'] }, async (_path, body) => ({ follow: body.on, mute: !body.on }));
  await state.follow('series'); assert.equal(state.followed('series'), false); assert.deepEqual(state.read().seriesMute, ['series']);
  await state.follow('series'); assert.equal(state.followed('series'), true); assert.deepEqual(state.read().seriesMute, []);
});
test('an old profile request cannot change a newly selected profile', async () => {
  const pending = deferred(), oldProfile = new PersonalState(initial(), {}, () => pending.promise), newProfile = new PersonalState({ list: [], ratings: {} });
  const request = oldProfile.toggle('list', 'new'); pending.resolve({ on: true }); await request;
  assert.equal(oldProfile.has('list', 'new'), true); assert.equal(newProfile.has('list', 'new'), false);
});

test('seen actions are optimistic, coalesced, reversible and independent of playback history', async () => {
  const pending = deferred(), calls = [], movie = { k: 'film', n: 'Film', t: 'movie' };
  const state = new PersonalState({ ...initial(), seen: {}, history: [] }, {}, async (...args) => { calls.push(args); return pending.promise; });
  const first = state.markSeen(movie), repeated = state.markSeen(movie); assert.equal(state.seen(movie), true); assert.equal(state.busy('seen:film'), true);
  await Promise.resolve(); assert.equal(calls.length, 1); assert.deepEqual(calls[0], ['/api/seen/film', { on: true }, 'PUT']);
  pending.resolve({ on: true }); await first; await repeated; assert.equal(state.seen(movie), true); assert.deepEqual(state.read().history, []); assert.deepEqual(state.read().ratings, initial().ratings);
  const undo = new PersonalState(state.read(), {}, async (_path, body) => ({ on: body.on })); await undo.markSeen(movie); assert.equal(undo.seen(movie), false);
});
test('a failed seen update rolls back and automatic completion clears an earlier unseen override', async () => {
  const movie = { k: 'film', n: 'Film', t: 'movie' }, pending = deferred(), state = new PersonalState({ ...initial(), seen: {} }, {}, () => pending.promise);
  const action = state.markSeen(movie); state.update({ list: ['independent'] }); pending.reject(new Error('offline')); await assert.rejects(action, /offline/);
  assert.equal(state.seen(movie), false); assert.deepEqual(state.read().list, ['independent']);
  state.update({ seen: { film: false }, progress: { film: { w: true } } }); assert.equal(state.seen(movie), false);
  state.progress('film', { w: true, seenOverrideCleared: true }); assert.equal(state.seen(movie), true);
  state.progress('film', null); assert.equal(state.seen(movie), true);
});
test('an episode is marked seen with its series, a season all at once, and the season undoes when all were seen', async () => {
  const calls = [], state = new PersonalState({ ...initial(), seen: {}, progress: { e1: { w: true } } }, {}, async (path, body) => { calls.push([path, body]); return { on: body.on }; });
  const e1 = { k: 'e1', n: 'One', t: 'episode', sk: 'show', s: 1, e: 1 }, e2 = { k: 'e2', n: 'Two', t: 'episode', sk: 'show', s: 1, e: 2 };
  assert.equal(await state.markSeen(e2), true); assert.deepEqual(calls[0], ['/api/seen/e2', { on: true, sk: 'show' }]);
  assert.equal(state.allSeen([e1, e2]), true);
  assert.equal(await state.markAllSeen('seen-season:show:1', [e1, e2]), false); assert.deepEqual(calls[1], ['/api/seen', { ks: ['e1', 'e2'], sk: 'show', on: false }]);
  assert.equal(state.seen(e1), false); assert.equal(state.seen(e2), false); assert.equal(state.allSeen([]), false);
  const pending = deferred(), slow = new PersonalState({ ...initial(), seen: {} }, {}, () => pending.promise);
  const work = slow.markAllSeen('seen-season:show:1', [e1, e2]); assert.equal(slow.allSeen([e1, e2]), true); assert.equal(slow.busy('seen-season:show:1'), true);
  pending.reject(new Error('offline')); await assert.rejects(work, /offline/); assert.equal(slow.seen(e1), false);
});
