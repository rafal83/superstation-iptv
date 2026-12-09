export type BrowseState = { group: string; sort: string; search: string };
const sorts = new Set(['new', 'az', 'rating']);
const storageKey = (profile: string, page: string) => `superstation.modern.browse.${profile}.${page}`;
export function readBrowseState(profile: string, page: string): BrowseState {
  try { const value = JSON.parse(localStorage.getItem(storageKey(profile, page)) || '{}'); return { group: String(value.group || '').slice(0, 300), sort: sorts.has(value.sort) ? value.sort : 'new', search: String(value.search || '').slice(0, 300) }; } catch { return { group: '', sort: 'new', search: '' }; }
}
export function writeBrowseState(profile: string, page: string, value: BrowseState) { try { localStorage.setItem(storageKey(profile, page), JSON.stringify(value)); } catch { /* Navigation still works when storage is disabled. */ } }
