'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Modern, frontend } = require('../lib/modern');
const { localizeMetadata } = require('../lib/modern-metadata');
const { catchupAddress } = require('../lib/modern-catchup');

test('Modern preserves existing interface choices and defaults only new TV installations to Modern', () => {
  const req = (ua, cookie = '') => ({ headers: { 'user-agent': ua, cookie } });
  assert.equal(frontend(req('Android TV'), true), 'modern');
  assert.equal(frontend(req('Android'), true), 'modern');
  assert.equal(frontend(req('Android TV'), false), 'legacy');
  assert.equal(frontend(req('Chrome on Windows'), true), 'legacy');
  assert.equal(frontend(req('Android TV', 'iptv_ui=legacy'), true), 'legacy');
  assert.equal(frontend(req('Chrome', 'iptv_ui=modern'), false), 'modern');
  assert.equal(frontend(req('Chrome', 'other_iptv_ui=modern'), false), 'legacy');
});

test('Modern combines language JSON only, automatically discovers languages and preserves English fallback', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modern-languages-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const p of ['web/lang', 'modern/lang']) fs.mkdirSync(path.join(dir, p), { recursive: true });
  const write = (p, value) => fs.writeFileSync(path.join(dir, p), JSON.stringify(value));
  write('web/lang/fr.json', { name: 'Français', text: { Save: 'Enregistrer' } });
  write('web/lang/ar.json', { name: 'العربية', text: { Save: 'حفظ' } });
  write('modern/lang/en.json', { name: 'English', text: { save: 'Save', missing: 'English fallback' } });
  const modern = new Modern(dir), dicts = modern.dictionaries();
  assert.deepEqual(modern.languageList().map(l => l.code), ['en', 'ar', 'fr']);
  assert.equal(dicts.get('fr').text.save, 'Enregistrer');
  assert.equal(dicts.get('ar').text.save, 'حفظ');
  assert.equal(modern.languageList().find(l => l.code === 'ar').dir, 'rtl');
  assert.equal(dicts.get('en').text.missing, 'English fallback');
  assert.equal(modern.resource('/modern/lang/../../accounts.json'), null);
  assert.equal(modern.resource('/modern/assets/../../server.js'), null);
  assert.equal(modern.resource('/modern/assets/missing.js'), null);
});

test('all Modern languages have all Modern IDs and matching interpolation names', () => {
  const root = path.join(__dirname, '../modern/lang'), english = JSON.parse(fs.readFileSync(path.join(root, 'en.json'))).text;
  const placeholders = s => [...new Set((s.match(/\{\w+\}/g) || []))].sort();
  for (const f of fs.readdirSync(root).filter(f => f.endsWith('.json'))) {
    const dict = JSON.parse(fs.readFileSync(path.join(root, f))).text;
    for (const [id, source] of Object.entries(english)) {
      assert.ok(dict[id], f + ': ' + id);
      const sourceText = typeof source === 'string' ? source : Object.values(source)[0];
      for (const text of typeof dict[id] === 'string' ? [dict[id]] : Object.values(dict[id])) assert.deepEqual(placeholders(text), placeholders(sourceText), f + ': ' + id);
    }
  }
});

