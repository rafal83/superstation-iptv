export type BrowseState = { group: string; sort: string; search: string; favourites?: boolean };
const sorts = new Set(['match', 'new', 'year', 'az', 'rating']);
const storageKey = (profile: string, page: string) => `superstation.modern.browse.${profile}.${page}`;
export function readBrowseState(profile: string, page: string, sort = 'new'): BrowseState {
  try { const value = JSON.parse(localStorage.getItem(storageKey(profile, page)) || '{}'); return { group: String(value.group || '').slice(0, 300), sort: sorts.has(value.sort) ? value.sort : sort, search: String(value.search || '').slice(0, 300), favourites: value.favourites === true }; } catch { return { group: '', sort, search: '', favourites: false }; }
}
export function writeBrowseState(profile: string, page: string, value: BrowseState) { try { localStorage.setItem(storageKey(profile, page), JSON.stringify(value)); } catch { /* Navigation still works when storage is disabled. */ } }
export function readChoice(profile: string, name: string, allowed: string[], fallback: string) { try { const value = localStorage.getItem(storageKey(profile, name)); return value && allowed.includes(value) ? value : fallback; } catch { return fallback; } }
export function writeChoice(profile: string, name: string, value: string) { try { localStorage.setItem(storageKey(profile, name), value); } catch {} }
