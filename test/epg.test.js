// Only the guide programmes of channels the catalogue uses stay in memory; the rest is read back when needed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { Epg } = require('../lib/epg');

test('keeps only used channels in memory, still knows the others, reads them back when they become used', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epg-'));
  const now = Date.now();
  const prog = (t) => [{ s: now - 1800e3, e: now + 1800e3, t }];
  fs.writeFileSync(path.join(dir, 'g1.json'), JSON.stringify({ channels: { 'a.us': { names: ['A'] }, 'b.us': { names: ['B'] } }, programmes: { 'a.us': prog('News A'), 'b.us': prog('News B') } }));
  let e = new Epg(dir);
  assert.ok(e.has('a.us') && e.has('b.us'));
  await e.useOnly(new Set(['a.us']));
  assert.strictEqual(e.idx.programmes.has('b.us'), false, 'b dropped from memory');
  assert.ok(e.has('b.us'), 'but still known to have programmes');
  assert.strictEqual(e.resolve({ name: 'B' }), 'b.us', 'and still linkable by name');
  // The next start reads only what's needed.
  e = new Epg(dir);
  assert.deepStrictEqual([...e.idx.programmes.keys()], ['a.us']);
  // A channel that becomes used is read back from disk.
  await e.useOnly(new Set(['a.us', 'b.us']));
  assert.strictEqual(e.nowNext('b.us').now.t, 'News B');
  // New guide data keeps the full copy on disk but only the needed part in memory.
  await e.useOnly(new Set(['a.us']));
  e.setSource('g1', { channels: { 'a.us': { names: ['A'] }, 'b.us': { names: ['B'] } }, programmes: { 'a.us': prog('A2'), 'b.us': prog('B2') } });
  assert.strictEqual(e.idx.programmes.has('b.us'), false);
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'g1.json'), 'utf8')).programmes['b.us']);
});

test('a guide id the provider puts on unrelated channels only counts for the channel it names', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epg-'));
  const now = Date.now(), prog = (t) => [{ s: now - 1800e3, e: now + 1800e3, t }];
  fs.writeFileSync(path.join(dir, 'g.json'), JSON.stringify({ channels: { 'Studio_Comedy.fr': { names: ['FR:Canal+Foot.SD'] }, 'France3.fr': { names: ['France 3'] }, 'Syfy.fr': { names: ['Syfy'] } }, programmes: { 'Studio_Comedy.fr': prog('Comedy'), 'France3.fr': prog('Regional'), 'Syfy.fr': prog('Sci-fi') } }));
  const e = new Epg(dir);
  const chans = [['FR:Planet+.QHD', 'Studio_Comedy.fr'], ['FR:Planet.Ci.HD', 'Studio_Comedy.fr'], ['FR:Syfy.SD', 'Studio_Comedy.fr'], ['FR:Canal+Foot.QHD', 'Studio_Comedy.fr'], ['FR:Planet+.HD', 'Studio_Comedy.fr'],
    ['France 3 Alpes', 'France3.fr'], ['France 3 Alsace', 'France3.fr'], ['France 3 Corse', 'France3.fr'], ['TF1 HD', 'TF1.fr'], ['TF1 4K', 'TF1.fr']].map(([name, tvgId]) => ({ name, tvgId }));
  const crowded = e.crowded(chans);
  assert.deepStrictEqual([...crowded].sort(), ['France3.fr', 'Studio_Comedy.fr'], 'one channel in several qualities is not a crowd');
  assert.strictEqual(e.agrees('Studio_Comedy.fr', 'FR:Planet+.QHD'), false);
  assert.strictEqual(e.agrees('Studio_Comedy.fr', 'FR:Canal+Foot.QHD'), true, 'the channel the guide names keeps it');
  assert.strictEqual(e.agrees('France3.fr', 'France 3 Alpes'), true, 'regional editions keep the national listings');
  assert.strictEqual(e.resolve({ tvgId: '', name: 'Syfy' }), 'Syfy.fr', 'left to its name, a channel finds its own guide');
});

test('a name spelt another way or with its country and quality still finds its guide, never one of another country', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epg-'));
  const now = Date.now(), prog = (t) => [{ s: now - 1800e3, e: now + 1800e3, t }];
  const ids = { 'PlanetePlus.fr': 'Planete+', 'ScienceEtVieTV.fr': 'Science et Vie TV', 'Syfy.fr': 'SyFy', 'Eurosport1.fr': 'Eurosport 1', 'Sport1.de': 'Sport 1' };
  fs.writeFileSync(path.join(dir, 'g.json'), JSON.stringify({ channels: Object.fromEntries(Object.entries(ids).map(([k, n]) => [k, { names: [n] }])), programmes: Object.fromEntries(Object.keys(ids).map((k) => [k, prog(k)])) }));
  const e = new Epg(dir);
  assert.strictEqual(e.resolve({ name: 'FR:Planet+.QHD' }), 'PlanetePlus.fr');
  assert.strictEqual(e.resolve({ name: 'FR:Science&Vie.HD' }), 'ScienceEtVieTV.fr');
  assert.strictEqual(e.resolve({ name: 'FR:Syfy.4k' }), 'Syfy.fr');
  assert.strictEqual(e.resolve({ name: 'UK:SYFY' }), null, 'a British channel does not take the French listings');
  assert.strictEqual(e.resolve({ name: 'UK:Eir.Sport1' }), null, 'nor does a name that only looks alike');
  assert.strictEqual(e.resolve({ name: 'beIN:Sport1' }), null, 'a package name is not a country to drop');
});
