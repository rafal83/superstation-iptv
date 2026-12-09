import { createRoot, onCleanup } from 'solid-js';
import { el, button, live, notifyError, notice, select } from './dom';
import { t, number, date, onLanguage } from './i18n';
const readonly = new Set(['id', 'k', 'status', 'account', 'addedAt', 'createdAt', 'lastUsedAt', 'refreshing', 'testing', 'uniq', 'inUse', 'connTest', 'quota', 'reserve', 'hasSecret', 'setupDone']);
const choices: Record<string, string[]> = { subListen: ['spare', 'always', 'never'], routing: ['auto', 'server', 'direct-only'], mode: ['same', 'week', 'each'], order: ['shuffle', 'newest', 'oldest', 'alpha'], access: ['all', 'admin'] };
const templates: Record<string, any> = { groupRules: { match: '', to: '', hide: false, types: [] }, custom: { n: '', words: '', types: [] } };
/** Typed controls preserve the original object shape, including fields not exposed by this editor. */
export function configEditor(label: string, value: any, save: (data: any) => Promise<unknown>) {
  const clone = (x: any) => JSON.parse(JSON.stringify(x));
  let draft = clone(value ?? {}), read = () => draft, release: (() => void) | undefined;
  const body = el('div', { class: 'config-fields' });
  const form = el('form', { class: 'config-form', onsubmit: async (e: Event) => { e.preventDefault(); const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!; submit.disabled = true; try { draft = read(); await save(clone(draft)); notice('saved'); } catch (error) { notifyError(error); } finally { submit.disabled = false; } } }, body, el('button', { type: 'submit', class: 'button primary', text: 'save' }));
  const nameOf = (name: string) => t('config.field.' + name) || t(name) || name;
  function draw() {
    release?.(); release = createRoot(dispose => {
      body.replaceChildren();
      function node(name: string, initial: any, path: string, parent: HTMLElement): () => any {
        if (Array.isArray(initial)) {
          const section = el('fieldset', { class: 'config-section' }, el('legend', { content: nameOf(name) })); parent.append(section);
          const readers: (() => any)[] = [];
          for (let i = 0; i < initial.length; i++) {
            const title = name === 'days' ? date(new Date(2026, 11, 6 + i).getTime(), { weekday: 'long' }) : t('config.item', { n: number(i + 1) });
            const row = el('div', { class: 'config-array-row' }, el('h4', { content: title })); section.append(row);
            readers.push(node(name, initial[i], path + '.' + i, row));
            if (name !== 'days') row.append(button('delete', () => { draft = read(); const list = path.split('.').filter(Boolean).reduce((v: any, k) => v[k], draft); list.splice(i, 1); draw(); }, 'close', 'icon-button'));
          }
          if (name !== 'days') section.append(button('config.add', () => { draft = read(); const list = path.split('.').filter(Boolean).reduce((v: any, k) => v[k], draft); list.push(templates[name] ? clone(templates[name]) : initial[0] && typeof initial[0] === 'object' ? clone(initial[0]) : ''); draw(); }, 'list'));
          return () => readers.map(reader => reader());
        }
        if (initial && typeof initial === 'object') {
          if (name === 'off') initial = { ...Object.fromEntries(['trailers', 'sports', 'multiview', 'radio', 'guide', 'recordings', 'downloads', 'messages', 'parties', 'sharedLists', 'remote', 'wishlist'].map(k => [k, false])), ...initial };
          const section = name ? el('fieldset', { class: 'config-section' }, el('legend', { content: nameOf(name) })) : parent;
          if (name) parent.append(section);
          const readers = new Map<string, () => any>();
          for (const [k, child] of Object.entries(initial)) if (!readonly.has(k) && !k.startsWith('_')) readers.set(k, node(k, child, path ? path + '.' + k : k, section));
          return () => ({ ...initial, ...Object.fromEntries([...readers].map(([k, reader]) => [k, reader()])) });
        }
        const labelText = path.startsWith('groupRules.') && name === 'to' ? t('config.groupTarget') : nameOf(name), bool = typeof initial === 'boolean', numeric = typeof initial === 'number' || initial === null;
        const options = choices[name];
        const input = options && options.includes(String(initial)) ? select('config.value', options.map(v => ({ value: v, text: () => t('config.option.' + name + '.' + v) || v })), String(initial), () => {}) : el('input', { class: bool ? 'checkbox' : 'input', type: bool ? 'checkbox' : numeric ? 'number' : /password|secret|apiKey|Key$/.test(name) ? 'password' : /^(from|to)$/.test(name) && (/^\d\d:\d\d$/.test(String(initial)) || path.startsWith('days.')) ? 'time' : 'text', value: initial ?? '', checked: !!initial, step: numeric ? 'any' : undefined, autocomplete: 'off' });
        input.dataset.configPath = path; input.setAttribute('aria-label', labelText);
        const field = el('label', { class: 'field config-field' + (bool ? ' toggle-field' : '') }, el('span', { content: labelText }), input); parent.append(field);
        return () => bool ? (input as HTMLInputElement).checked : numeric ? input.value.trim() === '' ? null : Number(input.value) : input.value;
      }
      read = node('', draft, '', body); return dispose;
    });
  }
  draw(); onCleanup(() => release?.()); onCleanup(onLanguage(() => { draft = read(); draw(); }));
  return el('details', { class: 'advanced-editor structured-editor', 'data-config-editor': label }, el('summary', { text: label }), form);
}
