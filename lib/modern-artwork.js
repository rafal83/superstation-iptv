'use strict';
// Title artwork for Modern's landscape cards and banners: the title's own lettering (logo) and a landscape picture
// that already carries it (wide). Both come from TMDB's images, in the viewer's language, else English.
const { IMG, logoOf } = require('./tmdbmore');
const MONTH = 30 * 86400e3;

/** { wide, logo } out of TMDB's images. A picture in another language never beats lettering in the viewer's own. */
function pickArtwork(images, locale) {
  const lang = String(locale || 'en').slice(0, 2);
  const own = (list) => (list || []).some((x) => x && x.file_path && x.iso_639_1 === lang);
  const titled = (code) => ((images && images.backdrops) || [])
    .filter((x) => x && x.file_path && x.iso_639_1 === code && (x.width || 1280) >= 780 && Math.abs((x.aspect_ratio || 1.778) - 1.778) < 0.08)
    .sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0) || (b.width || 0) - (a.width || 0))[0];
  const best = titled(lang) || (own(images && images.logos) ? null : titled('en'));
  return { wide: best ? IMG + 'w780' + best.file_path : '', logo: logoOf({ images: images || {} }, lang) };
}

class ModernArtwork {
  /** deps: { tmdb, more: TmdbMore } */
  constructor({ tmdb, more }) { this.tmdb = tmdb; this.more = more; this.asking = new Map(); }

  /** One title's artwork, or null when TMDB doesn't know it. Titles are never matched just for this. */
  of(k, locale) {
    const match = this.tmdb.enabled() && this.tmdb.map.data.m[k];
    if (!match || !match.id || !match.type) return Promise.resolve(null);
    const lang = String(locale || 'en').slice(0, 2), id = `${match.type}/${match.id}/${lang}`;
    if (!this.asking.has(id)) this.asking.set(id, this.fetch(match, k, lang).finally(() => this.asking.delete(id)));
    return this.asking.get(id);
  }
  async fetch(match, k, lang) {
    const page = this.more.titleReq(match);
    // The title's page was fetched already (opened, or ahead of time): its answer has the same pictures.
    if (page.lang === lang && (await this.more.saved({ k })).have) {
      const j = await this.tmdb.get(page.p, page.params, Infinity);
      if (j && j.images) return pickArtwork(j.images, lang);
    }
    const j = await this.tmdb.get(`/${match.type}/${match.id}/images`, { include_image_language: [...new Set([lang, 'en', 'null'])].join(',') }, MONTH);
    return pickArtwork(j, lang);
  }
  /**
   * Several at once: { items: { key: { wide, logo } }, pending: [keys] }. A row never waits for its slowest title:
   * what TMDB hasn't answered within `wait` ms is still being fetched, and is there when it's asked for again.
   */
  async many(titles, locale, wait = 2500) {
    const items = {}, pending = new Set(titles.map((x) => x.k));
    let timer;
    await Promise.race([
      Promise.all(titles.map(async ({ k, title }) => { const art = await this.of(title, locale).catch(() => null); pending.delete(k); if (art) items[k] = art; })),
      new Promise((done) => { timer = setTimeout(done, wait); }),
    ]);
    clearTimeout(timer);
    return { items: { ...items }, pending: [...pending] };
  }
}
module.exports = { ModernArtwork, pickArtwork };
