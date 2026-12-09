export interface GuideProgramme { s: number; e: number; t?: string; [key: string]: any }
export function guideCells(programmes: GuideProgramme[], from: number, to: number, shift = 0) {
  return programmes.map(p => ({ ...p, s: Number(p.s) + shift, e: Number(p.e) + shift }))
    .filter(p => Number.isFinite(p.s) && Number.isFinite(p.e) && p.e > p.s && p.e > from && p.s < to)
    .sort((a, b) => a.s - b.s)
    .map(programme => ({ programme, left: (Math.max(from, programme.s) - from) / (to - from) * 100, width: (Math.min(to, programme.e) - Math.max(from, programme.s)) / (to - from) * 100 }));
}
export type GuideFilters = { group: string; search: string; favourites: boolean };
export function readGuideFilters(profile: string): GuideFilters {
  try { const data = JSON.parse(localStorage.getItem('superstation.modern.guide.' + profile) || '{}'); return { group: String(data.group || '').slice(0, 300), search: String(data.search || '').slice(0, 300), favourites: data.favourites === true }; }
  catch { return { group: '', search: '', favourites: false }; }
}
export function writeGuideFilters(profile: string, value: GuideFilters) { try { localStorage.setItem('superstation.modern.guide.' + profile, JSON.stringify(value)); } catch {} }
