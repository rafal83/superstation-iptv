import { createEffect, createRoot, getOwner, runWithOwner, onCleanup } from 'solid-js';
import { t, message } from './i18n';
import { textEntry } from './text-entry';
export type Child = Node | string | number | null | undefined | false;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const owner = getOwner();
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2).toLowerCase(), event => runWithOwner(owner, () => value(event)));
    else if (name === 'class') node.className = value;
    else if (name === 'text') createEffect(() => { node.textContent = t(value); });
    else if (name === 'label') { node.dataset.control = value; createEffect(() => node.setAttribute('aria-label', t(value))); }
    else if (name === 'placeholder') createEffect(() => node.setAttribute('placeholder', t(value)));
    else if (name === 'content') node.textContent = String(value ?? '');
    else if (name === 'value' || name === 'checked' || name === 'disabled') (node as any)[name] = value;
    else if (tag === 'img' && name === 'src' && typeof value === 'string' && typeof location !== 'undefined' && location.protocol === 'https:' && /^http:\/\//i.test(value)) node.setAttribute('src', '/api/img?u=' + encodeURIComponent(value));
    else if (value !== false && value != null) node.setAttribute(name, String(value));
  }
  for (const c of children.flat()) if (c !== undefined && c !== null && c !== false) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  if (tag === 'input' || tag === 'textarea') textEntry(node);
  return node;
}
export function live(fn: () => string, tag: keyof HTMLElementTagNameMap = 'span') { const node = el(tag); createEffect(() => { node.textContent = fn(); }); return node; }
export const tr = (id: string, vars?: Record<string, string | number>) => live(() => t(id, vars));
// Inline SVG paths are application-owned; provider data is always textContent or a DOM attribute.
const paths: Record<string, string> = {
  up: 'M12 20V4M5 11 12 4 19 11', down: 'M12 4V20M5 13 12 20 19 13', edit: 'M4 20 5 15 16 4 20 8 9 19ZM13 7 17 11', trash: 'M4 7H20M9 7V4H15V7M6 7 7 21H17L18 7M10 11V17M14 11V17',
  swap: 'M4 8H19M15 4 19 8 15 12M20 16H5M9 12 5 16 9 20', refresh: 'M20 7V3L16 7H20ZM20 7A9 9 0 1 0 21 15',
  thumbup: 'M7 10V21H3V10ZM7 10L11 3C14 3 14 6 13 10H19C21 10 21 12 20 15L19 19Q19 21 17 21H7',
  thumbdown: 'M17 14V3H21V14ZM17 14L13 21C10 21 10 18 11 14H5C3 14 3 12 4 9L5 5Q5 3 7 3H17',
  menu: 'M4 6H20M4 12H20M4 18H20', dots: 'M4.2 12A.8.8 0 1 1 5.8 12A.8.8 0 1 1 4.2 12M11.2 12A.8.8 0 1 1 12.8 12A.8.8 0 1 1 11.2 12M18.2 12A.8.8 0 1 1 19.8 12A.8.8 0 1 1 18.2 12', bell: 'M5 17H19L17 14V9A5 5 0 0 0 7 9V14ZM10 21H14',
  home: 'M3 11 12 3 21 11V21H15V14H9V21H3Z', search: 'M21 21 16 16M19 10.5A8.5 8.5 0 1 1 2 10.5A8.5 8.5 0 1 1 19 10.5',
  live: 'M3 6H21V20H3ZM7 2 12 6 17 2', film: 'M3 3H21V21H3ZM7 3V21M17 3V21M3 8H7M3 16H7M17 8H21M17 16H21',
  series: 'M3 8H21V21H3ZM6 5H18M9 2H15', list: 'M12 5V19M5 12H19', check: 'M4 12 9 17 20 6', play: 'M7 3 21 12 7 21Z', pause: 'M8 4V20M16 4V20',
  settings: 'M4 6H20M4 12H20M4 18H20M8 3V9M16 9V15M10 15V21', user: 'M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7M3 22Q3 14 12 14Q21 14 21 22',
  eye: 'M2 12Q12 1 22 12Q12 23 2 12M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12', clip: 'M3 4H21V20H3ZM10 8.5 16 12 10 15.5Z',
  back: 'M15 4 7 12 15 20', next: 'M9 4 17 12 9 20', close: 'M5 5 19 19M19 5 5 19', volume: 'M11 4 6 9H2V15H6L11 20ZM16 7Q23 12 16 17',
  globe: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M3 12H21M12 3Q4 12 12 21Q20 12 12 3', record: 'M20 12A8 8 0 1 1 4 12A8 8 0 1 1 20 12',
  grid: 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z', chat: 'M3 3H21V17H9L3 22Z', cast: 'M3 8V3H21V20H16M3 12Q11 12 11 20M3 16Q7 16 7 20',
  heart: 'M12 21Q-5 10 4 4Q9 1 12 7Q15 1 20 4Q29 10 12 21', info: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 11V18M12 6V7',
  full: 'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15', pip: 'M3 5H21V19H3ZM12 11H19V17H12Z', download: 'M12 3V16M6 10 12 16 18 10M3 21H21', guide: 'M3 3H21V21H3ZM3 9H21M9 9V21M9 15H21',
  mute: 'M11 4 6 9H2V15H6L11 20ZM23 9 17 15M17 9 23 15', audio: 'M4 9V15M8 6V18M12 3V21M16 7V17M20 10V14',
  radio: 'M3 8H21V21H3ZM5 8 18 2M17 13H19M17 17H19M12 15A3 3 0 1 1 6 15A3 3 0 1 1 12 15', star: 'M12 2 15 8 22 9 17 14 18 22 12 18 6 22 7 14 2 9 9 8Z',
  lock: 'M6 11H18V21H6ZM8.5 11V7.5A3.5 3.5 0 0 1 15.5 7.5V11', erase: 'M9 5H21V19H9L3 12ZM12 9 17 14M17 9 12 14',
};
export function icon(name: string) { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'icon'); const p = document.createElementNS(svg.namespaceURI, 'path'); p.setAttribute('d', paths[name] || paths.info); svg.append(p); return svg; }
export function button(id: string, action: () => unknown, symbol?: string, cls = '') {
  const label = tr(id); if (cls.split(' ').includes('icon-button')) label.className = 'sr-only';
  return el('button', { type: 'button', class: `button ${cls}`, 'data-control': id, onclick: () => { try { Promise.resolve(action()).catch(notifyError); } catch (e) { notifyError(e); } } }, symbol && icon(symbol), label);
}
export function link(id: string, href: string, symbol?: string, cls = '') { return el('a', { href, class: cls }, symbol && icon(symbol), tr(id)); }
const notices: { id: string; close: () => void }[] = [];
function showNotice(id: string, content: () => string, error: boolean) {
  const host = document.getElementById('notices'); if (!host) return;
  notices.find(n => n.id === id)?.close();
  while (notices.length >= 3) notices[0].close();
  createRoot(dispose => {
    const n = el('div', { class: 'notice' + (error ? ' error' : ''), role: error ? 'alert' : 'status' }, live(content));
    const entry = { id, close: () => { clearTimeout(timer); n.remove(); const index = notices.indexOf(entry); if (index >= 0) notices.splice(index, 1); dispose(); } };
    const timer = setTimeout(entry.close, error ? 9000 : 5000); notices.push(entry); host.append(n);
  });
}
export function notice(id: string, error = false) { showNotice(id, () => t(id), error); }
/** A notice whose words are already written (a notification from the server, in the app's language). */
export function say(text: () => string, id = 'say:' + text()) { showNotice(id, text, false); }
export function notifyError(error: unknown) { if ((error as Error)?.name === 'AbortError') return; const text = (error as Error)?.message || String(error); showNotice('error:' + text, () => message(text), true); }
export function modal(title: string, render: (body: HTMLElement, close: () => void) => void): Promise<void> {
  return new Promise(resolve => createRoot(dispose => {
    const before = document.activeElement as HTMLElement;
    const dialog = el('dialog', { class: 'modal', 'aria-modal': 'true' });
    const close = () => { dialog.close(); dialog.remove(); dispose(); if (before?.isConnected) before.focus({ preventScroll: true }); resolve(); };
    dialog.append(el('div', { class: 'modal-head' }, el('h2', { text: title }), button('back', close, 'back', 'button modal-back')), el('div', { class: 'modal-body' }));
    render(dialog.lastElementChild as HTMLElement, close);
    dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
    document.getElementById('overlays')!.append(dialog); dialog.showModal();
    queueMicrotask(() => (dialog.querySelector('.modal-body input:not(:disabled),.modal-body select:not(:disabled),.modal-body textarea:not(:disabled),.modal-body button:not(:disabled),.modal-body a,.modal-body summary') as HTMLElement || dialog.querySelector<HTMLElement>('.modal-back'))?.focus());
  }));
}
export function confirm(id = 'confirm.delete'): Promise<boolean> { return new Promise(resolve => { let answered = false; void modal(id, (body, close) => { body.append(el('div', { class: 'actions' }, button('cancel', () => { answered = true; resolve(false); close(); }), button('confirm', () => { answered = true; resolve(true); close(); }, undefined, 'primary'))); }).then(() => { if (!answered) resolve(false); }); }); }
export function prompt(id: string, type = 'text', initial = ''): Promise<string | null> { return new Promise(resolve => { let answered = false; void modal(id, (body, close) => { const input = el('input', { class: 'input', type, value: initial, label: id, required: true }); const submit = el('form', { onsubmit: (e: Event) => { e.preventDefault(); answered = true; resolve(input.value); close(); } }, input, el('button', { type: 'submit', class: 'button primary', text: 'continue' })); body.append(submit); }).then(() => { if (!answered) resolve(null); }); }); }
export function field(id: string, input: HTMLElement) { return el('label', { class: 'field', 'data-field': id }, tr(id), input); }
export function select(id: string, options: { value: string; label?: string; text?: string | (() => string) }[], value: string, change: (v: string) => unknown) {
  const s = el('select', { class: 'input', label: id, onchange: () => { Promise.resolve(change(s.value)).catch(notifyError); } });
  for (const o of options) { const opt = el('option', { value: o.value, ...(o.label ? { text: o.label } : typeof o.text === 'string' ? { content: o.text } : {}) }); if (typeof o.text === 'function') { const text = o.text; createEffect(() => { opt.textContent = text(); }); } s.append(opt); } s.value = value || '';
  s.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); void modal(id, (body, close) => { for (const option of Array.from(s.options)) { const b = el('button', { type: 'button', class: 'button block', content: option.textContent || '', onclick: () => { s.value = option.value; s.dispatchEvent(new Event('change', { bubbles: true })); close(); } }); body.append(b); } }); });
  return s;
}
export function cleanup(fn: () => void) { onCleanup(fn); }
