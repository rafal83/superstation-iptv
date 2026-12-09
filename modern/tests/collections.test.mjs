import test from 'node:test';import assert from 'node:assert/strict';import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/collections.ts'], bundle: true, write: false, format: 'esm' });
const { readCollection, writeCollection, collectionKeys } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('saved, liked and favourite collections never merge their membership', () => {
  const data = { list: ['saved'], ratings: { liked: 1, disliked: -1, neutral: 0 }, favs: ['channel'] };
  assert.deepEqual(collectionKeys(data, 'saved'), ['saved']); assert.deepEqual(collectionKeys(data, 'liked'), ['liked']); assert.deepEqual(collectionKeys(data, 'channels'), ['channel']);
});
test('collection and media type are remembered per profile, with explicit deep-link overrides', () => {
  const values = new Map(); globalThis.localStorage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  writeCollection('adult', { source: 'liked', type: 'show' });
  assert.deepEqual(readCollection('adult'), { source: 'liked', type: 'show' }); assert.deepEqual(readCollection('child'), { source: 'saved', type: 'movie' });
  assert.deepEqual(readCollection('adult', new URLSearchParams('collection=channels&type=movie')), { source: 'channels', type: 'movie' });
  values.set('superstation.modern.collection.bad', 'null'); assert.deepEqual(readCollection('bad'), { source: 'saved', type: 'movie' });
});
