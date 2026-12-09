'use strict';
// Translated display metadata is kept in TMDB's existing language-keyed HTTP cache, not meta.json.
async function localizeMetadata(tmdb, item, out, locale, selectedSeason) {
  if (!tmdb.enabled() || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i.test(locale)) return out;
  const match = tmdb.map.data.m[item.sk || item.k];
  if (!match || !match.id) return out;
  const language = locale;
  const j = await tmdb.get(`/${match.type}/${match.id}`, { language }, 7 * 86400e3);
  if (!j || !j.id) return out;
  let fallback;
  if (!j.overview && locale !== 'en') fallback = await tmdb.get(`/${match.type}/${match.id}`, { language: 'en' }, 7 * 86400e3).catch(() => null);
  out.plot = j.overview || (fallback && fallback.overview) || out.plot;
  out.localizedTitle = j.title || j.name || out.n;
  out.gn = (j.genres || []).map(x => x.name);
  out.metadataLocale = locale;
  const { IMG } = require('./tmdbmore');
  if (j.poster_path) out.i = IMG + 'w342' + j.poster_path;
  if (j.backdrop_path) out.bd = IMG + 'w1280' + j.backdrop_path;
  if (Array.isArray(out.episodes) && match.type === 'tv' && !match.eg) {
    const available = [...new Set(out.episodes.map(e => e.s).filter(Number.isInteger))].sort((a, b) => a - b);
    const wanted = Number.isInteger(selectedSeason) ? selectedSeason : available[0];
    const seasons = available.filter(s => s === wanted);
    // Only the visible season is fetched. Opening another one requests its own locale-aware response.
    for (let i = 0; i < seasons.length; i += 4) await Promise.all(seasons.slice(i, i + 4).map(async season => {
      const s = await tmdb.get(`/tv/${match.id}/season/${season}`, { language }, 7 * 86400e3).catch(() => null);
      if (!s || !Array.isArray(s.episodes)) return;
      const episodes = new Map(s.episodes.map(e => [e.episode_number, e]));
      for (const ep of out.episodes) if (ep.s === season) { const e = episodes.get(ep.e); if (e) { ep.et = e.name || ep.et; ep.plot = e.overview || ep.plot; } }
    }));
  }
  return out;
}
module.exports = { localizeMetadata };
