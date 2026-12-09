'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { UserData } = require('../lib/userdata');
const { JsonFile } = require('../lib/store');
const { Recs } = require('../lib/recs');
const { isSeen, excludedKeys } = require('../modern/shared/seen');
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'superstation-seen-')), userdata = new UserData(dir);
  t.after(() => { for (const file of [...JsonFile.all]) if (file.file.startsWith(dir + path.sep)) { clearTimeout(file._timer); JsonFile.all.delete(file); } assert.equal(path.dirname(dir), path.resolve(os.tmpdir())); fs.rmSync(dir, { recursive: true, force: true }); });
  return { dir, userdata };
}
test('manual seen status persists per profile without inventing playback or ratings', t => {
  const { dir, userdata } = fixture(t), data = userdata.of('one').data;
  data.history = [{ k: 'other', s: 600 }]; data.progress = { other: { p: 600, d: 7200 } }; data.ratings = { film: 1 }; data.list = ['film']; data.prefs.historyPaused = true;
  const before = structuredClone(data);
  userdata.setSeen('one', 'film', true); userdata.setSeen('one', 'show', true);
  assert.equal(isSeen(data, { k: 'film' }), true); assert.equal(isSeen(data, { k: 'show' }), true);
  for (const field of ['history', 'progress', 'ratings', 'list']) assert.deepEqual(data[field], before[field]);
  assert.equal(isSeen(userdata.of('two').data, { k: 'film' }), false);
  userdata.of('one').flush(); assert.equal(new UserData(dir).snapshot('one').seen.film, true);
  userdata.migrateKeys('one', new Map([['film', 'canonical-film']])); assert.equal(userdata.snapshot('one').seen['canonical-film'], true); assert.equal(userdata.snapshot('one').seen.film, undefined);
});
test('automatic completion, manual undo and a later completed viewing remain consistent', t => {
  const { userdata } = fixture(t), item = { k: 'film' };
  userdata.progress('one', { k: 'film', p: 7100, d: 7200, t: 'movie' });
  assert.equal(isSeen(userdata.snapshot('one'), item), true);
  userdata.setSeen('one', 'film', false); assert.equal(isSeen(userdata.snapshot('one'), item), false);
  userdata.progress('one', { k: 'film', p: 200, d: 7200, t: 'movie' }); assert.equal(isSeen(userdata.snapshot('one'), item), false);
  userdata.progress('one', { k: 'film', p: 7200, d: 7200, t: 'movie' }); assert.equal(isSeen(userdata.snapshot('one'), item), true);
  userdata.progress('one', { k: 'ep1', sk: 'show', p: 3600, d: 3600, t: 'episode' });
  assert.equal(isSeen(userdata.snapshot('one'), { k: 'show' }), false, 'one completed episode never marks the whole series seen');
  userdata.setSeen('one', 'show', true); assert.ok(excludedKeys(userdata.snapshot('one')).includes('show')); assert.equal(userdata.snapshot('one').progress.show, undefined);
});
test('fresh cached recommendations immediately remove seen and rejected titles without mutating the cache', async t => {
  const { dir, userdata } = fixture(t), data = userdata.of('one').data;
  data.progress = { film: { w: true } }; data.seen = { show: true }; data.hidden = ['hidden']; data.ratings = { disliked: -1 };
  const keys = ['film', 'show', 'hidden', 'disliked', 'unseen'];
  const cached = { at: Date.now(), version: 'v1', top: keys, hero: 'show', household: keys, rows: [{ id: 'all', keys }, { id: 'empty', keys: ['show'] }] }, original = structuredClone(cached);
  const recs = new Recs({ dir, catalog: { version: 'v1', get: k => ({ k }) }, userdata, accounts: {}, tmdb: {} });
  recs.get = () => cached; recs.compute = () => { throw new Error('cached ranking should be reused'); };
  const result = await recs.fresh('one');
  assert.deepEqual(result.top, ['unseen']); assert.deepEqual(result.household, ['unseen']); assert.equal(result.hero, 'unseen'); assert.deepEqual(result.rows.map(r => r.keys), [['unseen']]); assert.deepEqual(cached, original);
  userdata.setSeen('one', 'show', false); userdata.setSeen('one', 'film', false);
  assert.deepEqual((await recs.fresh('one')).top, ['film', 'show', 'unseen']);
});
