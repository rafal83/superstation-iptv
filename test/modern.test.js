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

test('Modern artwork prefers the viewer\'s language, then English, and never a foreign picture over their own lettering', () => {
  const { pickArtwork } = require('../lib/modern-artwork');
  const back = (lang, vote = 5, extra = {}) => ({ file_path: `/${lang || 'plain'}${vote}.jpg`, iso_639_1: lang, aspect_ratio: 1.778, width: 1920, vote_average: vote, ...extra });
  const logo = lang => ({ file_path: `/logo-${lang}.png`, iso_639_1: lang, aspect_ratio: 3, width: 800 });
  assert.match(pickArtwork({ backdrops: [back(null, 9), back('en', 8), back('fr', 2), back('fr', 6)], logos: [logo('en')] }, 'fr').wide, /w780\/fr6\.jpg$/);
  assert.match(pickArtwork({ backdrops: [back('en', 8)], logos: [] }, 'fr').wide, /en8\.jpg$/);
  const own = pickArtwork({ backdrops: [back('en', 8)], logos: [logo('en'), logo('fr')] }, 'fr');
  assert.equal(own.wide, ''); assert.match(own.logo, /logo-fr\.png$/);
  assert.equal(pickArtwork({ backdrops: [back(null, 9), back('de', 9), back('fr', 9, { aspect_ratio: 1 })], logos: [] }, 'fr').wide, '');
  assert.deepEqual(pickArtwork({}, 'fr'), { wide: '', logo: '' });
});

test('Modern artwork reuses a saved title page, shares one request per title and does not wait for a slow one', async () => {
  const { ModernArtwork } = require('../lib/modern-artwork');
  const asked = [];
  let release;
  const images = { backdrops: [{ file_path: '/w.jpg', iso_639_1: 'fr', aspect_ratio: 1.778, width: 1280 }], logos: [] };
  const tmdb = { enabled: () => true, map: { data: { m: { saved: { id: 1, type: 'movie' }, slow: { id: 2, type: 'tv' } } } },
    get: p => { asked.push(p); return p === '/movie/1' ? Promise.resolve({ images }) : new Promise(resolve => { release = () => resolve(images); }); } };
  const more = { titleReq: mt => ({ p: `/${mt.type}/${mt.id}`, params: {}, lang: 'fr' }), saved: async it => ({ have: it.k === 'saved' }) };
  const artwork = new ModernArtwork({ tmdb, more });
  const titles = [{ k: 'saved', title: 'saved' }, { k: 'episode', title: 'slow' }, { k: 'slow', title: 'slow' }, { k: 'unknown', title: 'unknown' }];
  const first = await artwork.many(titles, 'fr', 30);
  assert.match(first.items.saved.wide, /w\.jpg$/); assert.equal(first.items.unknown, undefined);
  assert.deepEqual(first.pending.sort(), ['episode', 'slow']);
  assert.deepEqual(asked, ['/movie/1', '/tv/2/images']);
  const again = artwork.many(titles.slice(1, 3), 'fr', 1000); release();
  assert.deepEqual((await again).pending, []); assert.equal(asked.length, 2);
});

test('Modern home lists are checked whole, belong to one profile and leave Legacy’s rows alone', t => {
  const { cleanHomeRows, LIMIT } = require('../lib/modern-home'), { UserData } = require('../lib/userdata');
  const row = { id: 'list-1', name: '  Films récents  ', t: 'movie', g: 'FR | Action', sort: 'new', extra: 1 };
  assert.equal(cleanHomeRows(null), null);
  assert.deepEqual(cleanHomeRows([{ id: 'recommended', name: 'x' }, row]), [{ id: 'recommended' }, { id: 'list-1', name: 'Films récents', t: 'movie', g: 'FR | Action', sort: 'new' }]);
  assert.deepEqual(cleanHomeRows([{ ...row, t: 'live', mine: true }])[0], { id: 'list-1', name: 'Films récents', t: 'live', g: '', sort: 'new', mine: true });
  for (const bad of [undefined, {}, [null], [row, row], [{ ...row, id: '../x' }], [{ ...row, t: 'episode' }], [{ ...row, sort: 'random' }], Array.from({ length: LIMIT + 1 }, (_, i) => ({ ...row, id: 'l' + i }))]) assert.throws(() => cleanHomeRows(bad), { status: 400 });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'modern-home-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const data = new UserData(dir);
  assert.equal(data.snapshot('a').homeRows, null);
  data.setHomeRows('a', cleanHomeRows([row])); data.setHome('a', { hidden: ['recent'] });
  assert.equal(data.snapshot('a').homeRows[0].name, 'Films récents'); assert.deepEqual(data.snapshot('a').home.hidden, ['recent']); assert.equal(data.snapshot('b').homeRows, null);
  for (const f of data.files.values()) f.flush();
});
