import type { RecordData } from './types';
export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
let connection = '';
export function setConnection(value: string) { connection = value; }
export async function api<T = RecordData>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST', signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, { method, credentials: 'same-origin', cache: 'no-store', signal, headers: { 'X-App': '1', ...(connection ? { 'X-Conn': connection } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
  let value: any;
  try { value = await res.json(); } catch { throw new ApiError(res.status || 502, 'error.invalidResponse'); }
  if (!res.ok) throw new ApiError(res.status, value.error || String(res.status));
  return value;
}
export const key = encodeURIComponent;
export class LRU<K, T> {
  private values = new Map<K, T>();
  constructor(public limit: number) {}
  get(k: K): T | undefined { const v = this.values.get(k); if (v !== undefined) { this.values.delete(k); this.values.set(k, v); } return v; }
  set(k: K, v: T): T { this.values.delete(k); this.values.set(k, v); while (this.values.size > this.limit) this.values.delete(this.values.keys().next().value!); return v; }
  clear() { this.values.clear(); }
}
export const deviceId = (() => { try { const id = localStorage.getItem('ip.device'); if (id) return JSON.parse(id); } catch {} const id = Math.random().toString(36).slice(2); try { localStorage.setItem('ip.device', JSON.stringify(id)); } catch {} return id; })();
export function cookie(name: string) { return document.cookie.split('; ').find(x => x.startsWith(name + '='))?.slice(name.length + 1) || ''; }
export function setCookie(name: string, value: string) { document.cookie = `${name}=${value}; path=/; SameSite=Lax; max-age=${value ? 31536000 : 0}${location.protocol === 'https:' ? '; Secure' : ''}`; }
