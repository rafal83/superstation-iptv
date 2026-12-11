'use strict';
/**
 * The lists a profile shows on Modern's home page, in their order. Two kinds:
 *   { id: 'continueWatching' | 'newEpisodes' | 'recommended' }   made by the server from what the profile watches
 *   { id, name, t, g, sort }                     a slice of the catalogue: type, category ('' = all) and order
 *                                                (mine: true — the profile's favourite channels or My List instead)
 * null: the profile never changed them, so the page keeps following the defaults in modern/src/home-list.ts.
 * Legacy's own rows (userdata `home`) are separate and untouched.
 */
const { HttpError } = require('./util');
const AUTOMATIC = new Set(['continueWatching', 'newEpisodes', 'recommended']);
const TYPES = new Set(['movie', 'show', 'live']);
const SORTS = new Set(['new', 'year', 'rating', 'az']);
const LIMIT = 40;

function cleanHomeRows(rows) {
  if (rows === null) return null;
  if (!Array.isArray(rows)) throw new HttpError(400, 'These home lists can’t be read.');
  if (rows.length > LIMIT) throw new HttpError(400, 'There are too many lists on this home page: 40 at most.');
  const ids = new Set(), out = [];
  for (const row of rows) {
    const id = row && typeof row === 'object' ? String(row.id || '') : '';
    if (!/^[\w-]{1,40}$/.test(id) || ids.has(id)) throw new HttpError(400, 'These home lists can’t be read.');
    ids.add(id);
    if (AUTOMATIC.has(id)) { out.push({ id }); continue; }
    if (!TYPES.has(row.t) || !SORTS.has(row.sort)) throw new HttpError(400, 'These home lists can’t be read.');
    out.push({ id, name: String(row.name || '').trim().slice(0, 60), t: row.t, g: row.mine === true ? '' : String(row.g || '').slice(0, 300), sort: row.sort, ...(row.mine === true ? { mine: true } : {}) });
  }
  return out;
}
module.exports = { cleanHomeRows, LIMIT };
