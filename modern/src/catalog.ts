import { api, LRU } from './api';
import { locale } from './i18n';
import { liteCatalog } from './device';
import type { Item, RecordData } from './types';
export class Catalog {
  private worker = new Worker('/modern/assets/catalog-worker.js?v=' + encodeURIComponent(document.querySelector<HTMLMetaElement>('meta[name=modern-version]')?.content || ''));
  private seq = 0;
  private requests = new Map<number, { resolve: (v: any) => void; reject: (v: any) => void }>();
  private listeners = new Set<() => void>();
  count = 0; total = 0; done = false;
  details = new LRU<string, Promise<Item>>(64);
  constructor() { this.worker.onmessage = e => { const r = e.data; if (r.event === 'progress') { this.update(r.data); return; } const pending = this.requests.get(r.id); this.requests.delete(r.id); if (r.error) pending?.reject(new Error(r.error)); else pending?.resolve(r.data); }; }
  private update(data: any) { Object.assign(this, data); for (const f of this.listeners) f(); }
  private call<T>(action: string, options = {}): Promise<T> { return new Promise((resolve, reject) => { const id = ++this.seq; this.requests.set(id, { resolve, reject }); this.worker.postMessage({ id, action, options }); }); }
  async load() { this.details.clear(); const data = await this.call<any>('load', { lite: liteCatalog() }); this.update(data); }
  onLoad(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  query(options: RecordData = {}) { return this.call<{ total: number; items: Item[]; groups: string[]; index: number; close: boolean }>('query', { ...options, locale: locale() }); }
  get(keys: string[]) { return this.call<Item[]>('get', { keys }); }
  detail(k: string, signal?: AbortSignal, season?: number) { const id = locale() + ':' + k + ':' + (season ?? ''); let p = this.details.get(id); if (!p) { p = api<Item>(`/api/item/${encodeURIComponent(k)}?locale=${locale()}${season === undefined ? '' : '&season=' + season}`, undefined, 'GET', signal); this.details.set(id, p); p.catch(() => this.details.clear()); } return p; }
  destroy() { this.worker.terminate(); for (const p of this.requests.values()) p.reject(new DOMException('Aborted', 'AbortError')); this.requests.clear(); this.listeners.clear(); }
}
