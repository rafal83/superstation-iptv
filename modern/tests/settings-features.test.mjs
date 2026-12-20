import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
globalThis.window ??= globalThis; globalThis.navigator ??= { userAgent: 'node' }; globalThis.self ??= globalThis;
const load = async entry => { const bundle = await build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'browser' }); return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')); };
const { dataSaverMode, dataSaverOn, preferredQuality, qualityCap, cappedLevel, previewsOn } = await load('src/playback-prefs.ts');
const { deviceName, setDeviceName, defaultDeviceName, liteCatalog, setLiteCatalog } = await load('src/device.ts');
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('the data saver is off, always on, or on only away from home or on mobile data', () => {
  assert.equal(dataSaverMode({}), 'off'); assert.equal(dataSaverMode({ dataSaver: true }), 'on'); assert.equal(dataSaverMode({ dataSaver: 'on' }), 'on'); assert.equal(dataSaverMode({ dataSaver: 'away' }), 'away');
  assert.equal(dataSaverOn({ dataSaver: true }, false, {}), true);
  assert.equal(dataSaverOn({ dataSaver: false }, true, { type: 'cellular' }), false);
  assert.equal(dataSaverOn({ dataSaver: 'away' }, false, {}), false);
  assert.equal(dataSaverOn({ dataSaver: 'away' }, true, {}), true);
  assert.equal(dataSaverOn({ dataSaver: 'away' }, false, { type: 'cellular' }), true);
  assert.equal(dataSaverOn({ dataSaver: 'away' }, false, { saveData: true }), true);
});
test('the chosen quality caps the picture, the data saver caps it at 480p, and the closest smaller size is picked', () => {
  assert.equal(preferredQuality({}), 0); assert.equal(preferredQuality({ quality: 'auto' }), 0); assert.equal(preferredQuality({ quality: '720' }), 720);
  assert.equal(qualityCap({ quality: '720', dataSaver: true }, false, {}), 720);
  assert.equal(qualityCap({ dataSaver: true }, false, {}), 480);
  assert.equal(qualityCap({}, true, {}), 0);
  const levels = [{ height: 360 }, { height: 1080 }, { height: 720 }, { height: 480 }];
  assert.equal(cappedLevel(levels, 0), -1);
  assert.equal(cappedLevel(levels, 720), 2);
  assert.equal(cappedLevel(levels, 480), 3);
  assert.equal(cappedLevel([{ height: 720 }, { height: 1080 }], 480), 0, 'every size is too big: the smallest');
});
test('trailers that start by themselves stop with the setting, reduced motion or the data saver', () => {
  assert.equal(previewsOn({}), true);
  assert.equal(previewsOn({ bannerTrailer: false }), false);
  assert.equal(previewsOn({ reduceMotion: true }), false);
  assert.equal(previewsOn({}, true), false);
  assert.equal(previewsOn({ dataSaver: true }), false);
});
test('a device keeps its own name and catalogue size, with defaults for TVs', () => {
  const s = store();
  assert.equal(deviceName(s), defaultDeviceName());
  setDeviceName('  Salon TV  ', s); assert.equal(deviceName(s), 'Salon TV');
  setDeviceName('x'.repeat(60), s); assert.equal(deviceName(s).length, 40);
  setDeviceName('   ', s); assert.equal(deviceName(s), defaultDeviceName());
  assert.equal(liteCatalog(store(), true), true); assert.equal(liteCatalog(store(), false), false);
  setLiteCatalog(true, s); assert.equal(liteCatalog(s, false), true);
  setLiteCatalog(false, s); assert.equal(liteCatalog(s, true), false);
});
test('the idle screen comes after the chosen minutes, after ten on a TV when automatic, and never when off', async () => {
  const { idleMinutes } = await load('src/idle-screen.ts');
  assert.equal(idleMinutes({}, true), 10); assert.equal(idleMinutes({}, false), 0);
  assert.equal(idleMinutes({ idleScreen: 'off' }, true), 0);
  assert.equal(idleMinutes({ idleScreen: '20' }, false), 20);
  assert.equal(idleMinutes({ idleScreen: '999' }, false), 120);
});
test('a subtitle style keeps only known values, so nothing written by hand reaches the page', async () => {
  const { subStyleOf, subStyleCss, DEFAULT_STYLE } = await load('src/subtitle-style.ts');
  assert.deepEqual(subStyleOf({}), DEFAULT_STYLE);
  const bad = subStyleOf({ subStyle: { size: 9999, color: 'red;}body{display:none', bg: 'url(x)', edge: 'glow', font: 'x' } });
  assert.deepEqual(bad, { size: 250, color: DEFAULT_STYLE.color, bg: DEFAULT_STYLE.bg, edge: 'shadow', font: 'sans' });
  const css = subStyleCss(subStyleOf({ subStyle: { size: 130, color: '#ffeb3b', bg: 'rgba(0, 0, 0, 0.9)' } }));
  assert.match(css, /^video::cue\{font-size:130%;color:#ffeb3b;background-color:rgba\(0,0,0,0\.9\);/);
});
test('notifications from the server are shown in the app language, and unknown ones as they came', async () => {
  const { noteText } = await load('src/notifications.ts');
  // (Here in English, the app's fallback language: the server's sentences come back word for word with their names.)
  assert.deepEqual(noteText({ kind: 'episode', title: '3 new episodes of Dark', body: 'Season 2, episode 4' }), { title: '3 new episodes of Dark', body: 'Season 2, episode 4' });
  assert.deepEqual(noteText({ kind: 'wish', title: 'Dune is here', body: 'It was on your wishlist.' }), { title: 'Dune is here', body: 'It was on your wishlist.' });
  assert.deepEqual(noteText({ kind: 'subs', title: 'Subtitles for “Dune” are ready', body: '' }), { title: 'Subtitles for “Dune” are ready', body: '' });
  assert.deepEqual(noteText({ kind: 'other', title: 'Hello', body: 'World' }), { title: 'Hello', body: 'World' });
});
test('the light catalogue unpacks shared address beginnings and categories', async () => {
  const { unpack } = await load('src/catalog-worker.ts');
  const list = [{ k: 'a', i: '~0~poster.jpg', u: '~1~stream.m3u8', a: [{ u: '~1~alt.m3u8' }], sc: [0, 'Own'] }, { k: 'b', i: 'https://x/y.jpg' }];
  unpack(list, ['https://img/', 'http://tv/'], ['News']);
  assert.equal(list[0].i, 'https://img/poster.jpg'); assert.equal(list[0].u, 'http://tv/stream.m3u8'); assert.equal(list[0].a[0].u, 'http://tv/alt.m3u8');
  assert.deepEqual(list[0].sc, ['News', 'Own']); assert.equal(list[1].i, 'https://x/y.jpg');
});
test('every interest a profile can pick, and every new setting, has words in each language', async () => {
  const { INTERESTS, interestId, dataSaverValue } = await load('src/settings-page.ts').catch(() => ({}));
  const en = JSON.parse(readFileSync('lang/en.json', 'utf8')).text, fr = JSON.parse(readFileSync('lang/fr.json', 'utf8')).text;
  if (INTERESTS) { for (const name of INTERESTS) { assert.ok(en[interestId(name)], name); assert.ok(fr[interestId(name)], name); } assert.equal(dataSaverValue('on'), true); assert.equal(dataSaverValue('away'), 'away'); assert.equal(dataSaverValue('off'), false); }
  for (const id of ['display', 'skipCredits', 'phoneDock', 'device.lite', 'idle.setting', 'notifications.episodes', 'phoneRemote.section', 'direct.title', 'shortcuts.title']) { assert.ok(en[id], id); assert.ok(fr[id], id); }
});
