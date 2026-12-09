import { api, key } from './api';
import { button, el, field, link, live, modal, select, notice, notifyError } from './dom';
import { date, duration, number, plural, t, message } from './i18n';
import type { Context } from './context';
import type { RecordData } from './types';
import { createRoot, onCleanup } from 'solid-js';
import { readChoice, writeChoice } from './browse-state';

const sum = (values: RecordData = {}) => Object.values(values).reduce((total: number, value) => total + (Number(value) || 0), 0);
function bytes(value: number) { const i = value > 0 ? Math.min(3, Math.floor(Math.log(value) / Math.log(1024))) : 0; return `${number(value / 1024 ** i, { maximumFractionDigits: 1 })} ${t(['stats.byte', 'stats.kilobyte', 'stats.megabyte', 'stats.gigabyte'][i])}`; }
function table(label: string, headings: string[], rows: (() => string)[][]) {
  const head = el('thead', {}, el('tr', {}, ...headings.map(id => el('th', { scope: 'col', text: id }))));
  const body = el('tbody'); for (const cells of rows) body.append(el('tr', {}, ...cells.map(value => el('td', {}, live(value)))));
  return el('section', { class: 'admin-table-section' }, el('h3', { text: label }), rows.length ? el('div', { class: 'table-scroll', tabindex: 0, role: 'region', label, 'data-scroll-region': true }, el('table', {}, el('caption', { class: 'sr-only', text: label }), head, body)) : el('p', { class: 'muted', text: 'stats.empty' }));
}
function summary(values: [string, () => string][]) { return el('dl', { class: 'admin-summary report-summary' }, ...values.map(([id, value]) => el('div', {}, el('dt', { text: id }), el('dd', {}, live(value))))); }

export async function statistics(ctx: Context, target: HTMLElement) {
  const saved = readChoice(ctx.me.id, 'admin.stats.period', ['7', '30', '90'], '30');
  const body = el('div'); let generation = 0, loadedDays = Number(saved), release: (() => void) | undefined; onCleanup(() => { generation++; release?.(); });
  const period = select('stats.period', [7, 30, 90].map(days => ({ value: String(days), text: () => plural('stats.days', days, { n: number(days) }) })), saved, v => load(Number(v)));
  target.append(el('div', { class: 'report-toolbar' }, field('stats.period', period)), body);
  async function load(days: number) {
    const ticket = ++generation; body.setAttribute('aria-busy', 'true');
    try {
      const data = await api('/api/admin/stats?days=' + days, undefined, 'GET', ctx.signal);
      ctx.mount(() => {
        if (ticket !== generation) return;
        release?.(); release = createRoot(dispose => {
        body.replaceChildren(summary([
          ['stats.plays', () => number(sum(data.plays))], ['stats.watchTime', () => duration(sum(data.secs), true)],
          ['stats.traffic', () => bytes(sum(data.bytes))], ['stats.failures', () => number(data.fails || 0)],
        ]));
        if (!sum(data.plays) && !sum(data.secs) && !sum(data.bytes) && !data.fails) { body.append(el('p', { class: 'admin-empty', text: 'stats.empty' })); return dispose; }
        const routes = [...new Set([...Object.keys(data.plays || {}), ...Object.keys(data.secs || {})])];
        body.append(table('stats.routes', ['stats.route', 'stats.plays', 'stats.watchTime'], routes.map(route => [() => t('stats.route.' + route) || t('stats.route.other'), () => number(data.plays?.[route] || 0), () => duration(data.secs?.[route] || 0, true)])));
        for (const [source, heading] of [['profiles', 'profiles'], ['hosts', 'providers'], ['places', 'stats.places']]) {
          const rows = (data[source] || []) as RecordData[];
          body.append(table(heading, ['name', 'stats.plays', 'stats.watchTime'], rows.map(item => [() => source === 'profiles' && item.key === 'guest' ? t('stats.guests') : item.name === 'Removed profile' ? t('stats.removedProfile') : item.name === 'Home network' ? t('stats.homeNetwork') : item.name === 'Unknown' ? t('stats.unknownPlace') : String(item.name || item.key), () => number(item.plays || 0), () => duration(item.secs || 0, true)])));
        }
        const daysWithActivity = (data.series || []).filter((day: RecordData) => sum(day.plays) || sum(day.secs) || day.bytes);
        body.append(table('stats.daily', ['stats.day', 'stats.plays', 'stats.watchTime', 'stats.traffic'], daysWithActivity.reverse().map((day: RecordData) => [() => date(day.day + 'T12:00:00'), () => number(sum(day.plays)), () => duration(sum(day.secs), true), () => bytes(day.bytes || 0)])));
        return dispose;
        });
      });
      loadedDays = days;
      writeChoice(ctx.me.id, 'admin.stats.period', String(days));
    } catch (error) { if (ticket === generation) period.value = String(loadedDays); throw error; }
    finally { if (ticket === generation) body.removeAttribute('aria-busy'); }
  }
  await load(Number(saved));
}

