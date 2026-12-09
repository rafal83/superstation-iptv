import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/updates.ts'], bundle: true, write: false, platform: 'browser', conditions: ['browser'], format: 'esm' });
const { AppUpdates } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
function fixture() {
  const state = { version: 'one', safe: true, notifications: 0, prepared: [], reloaded: [] };
  const env = { version: async () => state.version, safe: () => state.safe, prepare: async version => { state.prepared.push(version); }, reload: version => state.reloaded.push(version), available: () => state.notifications++ };
  return { state, env, updates: new AppUpdates('one', env) };
}
test('unchanged builds do not reload; a changed build reloads once after preparation', async () => {
  const { state, updates } = fixture(); await updates.check(); assert.deepEqual(state.reloaded, []);
  state.version = 'two'; await updates.check(); await updates.apply();
  assert.deepEqual(state.prepared, ['two']); assert.deepEqual(state.reloaded, ['two']); assert.equal(state.notifications, 1);
});
test('playback and editing defer automatic updates without losing the pending build', async () => {
  const { state, updates } = fixture(); state.safe = false; state.version = 'two';
  await updates.check(); await updates.check(); assert.equal(state.notifications, 1); assert.deepEqual(state.prepared, []);
  state.safe = true; await updates.apply(); assert.deepEqual(state.reloaded, ['two']);
});
test('manual refresh reloads an unchanged build and retains its explicit request while blocked', async () => {
  const { state, env } = fixture(); let blocked = true;
  env.safe = forced => forced && !blocked; const updates = new AppUpdates('one', env);
  assert.equal(await updates.force(), false); blocked = false; await updates.apply(); assert.deepEqual(state.reloaded, ['one']);
});
test('a player opened while preparing the shell prevents reload until it is closed', async () => {
  const { state, env } = fixture(); let preparing;
  env.prepare = () => new Promise(resolve => { preparing = resolve; }); const updates = new AppUpdates('one', env);
  state.version = 'two'; const checking = updates.check(); await new Promise(resolve => setImmediate(resolve)); state.safe = false; preparing(); await checking;
  assert.deepEqual(state.reloaded, []); state.safe = true; env.prepare = async () => {}; await updates.apply(); assert.deepEqual(state.reloaded, ['two']);
});
test('network/preparation failures preserve the running app and allow retry', async () => {
  const { state, env } = fixture(); env.version = async () => { throw new Error('offline'); }; const updates = new AppUpdates('one', env);
  await assert.rejects(updates.force(), /offline/); assert.deepEqual(state.reloaded, []);
  env.version = async () => 'two'; env.prepare = async () => { throw new Error('offline'); }; await assert.rejects(updates.check(), /offline/); assert.deepEqual(state.reloaded, []);
  env.prepare = async () => {}; await updates.apply(); assert.deepEqual(state.reloaded, ['two']);
});
test('concurrent checks share one version request', async () => {
  const { env } = fixture(); let calls = 0, resolve; env.version = () => { calls++; return new Promise(ok => { resolve = ok; }); }; const updates = new AppUpdates('one', env);
  const first = updates.check(), second = updates.check(); resolve('one'); await Promise.all([first, second]); assert.equal(calls, 1);
});
