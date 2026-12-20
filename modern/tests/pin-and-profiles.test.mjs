import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async entry => { const bundle = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'browser' }); return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')); };
const { digitOf, isEraseKey } = await load('src/remote-back.ts');
const { straightIn, asksWhoIsWatching, setAskWhoIsWatching, markEntered } = await load('src/who.ts');
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };

test('the PIN pad reads digits from a keyboard, a numeric keypad and TV remotes, and nothing else', () => {
  assert.equal(digitOf({ key: '7', keyCode: 55 }), '7');
  assert.equal(digitOf({ key: 'Unidentified', keyCode: 48 }), '0');
  assert.equal(digitOf({ key: 'Unidentified', keyCode: 105 }), '9');
  for (const e of [{ key: 'Enter', keyCode: 13 }, { key: 'ArrowUp', keyCode: 38 }, { key: 'a', keyCode: 65 }, { key: 'F1', keyCode: 112 }]) assert.equal(digitOf(e), undefined);
  assert.equal(isEraseKey({ key: 'Backspace' }), true); assert.equal(isEraseKey({ key: 'Unidentified', keyCode: 46 }), true); assert.equal(isEraseKey({ key: 'Escape', keyCode: 27 }), false);
});
test('opening the app asks who is watching by default, a reload in the same session does not, and the device option opens straight in', () => {
  const local = store(), session = store();
  assert.equal(asksWhoIsWatching(local), true);
  assert.equal(straightIn('p1', asksWhoIsWatching(local), session), false);
  assert.equal(straightIn(null, false, session), false);
  markEntered(session); assert.equal(straightIn('p1', true, session), true);
  setAskWhoIsWatching(false, local); assert.equal(asksWhoIsWatching(local), false); assert.equal(straightIn('p1', asksWhoIsWatching(local), store()), true);
  setAskWhoIsWatching(true, local); assert.equal(asksWhoIsWatching(local), true);
});
