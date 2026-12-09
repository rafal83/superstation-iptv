import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundle = await build({ entryPoints: ['src/youtube.ts'], bundle: true, write: false, format: 'esm' });
const { youtubeEmbed } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));

test('both trailer players identify the real site and override no-referrer to avoid YouTube error 153', () => {
  for (const preview of [false, true]) {
    const config = youtubeEmbed('wCqP4d0tXb0', 'https://flix.example', 'fr', preview), url = new URL(config.src);
    assert.equal(url.origin, 'https://www.youtube-nocookie.com');
    assert.equal(url.searchParams.get('origin'), 'https://flix.example');
    assert.equal(url.searchParams.get('hl'), 'fr');
    assert.equal(config.referrerpolicy, 'strict-origin-when-cross-origin');
  }
});

test('background trailers request sound and remain controllable, with an explicit muted fallback', () => {
  const preview = youtubeEmbed('wCqP4d0tXb0', 'https://flix.example', 'en', true), url = new URL(preview.src);
  assert.equal(url.searchParams.get('enablejsapi'), '1');
  assert.equal(url.searchParams.get('mute'), '0');
  assert.equal(new URL(youtubeEmbed('wCqP4d0tXb0', 'https://flix.example', 'en', true, true).src).searchParams.get('mute'), '1');
  assert.equal(url.searchParams.get('controls'), '0');
  const modal = youtubeEmbed('wCqP4d0tXb0', 'https://flix.example', 'en');
  assert.equal(new URL(modal.src).searchParams.has('controls'), false);
  assert.equal(new URL(modal.src).searchParams.has('mute'), false);
  assert.equal(modal.allowfullscreen, true);
  assert.match(modal.allow, /fullscreen/);
});
