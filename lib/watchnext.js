'use strict';
/**
 * What the TV's own home screen shows in "Continue watching" (Android TV / Google TV, tv-apps/android): the films and
 * episodes started and not finished, as in Modern's row of that name, and the next episode of a series whose last
 * episode watched was finished. Latest first.
 */
const { isSeen } = require('../modern/shared/seen');

const DAY = 86400000;
const NEXT_WITHIN = 60 * DAY; // (a series left months ago isn't "next" any more)

// TMDB pictures at the size the home screen shows them; others as they are.
const sized = (url, w) => (/image\.tmdb\.org/.test(url || '') ? url.replace(/^http:/i, 'https:').replace(/\/t\/p\/[^/]+\//, `/t/p/w${w}/`) : url || '');

/**
 * data: the profile's snapshot (progress, seen, hidden). find(k): the item the profile may see, or null.
 * episodes(sk): a series' episodes in order (a promise; [] when the provider doesn't answer).
 */
async function watchNext(data, { find, episodes, now = Date.now(), limit = 20, shows = 8 }) {
  const progress = data.progress || {}, hidden = new Set(data.hidden || []);
  const showSeen = (sk) => !!sk && !!data.seen && data.seen[sk] === true;
  const lists = new Map();
  const episodesOf = (sk) => { if (!lists.has(sk)) lists.set(sk, Promise.resolve(episodes(sk)).catch(() => [])); return lists.get(sk); };
  // An episode not loaded since the server started is found through its series.
  const resolve = async (k, sk) => find(k) || (sk && find(sk) ? (await episodesOf(sk)).find((e) => e.k === k) || null : null);
  const entries = Object.entries(progress).filter(([k, p]) => p && p.at && !hidden.has(k) && !hidden.has(p.sk) && !showSeen(p.sk)).sort((a, b) => b[1].at - a[1].at);

  const started = entries.filter(([k, p]) => p.p > 30 && p.d > p.p + 30 && !p.w && !isSeen(data, { k })).slice(0, limit);
  // The latest episode of each series, when it was finished.
  const lastOfShow = new Map();
  for (const [k, p] of entries) if (p.sk && !lastOfShow.has(p.sk)) lastOfShow.set(p.sk, [k, p]);
  const finished = [...lastOfShow.values()].filter(([, p]) => p.w && now - p.at < NEXT_WITHIN).slice(0, shows);

  const out = (await Promise.all([
    ...started.map(async ([k, p]) => { const it = await resolve(k, p.sk); return it && entry('continue', it, p, p.sk ? find(p.sk) : null); }),
    ...finished.map(async ([k, p]) => {
      const show = find(p.sk); if (!show) return null;
      const eps = await episodesOf(p.sk), at = eps.findIndex((e) => e.k === k), next = at >= 0 ? eps[at + 1] : null;
      if (!next || isSeen(data, next) || progress[next.k] || hidden.has(next.k)) return null;
      return entry('next', next, { p: 0, d: next.d || 0, at: p.at }, show);
    }),
  ])).filter(Boolean);
  out.sort((a, b) => b.at - a.at);
  return out.slice(0, limit);
}

function entry(kind, it, p, show) {
  const episode = it.t === 'episode' || !!it.sk;
  // (A series' backdrop before an episode's picture: that is sometimes the series' poster, which is tall.)
  const wide = it.bd || (show && show.bd) || (episode ? it.logo : '') || '';
  const tall = (it.t === 'movie' ? it.poster || it.logo : show && (show.poster || show.logo)) || '';
  const o = { k: it.k, kind, t: episode ? 'episode' : 'movie', n: episode ? (show && show.n) || it.show || it.n : it.n, p: Math.round(p.p || 0), d: Math.round(p.d || it.d || 0), at: p.at };
  if (episode) { o.s = it.s; o.e = it.e; if (it.et) o.et = it.et; }
  if (it.y) o.y = it.y;
  if (wide) o.wide = sized(wide, 780);
  if (tall) o.tall = sized(tall, 342);
  return o;
}

module.exports = { watchNext };
