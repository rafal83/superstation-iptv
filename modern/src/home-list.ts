import type { RecordData } from './types';
/** The lists on the home page. Automatic ones only have an id; the others are a slice of the catalogue (lib/modern-home.js). */
export type HomeRow = { id: string; name?: string; t?: string; g?: string; sort?: string; mine?: boolean };
export const AUTOMATIC = ['continueWatching', 'newEpisodes', 'recommended'];
export const DEFAULTS: HomeRow[] = [
  { id: 'continueWatching' }, { id: 'newEpisodes' }, { id: 'recommended' },
  { id: 'onNow', name: '', t: 'live', g: '', sort: 'new' }, { id: 'topMovies', name: '', t: 'movie', g: '', sort: 'rating' }, { id: 'newSeries', name: '', t: 'show', g: '', sort: 'new' },
];
export const HOME_LIMIT = 40;
/** What the viewer picked out: favourite channels, or the films and series of My List. */
export const mineLabel = (type?: string) => type === 'live' ? 'catalog.favourites' : 'myList';
export const mineKeys = (data: RecordData, type?: string): string[] => (type === 'live' ? data.favs : data.list) || [];
/** Series followed or being watched that received episodes not played yet, the latest arrival first. */
export const newEpisodeKeys = (data: RecordData): string[] => Object.entries<RecordData>(data.newEps || {}).filter(([, x]) => x?.n > 0).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).map(([k]) => k);
export const typeLabel: Record<string, string> = { movie: 'movies', show: 'series', live: 'liveTV' };
/** Release year and rating mean nothing for a channel. */
export const sortsFor = (type: string) => type === 'live' ? ['new', 'az'] : ['new', 'year', 'rating', 'az'];
export const homeRows = (data: RecordData): HomeRow[] => Array.isArray(data.homeRows) ? data.homeRows : DEFAULTS;
export const isAutomatic = (row: HomeRow) => AUTOMATIC.includes(row.id);
const sameSource = (a: HomeRow, b: HomeRow) => a.t === b.t && (a.g || '') === (b.g || '') && a.sort === b.sort && !a.mine === !b.mine;
/** The name chosen, the page's own title for an original list, else what the list holds. */
export function rowName(row: HomeRow, t: (id: string) => string): string {
  if (row.name) return row.name;
  const original = DEFAULTS.find(d => d.id === row.id);
  if (original && (isAutomatic(row) || sameSource(row, original))) return t(row.id);
  if (row.mine) return row.t === 'live' ? t(mineLabel(row.t)) : `${t(mineLabel(row.t))} · ${t(typeLabel[row.t!])}`;
  return row.g || `${t(typeLabel[row.t!])} · ${t('sort.' + row.sort)}`;
}
export function moveRow(rows: HomeRow[], id: string, step: number): HomeRow[] {
  const from = rows.findIndex(r => r.id === id), to = from + step; if (from < 0 || to < 0 || to >= rows.length) return rows;
  const next = rows.slice(); next.splice(to, 0, next.splice(from, 1)[0]); return next;
}
export const removeRow = (rows: HomeRow[], id: string) => rows.filter(r => r.id !== id);
export const putRow = (rows: HomeRow[], row: HomeRow) => rows.some(r => r.id === row.id) ? rows.map(r => r.id === row.id ? row : r) : [...rows, row];
export const newRowId = () => 'list-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
