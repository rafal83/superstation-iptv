import { createSignal } from 'solid-js';
import { api, cookie, setCookie, LRU } from './api';
import type { Dictionary, Language } from './types';
import fallbackEnglish from '../lang/en.json';
const [locale, setLocale] = createSignal('en');
const [errorRevision, setErrorRevision] = createSignal(0);
export { locale };
export let languages: Language[] = [];
const english: Dictionary = fallbackEnglish as Dictionary;
let active = english;
const dictionaries = new LRU<string, Dictionary>(3);
dictionaries.set('en', english);
const listeners = new Set<() => void>();
let generation = 0;
let channel: BroadcastChannel | undefined;
const errors = new LRU<string, Dictionary['text']>(2);
const loadingErrors = new Set<string>();
export function onLanguage(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
export function resolveLanguage(wanted: string[]): string {
  for (const raw of wanted) { const tag = raw.toLowerCase(); const match = languages.find(l => l.code === tag) || languages.find(l => l.code === tag.split('-')[0]); if (match) return match.code; }
  return 'en';
}
async function load(code: string): Promise<Dictionary> { return dictionaries.get(code) || dictionaries.set(code, await api<Dictionary>(`/modern/lang/${code}.json`)); }
export async function initI18n() {
  languages = await api<Language[]>('/modern/languages.json');
  await changeLanguage(cookie('iptv_lang'), false);
  try { channel = new BroadcastChannel('superstation-language'); channel.onmessage = () => { void changeLanguage(cookie('iptv_lang'), false); }; } catch {}
  window.addEventListener('storage', e => { if (e.key === 'iptv.language') void changeLanguage(cookie('iptv_lang'), false); });
  window.addEventListener('languagechange', () => { if (!cookie('iptv_lang')) void changeLanguage('', false); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void changeLanguage(cookie('iptv_lang'), false); });
}
export async function changeLanguage(chosen: string, persist = true) {
  const ticket = ++generation;
  const code = resolveLanguage(chosen ? [chosen] : Array.from(navigator.languages || [navigator.language]));
  let next: Dictionary;
  try { next = await load(code); } catch { next = english; }
  if (ticket !== generation) return;
  const applied = next === english ? 'en' : code;
  active = next; setLocale(applied);
  document.documentElement.lang = applied;
  document.documentElement.dir = next.dir || (/^(ar|fa|he|ur)(-|$)/.test(applied) ? 'rtl' : 'ltr');
  if (persist) { setCookie('iptv_lang', chosen ? applied : ''); try { localStorage.setItem('iptv.language', JSON.stringify({ code: chosen ? applied : '', at: Date.now() })); } catch {} channel?.postMessage(applied); }
  for (const fn of listeners) fn();
}
function value(id: string) { return active.text[id] ?? active.text[String(english.text[id])] ?? english.text[id] ?? ''; }
function interpolate(s: string, vars: Record<string, string | number> = {}) { return s.replace(/\{(\w+)\}/g, (all, name) => Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : all); }
export function t(id: string, vars?: Record<string, string | number>): string { locale(); const v = value(id); return interpolate(typeof v === 'string' ? v : Array.isArray(v) ? v[0] : v.other || '', vars); }
export function plural(id: string, count: number, vars: Record<string, string | number> = {}) {
  locale(); const v = value(id); const category = new Intl.PluralRules(locale()).select(count);
  const order = ['zero', 'one', 'two', 'few', 'many', 'other'].filter(x => new Intl.PluralRules(locale()).resolvedOptions().pluralCategories.includes(x as Intl.LDMLPluralRule));
  const s = typeof v === 'string' ? v : Array.isArray(v) ? v[Math.min(order.indexOf(category), v.length - 1)] : v[category] || v.other;
  return interpolate(s || '', { ...vars, n: number(count) });
}
export const number = (n: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale(), options).format(n);
export const date = (n: number | string, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) => new Intl.DateTimeFormat(locale(), options).format(new Date(n));
export const clock = (n: number) => date(n, { hour: '2-digit', minute: '2-digit' });
export function duration(seconds: number, digital = false) {
  const sec = Math.max(0, Math.floor(seconds || 0)), h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60;
  if (digital) return [h || null, h ? number(m, { minimumIntegerDigits: 2 }) : number(m), number(s, { minimumIntegerDigits: 2 })].filter(x => x !== null).join(':');
  const unit = (v: number, u: string) => { try { return number(v, { style: 'unit', unit: u, unitDisplay: 'short' }); } catch { return t(`duration.${u}`, { n: number(v) }); } };
  return h ? [unit(h, 'hour'), m ? unit(m, 'minute') : ''].filter(Boolean).join(' ') : unit(Math.max(1, m), 'minute');
}
export function message(raw: string, notification = true): string {
  errorRevision(); const code = locale(), texts = errors.get(code) || {};
  // Backend messages are a separate namespace, fetched only when an error is actually shown.
  if (code !== 'en' && !errors.get(code) && !loadingErrors.has(code)) {
    loadingErrors.add(code);
    void api<Dictionary>(`/modern/errors/${code}.json`).then(dict => { if (!dict.text || typeof dict.text !== 'object') return; errors.set(code, dict.text); setErrorRevision(v => v + 1); }).catch(() => {}).finally(() => loadingErrors.delete(code));
  }
  const exact = texts[raw] || active.text[raw] || english.text[raw]; if (typeof exact === 'string') return exact;
  for (const source of Object.keys(texts)) {
    if (!source.includes('{') || source.replace(/\{\w+\}/g, '').length < 12 || typeof texts[source] !== 'string') continue;
    const names: string[] = [];
    const pattern = source.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_, name) => { names.push(name); return '([\\s\\S]*?)'; });
    const match = new RegExp('^' + pattern + '$').exec(raw);
    if (match) return interpolate(texts[source] as string, Object.fromEntries(names.map((name, i) => [name, match[i + 1]])));
  }
  return notification ? t('error.request', { detail: raw }) : raw;
}
