import { createEffect, createMemo, createSignal, getOwner, onCleanup, runWithOwner, untrack } from 'solid-js';
import { api } from './api';
import { button, confirm, el, field, icon, link, live, modal, notice, notifyError, select } from './dom';
import { locale, plural, t } from './i18n';
import { AUTOMATIC, HOME_LIMIT, homeRows, isAutomatic, mineKeys, mineLabel, moveRow, newRowId, putRow, removeRow, rowName, sortsFor, typeLabel, type HomeRow } from './home-list';
import type { Context } from './context';
import type { Item } from './types';
/** What a list holds right now. Titles already seen stay out, as everywhere else on the home page, except those the viewer picked out. */
export const rowQuery = (ctx: Context, row: HomeRow, exclude: string[], limit: number) => ctx.catalog.query({ type: row.t, limit, ...(row.mine ? { keys: mineKeys(ctx.personal.read(), row.t), sort: row.sort === 'new' ? 'keys' : row.sort } : { group: row.g || '', sort: row.sort, ...(row.t === 'live' ? {} : { exclude }) }) }) as Promise<{ total: number; items: Item[]; groups: string[] }>;
const MINE = '//mine//';
let saving: Promise<unknown> = Promise.resolve(), turn = 0;
/** Shown at once and sent in order, so several quick moves all count. A refusal puts back what the server has. */
export function saveHomeRows(ctx: Context, rows: HomeRow[] | null): Promise<unknown> {
  const mine = ++turn; ctx.personal.update({ homeRows: rows });
  const job = saving.then(() => api('/api/modern/home', { rows }, 'PUT')).then(result => { if (mine === turn) ctx.personal.update({ homeRows: result.rows }); }, async error => { if (mine === turn) await ctx.reloadMe(); throw error; });
  saving = job.catch(() => {}); return job;
}
/** Adds a list, or changes one. `start` prefills it: the Movies page passes the category and order on screen. */
export function editHomeRow(ctx: Context, start: Partial<HomeRow> = {}): Promise<void> {
  const existing = !!start.id; let save: HomeRow | undefined;
  const rows = homeRows(ctx.personal.read());
  if (!existing && rows.length >= HOME_LIMIT) { notice('homeRows.full', true); return Promise.resolve(); }
  return modal(existing ? 'homeRows.edit' : 'homeRows.add', (body, close) => {
    const owner = getOwner(), types = ['movie', 'show', 'live'].filter(type => type === start.t || !ctx.settings.off?.[{ movie: 'movies', show: 'series', live: 'live' }[type]!]);
    const [draft, setDraft] = createSignal<HomeRow>({ id: start.id || newRowId(), name: start.name || '', t: start.t || types[0], g: start.mine ? '' : start.g || '', sort: start.sort || 'new', mine: start.mine });
    if (!sortsFor(draft().t!).includes(draft().sort!)) setDraft(d => ({ ...d, sort: 'new' }));
    const change = (patch: Partial<HomeRow>) => { setDraft(d => ({ ...d, ...patch })); };
    const groups = select('category', [{ value: '', label: 'allCategories' }, { value: MINE, text: () => t(mineLabel(draft().t)) }], '', g => change(g === MINE ? { g: '', mine: true } : { g, mine: undefined }));
    const sortHost = el('div'), drawSort = () => runWithOwner(owner, () => sortHost.replaceChildren(field('sort', select('sort', sortsFor(draft().t!).map(value => ({ value, label: 'sort.' + value })), draft().sort!, sort => change({ sort })))));
    const type = select('homeRows.content', types.map(value => ({ value, label: typeLabel[value] })), draft().t!, value => { change({ t: value, g: '', mine: undefined, sort: sortsFor(value).includes(draft().sort!) ? draft().sort : 'new' }); drawSort(); });
    const name = el('input', { class: 'input', label: 'homeRows.name', maxlength: 60, value: draft().name, autocomplete: 'off' });
    name.addEventListener('input', () => change({ name: name.value.trim() }));
    createEffect(() => name.setAttribute('placeholder', rowName({ ...draft(), name: '' }, t)));
    const [total, setTotal] = createSignal(-1); let ticket = 0;
    const look = () => { const row = untrack(draft), mine = ++ticket; void rowQuery(ctx, row, [], 1).then(result => {
      if (mine !== ticket) return; setTotal(result.total);
      // A category the provider dropped stays selectable, so opening a list never changes it silently.
      const wanted = row.g && !result.groups.includes(row.g) ? [row.g, ...result.groups] : result.groups;
      if (groups.options.length !== wanted.length + 2 || groups.dataset.type !== row.t) { groups.dataset.type = row.t; while (groups.options.length > 2) groups.remove(2); for (const g of wanted) groups.append(el('option', { value: g, content: g })); }
      groups.value = row.mine ? MINE : row.g || '';
    }).catch(notifyError); };
    const source = createMemo(() => JSON.stringify([draft().t, draft().g, draft().sort, draft().mine])); createEffect(() => { source(); look(); });
    onCleanup(ctx.catalog.onLoad(look)); onCleanup(() => { ticket++; });
    const count = live(() => total() < 0 ? '' : total() ? plural('catalog.count', total()) : t('homeRows.none'), 'p'); count.className = 'muted home-row-count'; count.setAttribute('role', 'status');
    drawSort();
    body.append(el('form', { class: 'home-row-form', onsubmit: (e: Event) => { e.preventDefault(); save = untrack(draft); close(); } },
      field('homeRows.content', type), field('category', groups), sortHost, field('homeRows.name', name), count,
      el('div', { class: 'actions' }, el('button', { type: 'submit', class: 'button primary', text: existing ? 'save' : 'homeRows.add' }))));
  }).then(async () => {
    if (!save) return;
    const id = save.id; await saveHomeRows(ctx, putRow(homeRows(ctx.personal.read()), save));
    // Where the lists are managed the change itself is the answer: go to it instead of covering it with a message.
    if (document.body.dataset.page !== 'homeRows') { notice('homeRows.added'); return; }
    const entry = document.querySelector<HTMLElement>(`[data-focus-id="${CSS.escape(id)}:edit"]`); entry?.focus({ preventScroll: true }); entry?.scrollIntoView({ block: 'nearest' });
  });
}
export function homeRowsScreen(ctx: Context, view: HTMLElement) {
  view.append(el('header', { class: 'page-heading' }, el('div', {}, el('h1', { text: 'homeRows' }), el('p', { class: 'muted', text: 'homeRows.help' })), button('homeRows.add', () => editHomeRow(ctx), 'list', 'primary')));
  const list = el('ol', { class: 'home-row-list' }), extra = el('div', { class: 'actions home-row-extra' }); view.append(list, extra);
  const read = () => homeRows(ctx.personal.read());
  const signature = createMemo(() => JSON.stringify([read(), Array.isArray(ctx.personal.read().homeRows)]));
  const [revision, setRevision] = createSignal(0); onCleanup(ctx.catalog.onLoad(() => setRevision(n => n + 1)));
  const apply = (rows: HomeRow[] | null) => saveHomeRows(ctx, rows);
  createEffect(() => {
    const [rows, changed] = JSON.parse(signature()) as [HomeRow[], boolean];
    const focused = document.activeElement as HTMLElement, held = list.contains(focused) || extra.contains(focused) ? focused.dataset.focusId || '' : undefined;
    const place = held === undefined ? -1 : Array.from(list.children).findIndex(n => n.contains(focused));
    list.replaceChildren(); extra.replaceChildren();
    rows.forEach((row, index) => {
      const name = () => rowName(row, t);
      const act = (id: string, symbol: string, run: () => unknown, disabled = false) => {
        const b = button(id, run, symbol, 'round'); b.dataset.focusId = `${row.id}:${id}`; b.disabled = disabled;
        createEffect(() => b.setAttribute('aria-label', `${t(id)} : ${name()}`)); return b;
      };
      const count = el('span'); if (!isAutomatic(row)) {
        const [total, setTotal] = createSignal(-1); let alive = true; onCleanup(() => { alive = false; });
        createEffect(() => { revision(); void rowQuery(ctx, row, [], 1).then(r => { if (alive) setTotal(r.total); }).catch(() => {}); });
        createEffect(() => { locale(); count.textContent = total() < 0 ? '' : ' · ' + (total() ? plural('catalog.count', total()) : t('homeRows.none')); });
      }
      const about = live(() => isAutomatic(row) ? t('homeRows.' + row.id) : [t(typeLabel[row.t!]), row.mine ? t(mineLabel(row.t)) : row.g || t('allCategories'), t('sort.' + row.sort)].join(' · '));
      list.append(el('li', { class: 'home-row-entry' }, el('div', { class: 'home-row-text' }, live(name, 'h2'), el('p', { class: 'muted' }, about, count)),
        el('div', { class: 'home-row-actions' },
          act('homeRows.up', 'up', () => apply(moveRow(untrack(read), row.id, -1)), index === 0),
          act('homeRows.down', 'down', () => apply(moveRow(untrack(read), row.id, 1)), index === rows.length - 1),
          isAutomatic(row) ? null : act('edit', 'edit', () => editHomeRow(ctx, row)),
          act('homeRows.remove', 'trash', async () => { if (await confirm('homeRows.removeConfirm')) await apply(removeRow(untrack(read), row.id)); }))));
    });
    if (!rows.length) list.append(el('li', { class: 'muted', text: 'homeRows.empty' }));
    for (const id of AUTOMATIC.filter(id => !rows.some(r => r.id === id))) {
      const b = el('button', { type: 'button', class: 'button', 'data-focus-id': 'add:' + id, onclick: () => { void apply([{ id }, ...untrack(read)]).catch(notifyError); } }, icon('list'), live(() => t('homeRows.restore', { name: t(id) }))); extra.append(b);
    }
    if (changed) { const b = button('homeRows.reset', async () => { if (await confirm('homeRows.resetConfirm')) await apply(null); }, 'refresh'); b.dataset.focusId = 'reset'; extra.append(b); }
    extra.hidden = !extra.childElementCount;
    if (held === undefined) return;
    // The remote stays on the list it was moving; after a removal, on the one that took its place.
    const buttons = Array.from(view.querySelectorAll<HTMLButtonElement>('button')), same = buttons.find(b => b.dataset.focusId === held && !b.disabled);
    const line = (same ? undefined : Array.from(list.children).find(n => n.querySelector(`[data-focus-id^="${CSS.escape(held.split(':')[0])}:"]`)) || list.children[Math.min(Math.max(place, 0), list.children.length - 1)]);
    const target = same || line?.querySelector<HTMLButtonElement>('button:not(:disabled)') || buttons.find(b => !b.disabled); target?.focus({ preventScroll: true }); target?.scrollIntoView({ block: 'nearest' });
  });
}
export const homeRowsLink = () => el('div', { class: 'home-rows-edit' }, link('homeRows.open', '#/homeRows', 'edit', 'button'));
