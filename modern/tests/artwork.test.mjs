import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async contents => { const bundle = await build({ stdin: { contents, resolveDir: 'src', loader: 'ts' }, bundle: true, write: false, platform: 'browser', conditions: ['browser'], format: 'esm' }); return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64')); };
const { artwork, knownArtwork, image } = await load("export { artwork, knownArtwork } from './artwork'; export { image } from './virtual';");
const answer = value => ({ ok: true, status: 200, json: async () => value });

test('cards drawn together share one request, and a slow title is asked for again without holding the others', async () => {
  const asked = []; let slowReady = false;
  globalThis.fetch = async path => {
    const keys = new URL(path, 'http://x').searchParams.get('k').split(','); asked.push(keys);
    const items = Object.fromEntries(keys.filter(k => k === 'a' || (k === 'slow' && slowReady)).map(k => [k, { wide: `/${k}.jpg`, logo: '' }]));
    const pending = slowReady ? [] : keys.filter(k => k === 'slow'); slowReady = true; return answer({ items, pending });
  };
  const slow = artwork('slow'), [a, same, none] = await Promise.all([artwork('a'), artwork('a'), artwork('unknown')]);
  assert.deepEqual(asked, [['slow', 'a', 'unknown']]);
  assert.equal(a.wide, '/a.jpg'); assert.equal(same, a); assert.deepEqual(none, { wide: '', logo: '' });
  assert.equal(knownArtwork('slow'), undefined); assert.equal(knownArtwork('a'), a);
  assert.equal((await slow).wide, '/slow.jpg'); assert.deepEqual(asked[1], ['slow']);
  await artwork('a'); assert.equal(asked.length, 2);
});

test('a failed request falls back to plain pictures and is tried again next time', async () => {
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  assert.deepEqual(await artwork('later'), { wide: '', logo: '' }); assert.equal(knownArtwork('later'), undefined);
  globalThis.fetch = async () => answer({ items: { later: { wide: '/later.jpg', logo: '' } }, pending: [] });
  assert.equal((await artwork('later')).wide, '/later.jpg');
});

test('pictures are asked for at the size they are shown, up to a full banner', () => {
  assert.equal(image('http://image.tmdb.org/t/p/w600_and_h900_bestv2/x.jpg', 500), 'https://image.tmdb.org/t/p/w500/x.jpg', 'a portrait crop asked for by a provider is undone');
  assert.equal(image('https://image.tmdb.org/t/p/original/x.jpg', 300), 'https://image.tmdb.org/t/p/w342/x.jpg');
  const size = width => /\/w(\d+)\//.exec(image('http://image.tmdb.org/t/p/w1280/x.jpg', width))[1];
  assert.deepEqual([150, 300, 480, 600, 1280].map(size), ['185', '342', '500', '780', '1280']);
});
