import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';

async function loadRatings() {
  const built = await esbuild.build({
    entryPoints: ['src/ratings.ts'],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    plugins: [{
      name: 'stub-dom',
      setup(build) {
        build.onResolve({ filter: /^\.\/dom$/ }, () => ({ path: 'stub-dom', namespace: 'stub' }));
        build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: `
            export function el(tag, attrs = {}, ...children) {
              return { tagName: tag.toUpperCase(), attrs, children: children.flat().filter(Boolean) };
            }
          `,
        }));
      },
    }],
  });
  const source = built.outputFiles[0].text;
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

test('Multi-platform ratings: formats each platform score, tone, and compact vote count', async () => {
  const { formatRating, formatVotes, compactRatingsFromItem } = await loadRatings();

  assert.equal(formatVotes(0), '');
  assert.equal(formatVotes(842), '842');
  assert.equal(formatVotes(4500), '4.5K');
  assert.equal(formatVotes(412300), '412K');
  assert.equal(formatVotes(1_240_000), '1.2M');

  assert.deepEqual(formatRating({ src: 'imdb', value: 8.6, votes: 2_100_000 }), {
    src: 'imdb', tag: 'IMDb', name: 'IMDb', text: '8.6', votes: '2.1M', tone: 'imdb',
  });
  assert.equal(formatRating({ src: 'tomatoes', value: 92 }).tone, 'rt-fresh');
  assert.equal(formatRating({ src: 'tomatoes', value: 92 }).text, '92%');
  assert.equal(formatRating({ src: 'tomatoes', value: 41 }).tone, 'rt-rotten');
  assert.equal(formatRating({ src: 'metacritic', value: 78 }).tone, 'mc-good');
  assert.equal(formatRating({ src: 'metacritic', value: 52 }).tone, 'mc-mixed');
  assert.equal(formatRating({ src: 'metacritic', value: 28 }).tone, 'mc-bad');
  assert.equal(formatRating({ src: 'letterboxd', value: 4.2 }).text, '4.2');
  assert.equal(formatRating({ src: 'rogerebert', value: 3.5 }).text, '3.5/4');
  assert.equal(formatRating({ src: 'popcorn', value: 88 }).text, '88%');
  assert.equal(formatRating({ src: 'imdb', value: -1 }), null);

  assert.deepEqual(compactRatingsFromItem({ k: 'm1', n: 'Film', t: 'movie', ri: 79, rtm: 84 }), [
    { src: 'imdb', value: 7.9 },
    { src: 'tomatoes', value: 84 },
  ]);
  assert.deepEqual(compactRatingsFromItem({ k: 'm2', n: 'Film 2', t: 'movie' }), []);
});

test('Multi-platform ratings: renders links on desktop and non-focusable spans on TV/kids', async () => {
  const { renderRatingPills } = await loadRatings();
  const sample = [
    { src: 'imdb', label: 'IMDb', value: 8.1, votes: 120000, url: 'https://www.imdb.com/title/tt0133093/' },
    { src: 'tomatoes', label: 'Rotten Tomatoes', value: 88, url: 'javascript:alert(1)' },
  ];

  const desktop = renderRatingPills(sample, { interactive: true, showVotes: true });
  assert.equal(desktop.length, 2);
  assert.equal(desktop[0].tagName, 'A');
  assert.equal(desktop[0].attrs.href, 'https://www.imdb.com/title/tt0133093/');
  assert.equal(desktop[0].children.length, 3, 'desktop detail pill includes src, value, and votes');
  assert.equal(desktop[1].tagName, 'SPAN', 'non-http URL is rejected and rendered as span');

  const tv = renderRatingPills(sample, { interactive: false, showVotes: false });
  assert.equal(tv[0].tagName, 'SPAN', 'TV mode renders non-focusable span');
  assert.equal(tv[0].children.length, 2, 'compact pill omits votes when showVotes is false');
});
