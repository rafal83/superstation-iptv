import { batch, createSignal, type Accessor, type Setter } from 'solid-js';
import { api, key } from './api';
import type { Item, RecordData } from './types';
import { isSeen } from '../shared/seen';
type Client = (path: string, body?: unknown, method?: string) => Promise<RecordData>;
type Patch = (data: RecordData) => RecordData;
export class PersonalState {
  private base: Accessor<RecordData>;
  private setBase: Setter<RecordData>;
  private pending: Accessor<Record<string, Patch>>;
  private setPending: Setter<Record<string, Patch>>;
  private jobs = new Map<string, Promise<unknown>>();
  constructor(data: RecordData, follow: RecordData = {}, private client: Client = api) {
    [this.base, this.setBase] = createSignal<RecordData>({ ...data, seriesFollow: follow.follow || [], seriesMute: follow.mute || [] });
    [this.pending, this.setPending] = createSignal<Record<string, Patch>>({});
  }
  read(): RecordData { let data = this.base(); for (const patch of Object.values(this.pending())) data = patch(data); return data; }
  replace(data: RecordData, follow?: RecordData) { this.setBase(old => ({ ...data, seriesFollow: follow?.follow ?? old.seriesFollow ?? [], seriesMute: follow?.mute ?? old.seriesMute ?? [] })); }
  update(patch: RecordData) { this.setBase(data => ({ ...data, ...patch })); }
  progress(k: string, value: RecordData) { if (!value || typeof value !== 'object') return; this.setBase(data => { const seen = { ...(data.seen || {}) }; if (value.seenOverrideCleared) delete seen[k]; return { ...data, seen, progress: { ...(data.progress || {}), [k]: value } }; }); }
  busy(id: string) { return !!this.pending()[id]; }
  has(field: 'list' | 'favs' | 'hidden', k: string) { return (this.read()[field] || []).includes(k); }
  rating(k: string): number { return Number(this.read().ratings?.[k]) || 0; }
  queued(k: string) { return (this.read().queue || []).some((it: Item) => it.k === k); }
  followed(k: string) { return (this.read().seriesFollow || []).includes(k); }
  seen(item: Item) { return isSeen(this.read(), item); }
  markSeen(item: Item): Promise<boolean> {
    const on = !this.seen(item), patch: Patch = data => ({ ...data, seen: { ...(data.seen || {}), [item.k]: on } });
    const body = item.t === 'episode' && item.sk ? { on, sk: item.sk } : { on };
    return this.mutate(`seen:${item.k}`, patch, async () => !!(await this.client(`/api/seen/${key(item.k)}`, body, 'PUT')).on, (confirmed, data) => ({ ...data, seen: { ...(data.seen || {}), [item.k]: confirmed } }));
  }
  /** Every one of them seen. */
  allSeen(items: Item[]) { return items.length > 0 && items.every(it => this.seen(it)); }
  /** A season: all seen, or all unseen again when they already were. id names the action (busy(id)). */
  markAllSeen(id: string, items: Item[]): Promise<boolean> {
    const on = !this.allSeen(items), ks = items.map(it => it.k), sk = items.find(it => it.sk)?.sk;
    const patch = (value: boolean): Patch => data => { const seen = { ...(data.seen || {}) }; for (const k of ks) seen[k] = value; return { ...data, seen }; };
    return this.mutate(id, patch(on), async () => !!(await this.client('/api/seen', sk ? { ks, sk, on } : { ks, on }, 'PUT')).on, (confirmed, data) => patch(confirmed)(data));
  }
  private listPatch(field: string, k: string, on: boolean): Patch { return data => ({ ...data, [field]: on ? [k, ...(data[field] || []).filter((x: string) => x !== k)] : (data[field] || []).filter((x: string) => x !== k) }); }
  private mutate<T>(id: string, optimistic: Patch, request: () => Promise<T>, commit: (result: T, data: RecordData) => RecordData): Promise<T> {
    const active = this.jobs.get(id); if (active) return active as Promise<T>;
    this.setPending(old => ({ ...old, [id]: optimistic }));
    const task = Promise.resolve().then(request).then(result => { batch(() => { this.setBase(data => commit(result, data)); this.clear(id); }); return result; }, error => { this.clear(id); throw error; }).finally(() => this.jobs.delete(id));
    this.jobs.set(id, task); return task;
  }
  private clear(id: string) { this.setPending(old => { const next = { ...old }; delete next[id]; return next; }); }
  toggle(field: 'list' | 'favs' | 'hidden', k: string): Promise<boolean> {
    const on = !this.has(field, k), patch = this.listPatch(field, k, on);
    return this.mutate(`list:${field}:${k}`, patch, async () => !!(await this.client('/api/toggle', { field, k, on })).on, (confirmed, data) => this.listPatch(field, k, confirmed)(data));
  }
  rate(k: string, requested: 1 | -1): Promise<number> {
    const value = this.rating(k) === requested ? 0 : requested;
    const patch: Patch = data => { const ratings = { ...(data.ratings || {}) }; if (value) ratings[k] = value; else delete ratings[k]; return { ...data, ratings }; };
    return this.mutate(`rating:${k}`, patch, async () => { await this.client('/api/rate', { k, v: value }); return value; }, (_, data) => patch(data));
  }
  queue(item: Item): Promise<boolean> {
    const on = !this.queued(item.k);
    const patch: Patch = data => ({ ...data, queue: on ? [...(data.queue || []).filter((it: Item) => it.k !== item.k), item] : (data.queue || []).filter((it: Item) => it.k !== item.k) });
    return this.mutate(`queue:${item.k}`, patch, async () => { const result = await this.client('/api/queue', on ? { op: 'add', item } : { op: 'remove', k: item.k }); return result.queue || []; }, (queue, data) => ({ ...data, queue })).then(queue => queue.some((it: Item) => it.k === item.k));
  }
  follow(k: string): Promise<boolean> {
    const on = !this.followed(k), patch: Patch = data => this.listPatch('seriesMute', k, !on)(this.listPatch('seriesFollow', k, on)(data));
    return this.mutate(`follow:${k}`, patch, async () => !!(await this.client(`/api/series-follow/${key(k)}`, { on }, 'PUT')).follow, (confirmed, data) => this.listPatch('seriesMute', k, !confirmed)(this.listPatch('seriesFollow', k, confirmed)(data)));
  }
}