test('Modern build identity covers styles, workers, shell and dictionaries independently of the package version', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modern-version-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const p of ['web/lang', 'modern/lang', 'modern/dist']) fs.mkdirSync(path.join(dir, p), { recursive: true });
  const write = (p, value) => fs.writeFileSync(path.join(dir, p), value);
  write('modern/lang/en.json', JSON.stringify({ name: 'English', text: { home: 'Home' } }));
  write('web/lang/fr.json', JSON.stringify({ name: 'Français', text: { Home: 'Accueil' } }));
  write('modern/sw.js', "const VERSION = '__VERSION__';");
  for (const name of ['app.js', 'style.css', 'catalog-worker.js']) write('modern/dist/' + name, name);
  write('modern/dist/index.html', '<meta name="modern-version" content="__V__"><script src="app.js?v=__V__"></script>');
  const modern = new Modern(dir), original = modern.version(); assert.match(original, /^[a-f0-9]{16}$/); assert.equal(modern.version(), original);
  for (const file of ['modern/dist/style.css', 'modern/dist/catalog-worker.js', 'modern/dist/index.html', 'modern/sw.js', 'modern/lang/en.json', 'web/lang/fr.json']) {
    const previous = modern.version(); fs.appendFileSync(path.join(dir, file), ' '); assert.notEqual(modern.version(), previous, file);
  }
  const current = modern.version(), response = modern.resource('/modern/version.json'); assert.equal(JSON.parse(response.body).version, current); assert.equal(response.cache, 'no-store');
  assert.match(modern.resource('/modern/sw.js').body, new RegExp(current)); assert.match(modern.html({ headers: {} }, 'Brand'), new RegExp(current));
  const future = new Date(Date.now() + 5000); fs.utimesSync(path.join(dir, 'modern/dist/app.js'), future, future); assert.equal(modern.version(), current, 'timestamps alone do not change the content identity');
});

test('localized TMDB metadata is request-scoped and keeps the content name, filters and parental rating', async () => {
  const calls = [], original = { tmdb: 42, plot: 'Household plot', c: 'R', lg: ['ja'] };
  const tmdb = { enabled: () => true, map: { data: { m: { k: { id: 42, type: 'movie' } } } }, meta: { data: { m: { k: original } } }, get: async (route, params) => { calls.push([route, params]); return { id: 42, title: 'Titre', overview: 'Résumé', genres: [{ name: 'Drame' }] }; } };
  const out = { n: 'Provider title', c: 'R', lg: ['ja'], plot: 'Household plot' };
  await localizeMetadata(tmdb, { k: 'k' }, out, 'fr');
  assert.equal(out.plot, 'Résumé'); assert.equal(out.localizedTitle, 'Titre'); assert.equal(out.n, 'Provider title'); assert.equal(out.c, 'R'); assert.deepEqual(out.lg, ['ja']);
  assert.equal(original.plot, 'Household plot'); assert.equal(calls[0][1].language, 'fr');
  await localizeMetadata(tmdb, { k: 'k' }, out, '../bad'); assert.equal(calls.length, 1);
});

test('catch-up expands provider templates and rejects future, expired and oversized programmes', () => {
  const now = Date.now(), start = now - 3600e3, end = now - 1800e3;
  const item = { u: 'https://provider.test/live/a/b/123.ts', cu: { type: 'xc', days: 7 } };
  assert.match(catchupAddress(item, start, end), /^https:\/\/provider.test\/timeshift\/a\/b\/30\//);
  assert.equal(catchupAddress(item, now + 1000, now + 2000), null);
  assert.equal(catchupAddress(item, now - 9 * 86400e3, end), null);
  assert.equal(catchupAddress(item, start, start + 13 * 3600e3), null);
  assert.equal(catchupAddress({ ...item, cu: { type: 'default', source: 'https://provider.test/archive?from={utc}&duration={duration}' } }, start, end), `https://provider.test/archive?from=${Math.floor(start / 1000)}&duration=1800`);
});

test('TMDB trailer language is request-scoped with an English fallback', async () => {
  const { Tmdb } = require('../lib/tmdb');
  const calls = [], tmdb = { map: { data: { m: { k: { id: 42, type: 'movie' } } } }, getLang: () => 'de', get: async (_path, params) => { calls.push(params); return { results: [
    { site: 'YouTube', key: 'ENGLISH1234', type: 'Trailer', official: true, iso_639_1: 'en' },
    { site: 'YouTube', key: 'FRENCH12345', type: 'Trailer', official: true, iso_639_1: 'fr' },
  ] }; } };
  assert.equal(await Tmdb.prototype.trailer.call(tmdb, { k: 'k' }, 'fr'), 'FRENCH12345');
  assert.equal(calls[0].language, 'fr'); assert.equal(tmdb.getLang(), 'de');
  assert.equal(await Tmdb.prototype.trailer.call(tmdb, { k: 'k' }, 'ja'), 'ENGLISH1234');
});
