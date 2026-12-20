import type { Item } from './types';
import { matchRank, norm, spelling } from './matching';
const worker = self as unknown as { postMessage: (data: unknown) => void; onmessage: ((e: MessageEvent) => void) | null };
let items: Item[] = [], index = new Map<string, Item>(), epoch = 0;
type Answer = { items: Item[]; close: boolean };
const answers = new Map<string, Answer>(), groups = new Map<string, string[]>();
let spell: ReturnType<typeof spelling> | undefined;
function groupsOf(type?: string) {
  let found = groups.get(type || '');
  if (!found) { const types = type?.split(','); found = [...new Set(items.filter(i => !types || types.includes(i.t)).map(i => i.g || '').filter(Boolean))].sort(); groups.set(type || '', found); }
  return found;
}
/**
 * The light catalogue's items (lib/catalog.js liteItem) as the full ones: the beginning of each picture's address is
 * in a table (P: "~3~poster.jpg"), smarter categories by number (SC). Its films come without addresses, which Modern
 * never reads from here (the server picks the stream).
 */
export function unpack(list: Item[], P?: string[], SC?: unknown[]) {
  if (!P && !SC) return;
  const un = (s: unknown) => { if (typeof s !== 'string' || s[0] !== '~') return s; const j = s.indexOf('~', 1), head = P?.[parseInt(s.slice(1, j), 36)]; return head == null ? s : head + s.slice(j + 1); };
  for (const it of list) { if (it.i) it.i = un(it.i) as string; if (it.u) it.u = un(it.u) as string; if (Array.isArray(it.a)) for (const alt of it.a) if (alt?.u) alt.u = un(alt.u); if (Array.isArray(it.sc) && SC) it.sc = it.sc.map((c: unknown) => typeof c === 'number' ? SC[c] : c); }
}
async function load(id: number, lite = false) {
  const ticket = ++epoch; items = []; index.clear(); answers.clear(); groups.clear(); spell = undefined;
  const first = await fetch('/api/catalog' + (lite ? '?lite=1' : ''), { credentials: 'same-origin' }); if (!first.ok) throw new Error(String(first.status));
  const etag = first.headers.get('etag') || '', data = await first.json();
  function add(page: { items: Item[] }) { unpack(page.items, data.P, data.SC); for (const it of page.items) { items.push(it); index.set(it.k, it); } }
  add(data); worker.postMessage({ id, data: { count: items.length, total: data.total, done: data.pages <= 1 } });
  for (let page = 1; page < data.pages; page++) {
    if (ticket !== epoch) return;
    const res = await fetch(`/api/catalog?page=${page}&v=${encodeURIComponent(etag)}${lite ? '&lite=1' : ''}`, { credentials: 'same-origin' });
    if (res.status === 409) { await load(id, lite); return; }
    if (!res.ok) throw new Error(String(res.status)); add(await res.json()); answers.clear(); groups.clear(); spell = undefined;
    worker.postMessage({ event: 'progress', data: { count: items.length, total: data.total, done: page === data.pages - 1 } });
  }
}
worker.onmessage = async e => {
  const { id, action, options: q = {} } = e.data;
  try {
    if (action === 'load') { await load(id, !!q.lite); return; }
    if (action === 'get') { worker.postMessage({ id, data: q.keys.map((k: string) => index.get(k)).filter(Boolean) }); return; }
    if (action === 'query') {
      const token = JSON.stringify([q.type, q.search, q.group, q.sort, q.keys, q.exclude, q.locale, q.also, q.unlocked]); let answer = answers.get(token);
      if (!answer) {
        // 'keys': the order the caller gave them in (favourites and My List, the latest choice first).
        const order = q.sort === 'keys' ? new Map<string, number>(q.keys.map((k: string, i: number) => [k, i])) : undefined;
        const wanted = q.keys ? new Set(q.keys) : null, excluded = new Set(q.exclude || []), words = norm(q.search || '').split(/\s+/).filter(Boolean), types = q.type?.split(',');
        // 'unlocked': without the titles behind a PIN, except the one given.
        const fits = (it: Item) => !excluded.has(it.k) && (!types || types.includes(it.t)) && (!q.group || it.g === q.group) && (!wanted || wanted.has(it.k)) && (!q.unlocked || !it.lk || it.k === q.unlocked);
        // 'also': titles found another way (another name, a person), after those whose name matches.
        const also = new Set<string>(words.length ? q.also || [] : []); let close = false;
        let result = items.filter(it => fits(it) && (!words.length || also.has(it.k) || (name => words.every((word: string) => name.includes(word)))(norm(it.n))));
        if (words.length && !result.length) { spell ||= spelling(items.map(it => it.n)); const near = spell(words); if (near) { result = items.filter(it => fits(it) && near(it.n)); close = result.length > 0; } }
        if (q.sort === 'match' && words.length) { const whole = words.join(' '), rank = new Map(result.map(it => [it, matchRank(it.n, whole, words)])); result.sort((a, b) => rank.get(a)! - rank.get(b)! || (b.r || 0) - (a.r || 0)); }
        else if (order) result.sort((a, b) => order.get(a.k)! - order.get(b.k)!);
        else if (q.sort === 'az') { const collator = new Intl.Collator(q.locale || 'en', { numeric: true, sensitivity: 'base' }); result.sort((a, b) => collator.compare(a.n, b.n)); }
        else if (q.sort === 'rating') result.sort((a, b) => (b.r || 0) - (a.r || 0));
        else if (q.sort === 'year') result.sort((a, b) => (b.y || 0) - (a.y || 0) || (b.ad || 0) - (a.ad || 0));
        else result.sort((a, b) => (b.ad || 0) - (a.ad || 0));
        answer = { items: result, close }; answers.set(token, answer); while (answers.size > 32) answers.delete(answers.keys().next().value!);
      }
      worker.postMessage({ id, data: { total: answer.items.length, items: answer.items.slice(q.offset || 0, (q.offset || 0) + (q.limit || 60)), groups: groupsOf(q.type), close: answer.close, index: q.at ? answer.items.findIndex(it => it.k === q.at) : -1 } });
    }
  } catch (error) { worker.postMessage({ id, error: (error as Error).message }); }
};