export async function errorReports(ctx: Context, target: HTMLElement) {
  const data = await api('/api/admin/errors', undefined, 'GET', ctx.signal);
  ctx.mount(() => {
    const issues: RecordData[] = data.issues || [], list = el('div', { class: 'issue-list' });
    const status = select('errors.filter', ['open', 'fixed', 'all'].map(value => ({ value, label: 'errors.status.' + value })), readChoice(ctx.me.id, 'admin.errors.status', ['open', 'fixed', 'all'], 'open'), () => { writeChoice(ctx.me.id, 'admin.errors.status', status.value); draw(); });
    const counts = el('div');
    const collecting = el('input', { type: 'checkbox', checked: !!data.on, onchange: async () => { const previous = !collecting.checked; collecting.disabled = true; try { await api('/api/admin/errors-settings', { on: collecting.checked }, 'PUT'); notice('saved'); } catch (error) { collecting.checked = previous; notifyError(error); } finally { collecting.disabled = false; } } });
    const collect = field('errors.collect', collecting); collect.classList.add('toggle-field');
    target.append(el('div', { class: 'report-toolbar' }, field('errors.filter', status), link('errors.download', '/api/admin/errors-report.txt?all=1', 'download', 'button')), collect, counts, list);
    let release: (() => void) | undefined; onCleanup(() => release?.());
    function draw() { ctx.mount(() => { release?.(); release = createRoot(dispose => {
      list.replaceChildren(); counts.replaceChildren(summary([['errors.status.open', () => number(issues.filter(issue => issue.status !== 'fixed').length)], ['errors.status.fixed', () => number(issues.filter(issue => issue.status === 'fixed').length)]]));
      const selected = issues.filter(issue => status.value === 'all' || (issue.status === 'fixed' ? 'fixed' : 'open') === status.value);
      if (!selected.length) { list.append(el('p', { class: 'admin-empty', text: 'errors.empty' })); return dispose; }
      for (const issue of selected) {
        const resolved = issue.status === 'fixed';
        const action = button(resolved ? 'errors.reopen' : 'errors.resolve', async () => {
          await api('/api/admin/errors/' + key(issue.id), { status: resolved ? 'open' : 'fixed' }, 'PUT'); if (ctx.signal.aborted) return; issue.status = resolved ? 'open' : 'fixed';
          draw(); const next = Array.from(list.querySelectorAll<HTMLElement>('[data-issue-id]')).find(n => n.dataset.issueId === issue.id); (next || status).focus(); notice('saved');
        }); action.dataset.issueId = issue.id;
        list.append(el('article', { class: 'issue-row' }, el('div', { class: 'issue-copy' }, el('h3', {}, live(() => message(String(issue.title || ''), false))),
          el('p', { class: 'muted issue-meta' }, live(() => t('errors.kind.' + issue.kind) || t('errors.kind.error')), live(() => plural('errors.occurrences', issue.count || 1, { n: number(issue.count || 1) })), live(() => issue.last ? date(issue.last, { dateStyle: 'short', timeStyle: 'short' }) : ''))),
          el('div', { class: 'actions' }, button('moreInfo', () => issueDetails(ctx, issue), 'info'), action)));
      }
      return dispose;
    }); }); }
    draw();
  });
}
async function issueDetails(ctx: Context, issue: RecordData) {
  const data = await api('/api/admin/errors/' + key(issue.id), undefined, 'GET', ctx.signal);
  await modal('errorReports', body => {
    body.append(el('h3', {}, live(() => message(String(data.title || issue.title || ''), false))));
    const info = el('dl', { class: 'issue-details' });
    const pairs: [string, () => string][] = [
      ['status', () => t('errors.status.' + (data.status === 'fixed' ? 'fixed' : 'open'))],
      ['errors.firstSeen', () => data.first ? date(data.first, { dateStyle: 'short', timeStyle: 'short' }) : ''],
      ['errors.lastSeen', () => data.last ? date(data.last, { dateStyle: 'short', timeStyle: 'short' }) : ''],
      ['devices', () => Object.keys(data.devices || {}).join(', ')],
      ['errors.location', () => String(data.where || data.samples?.[0]?.page || '')],
    ];
    for (const [label, value] of pairs) info.append(el('div', {}, el('dt', { text: label }), el('dd', {}, live(value))));
    body.append(info);
    if (data.note) body.append(el('p', { content: data.note }));
    const sample = data.samples?.[0] || data.sample;
    if (sample?.stack) body.append(el('details', { class: 'advanced-editor' }, el('summary', { text: 'errors.trace' }), el('pre', { class: 'stack-trace', content: sample.stack })));
  });
}
