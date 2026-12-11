import { onCleanup } from 'solid-js';
import { api, key } from './api';
import { el, icon, live } from './dom';
import { date, number, plural, t } from './i18n';
import { picture, virtualList } from './virtual';
import type { Context } from './context';
import type { Item, RecordData } from './types';
export interface Person { id?: number; name: string; as?: string; img?: string }
export interface PersonHit { name: string; role: string; cast: string[]; dir: string[] }
export interface SearchExtra { people: PersonHit[]; aka: string[]; akaMore: string[] }
export const names = (list?: string): Person[] => [...new Set(String(list || '').split(',').map(name => name.trim()).filter(Boolean))].map(name => ({ name }));
/** Someone who both made a title and plays in it is listed once, with everything they did. */
export function once(people: Person[]): Person[] { const all = new Map<string, Person>(); for (const p of people) { const have = all.get(p.name); all.set(p.name, have ? { ...have, as: [...new Set([have.as, p.as].filter(Boolean))].join(' · ') } : p); } return [...all.values()]; }
export const worksOf = (hit: PersonHit) => [...new Set([...hit.cast, ...hit.dir])];
const address = (person: Person) => `person/${person.id || 0}?n=${key(person.name)}`;
const jobs: Record<string, string> = { cast: 'person.actor', dir: 'person.director', creator: 'person.creator', Actor: 'person.actor', Director: 'person.director', Creator: 'person.creator', Writer: 'person.writer', Producer: 'person.producer', Composer: 'person.composer' };
const jobName = (job?: string) => job && jobs[job] ? t(jobs[job]) : '';
function portrait(person: Person, width = 185) {
  const host = el('span', { class: 'person-art' }), photo = picture([person.img], width, () => host.append(icon('user'))); if (photo) host.append(photo);
  return host;
}
/** Names that open what each person made. On a server where people's pages are off, they stay plain names. */
export function peopleGrid(ctx: Context, people: Person[], open = !ctx.settings.off?.people) {
  return el('div', { class: 'people' }, ...people.slice(0, 18).map(person => {
    const words = el('span', { class: 'person-text' }, el('strong', { content: person.name }), person.as ? el('span', { content: person.as }) : null);
    return open ? el('button', { type: 'button', class: 'person', 'data-focus-id': 'person:' + person.name, onclick: () => ctx.go(address(person)) }, portrait(person), words)
      : el('div', { class: 'person' }, portrait(person), words);
  }));
}
/** People found by the search field, shown above the titles. */
export function peopleHits(ctx: Context, hits: PersonHit[]) {
  return hits.slice(0, 6).map(hit => el('button', { type: 'button', class: 'person-hit', 'data-focus-id': 'person:' + hit.name, onclick: () => ctx.go(address(hit)) },
    icon('user'), el('span', { class: 'person-text' }, el('strong', { content: hit.name }), live(() => [jobName(hit.role), plural('catalog.count', worksOf(hit).length)].filter(Boolean).join(' · ')))));
}
/** A person: who they are, and what is here of theirs. Without TMDB, the providers' own cast lists still answer. */
export async function person(ctx: Context, view: HTMLElement, id: string, params: URLSearchParams) {
  const name = params.get('n') || '';
  const read = async (): Promise<RecordData> => {
    try { return await api(`/api/person/${key(id || '0')}?n=${key(name)}`, undefined, 'GET', ctx.signal); }
    catch (error) {
      if ((error as Error).name === 'AbortError' || !name) throw error;
      const hits = await api<PersonHit[]>(`/api/search/people?q=${key(name)}`, undefined, 'GET', ctx.signal), hit = hits.find(h => h.name.toLowerCase() === name.toLowerCase()) || hits[0];
      if (!hit) throw error;
      return { name: hit.name, dept: hit.role, here: worksOf(hit).map(k => ({ k })) };
    }
  };
  const show = async (data: RecordData) => {
    const here: RecordData[] = data.here || [], items = (await ctx.catalog.get(here.map(x => x.k))) as Item[];
    ctx.mount(() => {
      const day = (value?: string) => value && Number.isFinite(Date.parse(value)) ? date(Date.parse(value), { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : '';
      const life = live(() => [jobName(data.dept), [day(data.born), day(data.died)].filter(Boolean).join(' – '), data.place].filter(Boolean).join(' · '), 'p'); life.className = 'muted';
      view.replaceChildren(el('header', { class: 'person-header' }, portrait(data as Person, 342), el('div', {}, el('h1', { content: data.name || name }), life, data.bio ? el('p', { class: 'person-bio', content: data.bio }) : null)));
      if (!items.length) { view.append(el('div', { class: 'empty' }, el('h2', { text: 'person.none' }))); return; }
      view.append(live(() => plural('catalog.count', items.length, { n: number(items.length) }), 'h2'), virtualList({ id: 'person', total: items.length, slice: async (offset, limit) => items.slice(offset, offset + limit), open: ctx.open, progress: ctx.data.progress }));
    });
  };
  const data = await read(); await show(data);
  // Known from the titles here, the rest is being fetched: the page completes itself once.
  if (data.partial) { const later = setTimeout(() => { void read().then(full => { if (!full.partial && !view.contains(document.activeElement)) void show(full); else if (!full.partial) complete(view, full); }).catch(() => {}); }, 4000); ctx.mount(() => onCleanup(() => clearTimeout(later))); }
}
/** Adds what was missing without moving the remote: the list below is left as it is. */
function complete(view: HTMLElement, data: RecordData) {
  const words = view.querySelector('.person-header > div'); if (words && data.bio && !words.querySelector('.person-bio')) words.append(el('p', { class: 'person-bio', content: data.bio }));
}
