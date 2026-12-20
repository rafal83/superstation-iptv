import { api, key } from './api';
import { el, button, field, select, modal, confirm, prompt, notice, notifyError, live, link } from './dom';
import { t, date, number, message } from './i18n';
import type { Context } from './context';
import type { RecordData } from './types';
import { statistics, errorReports } from './admin-reports';
import { configEditor } from './config-editor';
import { avatar } from './avatar';
import { pinPad } from './pin-pad';
type Spec = { name: string; label: string; type?: string; options?: { value: string; label?: string; text?: string }[]; required?: boolean };
export function form(specs: Spec[], values: RecordData, save: (values: RecordData) => Promise<unknown>) {
  const inputs = new Map<string, HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>();
  const node = el('form', { class: 'settings-form', onsubmit: async (e: Event) => { e.preventDefault(); const submit = node.querySelector<HTMLButtonElement>('[type=submit]')!; submit.disabled = true; try { const data = Object.fromEntries(specs.map(s => { const i = inputs.get(s.name)!; return [s.name, s.type === 'checkbox' ? (i as HTMLInputElement).checked : s.type === 'number' ? Number(i.value) : i.value]; })); await save(data); notice('saved'); } catch (e) { notifyError(e); } finally { submit.disabled = false; } } });
  for (const s of specs) {
    const input = s.options ? select(s.label, s.options, String(values[s.name] || ''), () => {}) : s.type === 'textarea' ? el('textarea', { class: 'input', rows: 4, value: values[s.name] || '', label: s.label }) : el('input', { class: s.type === 'checkbox' ? 'checkbox' : 'input', type: s.type || 'text', value: values[s.name] ?? '', checked: !!values[s.name], required: s.required || false, label: s.label, autocomplete: s.type === 'password' ? 'new-password' : 'off', ...(s.name === 'pin' ? { inputmode: 'numeric', pattern: '[0-9]{4,8}', maxlength: 8 } : {}) });
    inputs.set(s.name, input); const control = field(s.label, input); if (s.type === 'checkbox') control.classList.add('toggle-field'); if (s.type === 'textarea') control.classList.add('wide-field'); node.append(control);
  }
  node.append(el('button', { type: 'submit', class: 'button primary', text: 'save' })); return node;
}
function jsonEditor(label: string, value: unknown, save: (data: any) => Promise<unknown>) {
  return configEditor(label, value, save);
}
const tabs: [string, string][] = [['overview', 'overview'], ['providers', 'providers'], ['guides', 'guideSources'], ['profiles', 'profiles'], ['server', 'serverSettings'], ['integrations', 'integrations'], ['outputs', 'outputs'], ['mychannels', 'myChannels'], ['channels', 'channels'], ['parental', 'parental'], ['screentime', 'screenTime'], ['recording', 'recordings'], ['metadata', 'metadata'], ['health', 'health'], ['devices', 'devices'], ['backups', 'backups'], ['statistics', 'statistics'], ['errors', 'errorReports']];
const groups: [string, string[]][] = [
  ['admin.group.monitoring', ['overview', 'statistics', 'errors']],
  ['admin.group.catalogue', ['providers', 'guides', 'channels', 'mychannels', 'metadata', 'health']],
  ['admin.group.household', ['profiles', 'parental', 'screentime', 'devices']],
  ['admin.group.server', ['server', 'integrations', 'outputs', 'recording', 'backups']],
];
export async function adminScreen(ctx: Context, view: HTMLElement, tab: string) {
  const data = await api('/api/admin', undefined, 'GET', ctx.signal);
  ctx.mount(() => {
    view.replaceChildren(el('header', { class: 'page-heading' }, el('div', {}, el('h1', { text: 'admin' }))));
    const nav = el('nav', { class: 'admin-nav', label: 'admin.sections' });
    const available = data.manager ? tabs.filter(([id]) => ['overview', 'providers', 'guides', 'metadata', 'health', 'statistics', 'errors'].includes(id)) : tabs;
    if (!available.some(([id]) => id === tab)) tab = 'overview';
    for (const [group, ids] of groups) {
      const entries = ids.map(id => available.find(([key]) => key === id)).filter((entry): entry is [string, string] => !!entry);
      if (!entries.length) continue;
      const section = el('div', { class: 'admin-nav-group' }, el('h2', { text: group }));
      for (const [id, label] of entries) { const entry = link(label, `#/admin/${id}`, undefined, 'admin-nav-link' + (tab === id ? ' active' : '')); if (tab === id) entry.setAttribute('aria-current', 'page'); section.append(entry); }
      nav.append(section);
    }
    const mobile = select('admin.sections', available.map(([value, label]) => ({ value, label })), tab, v => ctx.go('admin/' + v)); mobile.classList.add('admin-section-select');
    const content = el('div', { class: 'admin-section-body' }), loading = el('div', { class: 'loading', role: 'status', text: 'loading' }); content.append(loading);
    const pane = el('section', { class: 'admin-content', 'aria-labelledby': 'admin-section-title' }, el('header', { class: 'admin-section-heading' }, el('h2', { id: 'admin-section-title', text: available.find(([id]) => id === tab)![1] })), content);
    view.append(mobile, el('div', { class: 'admin-layout' }, nav, pane));
    const render = async () => {
      switch (tab) {
        case 'overview': {
          const stats = data.status, grid = el('dl', { class: 'admin-summary' });
          for (const [label, value] of [['catalogue', stats.catalog?.total || 0], ['providers', data.lists.length], ['profiles', data.profiles.length], ['devices', data.devices?.length || 0], ['recordings', stats.sessions?.length || 0]] as [string, number][]) grid.append(el('div', {}, el('dt', { text: label }), el('dd', {}, live(() => number(value)))));
          content.append(grid, el('section', { class: 'panel' }, el('h2', { text: 'status' }), el('p', { content: `Superstation ${stats.version}` }), live(() => t(stats.ffmpeg ? 'ffmpeg.available' : 'ffmpeg.unavailable'))));
          for (const session of stats.sessions || []) content.append(el('div', { class: 'panel list-entry' }, el('span', { content: session.label }), button('stop', () => api(`/api/admin/sessions/${key(session.id)}`, undefined, 'DELETE').then(ctx.refresh)))); break;
        }
        case 'providers': {
          if (!data.manager) content.append(button('providers.add', () => provider(ctx), 'list', 'primary'));
          for (const item of data.lists) content.append(el('section', { class: 'panel' }, el('header', { class: 'panel-heading' }, el('h2', { content: item.name }), el('span', { class: item.status?.ok ? 'status good' : 'status bad', text: item.status?.ok ? 'connected' : 'attention' })), el('p', { class: 'muted', content: item.status?.error ? message(item.status.error) : '' }), live(() => t('providers.count', { n: number(item.status?.count || 0) })), el('div', { class: 'actions' },
            button('refresh', () => api(`/api/admin/lists/${key(item.id)}/refresh`, {}).then(() => notice('refresh.started')), 'live'),
            !data.manager ? button('edit', () => provider(ctx, item), 'settings') : null,
            !data.manager ? button('connectionTest', () => api(`/api/admin/lists/${key(item.id)}/conntest`, {}).then(() => notice('test.started')), 'play') : null,
            !data.manager ? button('delete', async () => { if (await confirm()) await api(`/api/admin/lists/${key(item.id)}`, undefined, 'DELETE').then(ctx.refresh); }, 'close') : null),
            !data.manager ? jsonEditor('advanced.provider', item, patch => api(`/api/admin/lists/${key(item.id)}`, patch, 'PUT')) : null)); break;
        }
        case 'guides': {
          if (!data.manager) content.append(button('guideSources.add', () => modal('guideSources.add', (body, close) => { body.append(form([{ name: 'name', label: 'name' }, { name: 'url', label: 'url', type: 'url', required: true }], {}, async spec => { await api('/api/admin/guides', spec); close(); ctx.refresh(); })); }), 'list', 'primary'));
          // The address and where the guide came from are facts, not settings: only the name and whether it is used change.
          for (const g of data.guides) content.append(el('section', { class: 'panel' }, el('h2', { content: g.name }), el('p', { class: 'muted guide-address', content: g.url || '' }), g.auto ? el('p', { class: 'muted', text: 'guideSources.fromList' }) : null, el('p', { class: 'muted', content: g.status?.error || '' }), button('refresh', () => api(`/api/admin/guides/${key(g.id)}/refresh`, {}).then(() => notice('refresh.started'))),
            !data.manager ? jsonEditor('advanced.guide', { name: g.name, enabled: g.enabled !== false }, patch => api(`/api/admin/guides/${key(g.id)}`, patch, 'PUT').then(ctx.refresh)) : null,
            !data.manager ? button('delete', async () => { if (await confirm()) await api(`/api/admin/guides/${key(g.id)}`, undefined, 'DELETE').then(ctx.refresh); }) : null)); break;
        }
        case 'profiles': {
          content.append(button('profiles.add', () => modal('profiles.add', (body, close) => { body.append(form([{ name: 'name', label: 'name', required: true }, { name: 'pin', label: 'pin', type: 'password' }, { name: 'kids', label: 'kids', type: 'checkbox' }], {}, async v => { await api('/api/profiles', v); close(); ctx.refresh(); })); }), 'user', 'primary'));
          const list = el('div', { class: 'admin-profile-list' });
          for (const p of data.profiles) {
            const edit = button('edit', () => modal('profiles.edit', (body, close) => {
              body.append(form([{ name: 'name', label: 'name', required: true }, { name: 'pin', label: 'profile.newPin', type: 'password' }, ...(!p.admin ? [{ name: 'kids', label: 'kids', type: 'checkbox' }, { name: 'manager', label: 'manager', type: 'checkbox' }] : []), { name: 'priority', label: 'priority', type: 'checkbox' }], p, async v => {
                const { pin, ...patch } = v; if (pin) patch.pin = pin;
                await api(`/api/admin/profiles/${key(p.id)}`, patch, 'PUT'); close(); ctx.refresh();
              }), el('p', { class: 'muted', text: 'profiles.pinHelp' }));
            }), 'settings'); edit.dataset.focusId = 'edit-profile-' + p.id;
            const roles = [p.admin ? 'admin' : p.manager ? 'manager' : p.kids ? 'kids' : 'profiles.standard', ...(p.priority ? ['priority'] : []), ...(p.hasPin ? ['profiles.locked'] : [])];
            list.append(el('article', { class: 'admin-profile-row' }, avatar(p),
              el('div', { class: 'profile-row-copy' }, el('h3', { content: p.name }), el('div', { class: 'profile-roles' }, ...roles.map(role => el('span', { text: role })))),
              el('div', { class: 'actions' }, edit, p.id !== ctx.me.id ? button('delete', async () => { if (await confirm()) await api(`/api/admin/profiles/${key(p.id)}`, undefined, 'DELETE').then(ctx.refresh); }, 'close') : null)));
          }
          content.append(list); break;
        }
        case 'server': {
          content.append(el('section', { class: 'panel' }, el('h2', { text: 'serverSettings' }), form([
            { name: 'tmdbKey', label: 'tmdbKey', type: 'password' }, { name: 'mdblistKey', label: 'mdblistKey', type: 'password' },
            { name: 'routing', label: 'routing', options: [{ value: 'auto', label: 'automatic' }, { value: 'server', label: 'routing.server' }, { value: 'direct-only', label: 'routing.direct' }] },
            { name: 'allowDownloads', label: 'downloads', type: 'checkbox' }, { name: 'allowParties', label: 'parties', type: 'checkbox' }, { name: 'introDetection', label: 'skipIntro', type: 'checkbox' }, { name: 'transcodeMaxHeight', label: 'maxHeight', type: 'number' }], data.settings, v => api('/api/admin/settings', v, 'PUT')),
            jsonEditor('advanced.server', data.settings, v => api('/api/admin/settings', v, 'PUT')),
            button('password.change', async () => { const password = await prompt('password.new', 'password'); if (password) await api('/api/admin/password', { password }).then(() => notice('saved')); }))); break;
        }
        case 'integrations': await integration(ctx, content); break;
        case 'outputs': {
          const d = await api('/api/admin/outputs', undefined, 'GET', ctx.signal);
          ctx.mount(() => { content.append(el('section', { class: 'panel' }, el('h2', { text: 'outputs' }), el('p', { text: 'outputs.help' }), jsonEditor('advanced.outputs', { xtream: d.xtream, hdhr: d.hdhr }, v => api('/api/admin/outputs', v, 'PUT'))));
            for (const p of d.profiles || data.profiles) content.append(el('section', { class: 'panel' }, el('h3', { content: p.name }), button('outputs.setLogin', async () => { const password = await prompt('password', 'password'); if (password !== null) { const result = await api(`/api/admin/outputs/logins/${key(p.id)}`, { password }); await modal('outputs.credentials', body => { for (const v of Object.values(result)) if (typeof v === 'string') body.append(el('code', { content: v })); }); } }), button('outputs.revoke', async () => { if (await confirm()) await api(`/api/admin/outputs/logins/${key(p.id)}`, undefined, 'DELETE').then(() => notice('saved')); })));
          }); break;
        }
        case 'parental': {
          const d = await api('/api/admin/locks', undefined, 'GET', ctx.signal);
          ctx.mount(() => {
            content.append(el('section', { class: 'panel' }, el('h2', { text: 'parental' }), button('parental.setPin', async () => { if (await pinPad({ title: 'parental.pin', check: pin => api('/api/admin/parental-pin', { pin }, 'PUT') })) notice('saved'); }),
              button('parental.lockGroup', async () => { const value = await prompt('category'); if (value) await api('/api/admin/locks/toggle', { kind: 'group', value, on: true }).then(ctx.refresh); })));
            for (const group of d.groups || []) content.append(el('article', { class: 'panel list-entry' }, el('span', { content: group }), button('parental.unlock', () => api('/api/admin/locks/toggle', { kind: 'group', value: group, on: false }).then(ctx.refresh))));
            for (const item of d.keys || []) content.append(el('article', { class: 'panel list-entry' }, el('span', { content: item.n || item.k }), button('parental.unlock', () => api('/api/admin/locks/toggle', { kind: 'key', value: item.k, on: false }).then(ctx.refresh))));
          }); break;
        }
        case 'screentime': {
          const d = await api('/api/admin/screentime', undefined, 'GET', ctx.signal);
          ctx.mount(() => {
            for (const [id, info] of Object.entries(d.profiles) as [string, RecordData][]) {
              const panel = el('section', { class: 'panel' }, el('h2', { content: data.profiles.find((p: any) => p.id === id)?.name || '' }));
              panel.append(jsonEditor('advanced.screenTime', info.rule || { on: false, mode: 'each', tz: d.tz || '', days: Array.from({ length: 7 }, () => ({ limit: null, from: '', to: '' })) }, rule => api(`/api/admin/screentime/${key(id)}`, { rule }, 'PUT')), button('screenTime.grant', async () => { const minutes = await prompt('minutes', 'number', '30'); if (minutes !== null) await api(`/api/admin/screentime/${key(id)}/grant`, { minutes: Number(minutes) }).then(() => notice('saved')); }), button('screenTime.reset', () => api(`/api/admin/screentime/${key(id)}/reset`, { clearUsed: true }).then(() => notice('saved')))); content.append(panel);
            }
            for (const request of d.pending || []) content.append(el('article', { class: 'panel list-entry' }, el('h3', { content: request.name }), button('allow', () => api(`/api/admin/screentime/requests/${key(request.id)}`, { ok: true, minutes: request.minutes }).then(ctx.refresh)), button('deny', () => api(`/api/admin/screentime/requests/${key(request.id)}`, { ok: false }).then(ctx.refresh))));
          }); break;
        }
        case 'devices': {
          for (const d of data.devices || []) content.append(el('section', { class: 'panel list-entry' }, el('div', {}, el('h3', { content: d.name || d.device }), live(() => d.last ? date(d.last) : '')), button('devices.revoke', async () => { if (await confirm()) await api(`/api/admin/devices/${key(d.id)}`, undefined, 'DELETE').then(ctx.refresh); }))); break;
        }
        case 'recording': {
          const d = await api('/api/admin/dvr', undefined, 'GET', ctx.signal); ctx.mount(() => content.append(el('section', { class: 'panel' }, form([{ name: 'dir', label: 'recording.directory' }, { name: 'pre', label: 'recording.pre', type: 'number' }, { name: 'post', label: 'recording.post', type: 'number' }], d.config, v => api('/api/admin/dvr', v, 'PUT')), jsonEditor('advanced.recording', d.config, v => api('/api/admin/dvr', v, 'PUT'))))); break;
        }
        case 'backups': {
          const d = await api('/api/admin/backups', undefined, 'GET', ctx.signal); ctx.mount(() => { content.append(el('div', { class: 'actions' }, link('backup.download', '/api/admin/backup', 'download', 'button primary'), button('backup.create', () => api('/api/admin/backups', {}).then(ctx.refresh), 'list'))); for (const b of d.list || []) content.append(el('div', { class: 'panel list-entry' }, el('span', { content: b.name || b.file }), el('a', { class: 'button', href: `/api/admin/backups/${key(b.name || b.file)}` }, live(() => t('download'))))); }); break;
        }
        case 'metadata': {
          for (const [path, label] of [['tmdb/enrich', 'metadata.enrich'], ['tmdb/episodes', 'metadata.episodes'], ['tmdb/fixes', 'metadata.fixes'], ['tmdb/survey', 'metadata.survey'], ['tmdb/extras', 'metadata.extras'], ['people', 'metadata.people'], ['smart/refresh', 'metadata.smart'], ['mdblist/fill', 'metadata.ratings']]) content.append(el('section', { class: 'panel list-entry' }, el('h2', { text: label }), button('start', () => api(`/api/admin/${path}`, {}).then(() => notice('task.started'))), !path.endsWith('refresh') && !path.endsWith('fill') ? button('stop', () => api(`/api/admin/${path}`, undefined, 'DELETE').then(() => notice('task.stopped'))) : null)); break;
        }
        case 'statistics': await statistics(ctx, content); break;
        case 'errors': await errorReports(ctx, content); break;
        case 'health': {
          const d = await api('/api/admin/health', undefined, 'GET', ctx.signal); ctx.mount(() => { content.append(jsonEditor('advanced.health', d.opts || {}, v => api('/api/admin/health', v, 'PUT'))); for (const l of data.lists) content.append(el('section', { class: 'panel list-entry' }, el('h2', { content: l.name }), button('health.check', () => api(`/api/admin/health/lists/${key(l.id)}/check`, {}).then(() => notice('task.started'))), button('stop', () => api(`/api/admin/health/lists/${key(l.id)}/check`, undefined, 'DELETE').then(() => notice('task.stopped'))))); }); break;
        }
        case 'channels': await channelEditor(ctx, content); break;
        case 'mychannels': {
          const d = await api('/api/admin/mychannels', undefined, 'GET', ctx.signal); ctx.mount(() => { content.append(button('myChannels.create', () => createChannel(ctx, d.options), 'list'));
            for (const channel of d.channels || d.list || []) content.append(el('section', { class: 'panel' }, el('h2', { content: channel.name }), jsonEditor('advanced.channel', channel, v => api(`/api/admin/mychannels/${key(channel.id)}`, v, 'PUT')), button('delete', async () => { if (await confirm()) await api(`/api/admin/mychannels/${key(channel.id)}`, undefined, 'DELETE').then(ctx.refresh); })));
          }); break;
        }
      }
    };
    void render().then(() => ctx.mount(() => { loading.remove(); const primary = content.querySelector<HTMLElement>(':scope > .button.primary'); if (primary) pane.querySelector('.admin-section-heading')!.append(primary); if (!content.childElementCount) content.append(el('div', { class: 'empty' }, el('h3', { text: 'admin.empty' }))); })).catch(error => ctx.mount(() => { loading.remove(); notifyError(error); content.append(button('retry', ctx.refresh)); }));
  });
}
async function provider(ctx: Context, item: RecordData = {}) {
  return modal(item.id ? 'providers.edit' : 'providers.add', (body, close) => {
    const target = el('div'); const type = select('providers.type', ['url', 'xtream', 'file', 'folder', 'stalker', 'mediaserver'].map(v => ({ value: v, label: `provider.${v}` })), item.type || 'url', draw);
    body.append(field('providers.type', type), target);
    function draw(kind: string) {
      const specs: Spec[] = [{ name: 'name', label: 'name' }];
      if (kind === 'url') specs.push({ name: 'url', label: 'url', type: 'url', required: true });
      if (kind === 'xtream') specs.push({ name: 'server', label: 'server', type: 'url', required: true }, { name: 'username', label: 'username', required: true }, { name: 'password', label: 'password', type: 'password', required: !item.id });
      if (kind === 'folder') specs.push({ name: 'path', label: 'folder', required: true });
      if (kind === 'stalker') specs.push({ name: 'portal', label: 'portal', type: 'url', required: true }, { name: 'mac', label: 'macAddress', required: true });
      if (kind === 'mediaserver') specs.push({ name: 'server', label: 'server', type: 'url', required: true }, { name: 'kind', label: 'mediaServerType', options: ['jellyfin', 'emby', 'plex'].map(v => ({ value: v, text: v })) }, { name: 'token', label: 'apiToken', type: 'password' }, { name: 'username', label: 'username' }, { name: 'password', label: 'password', type: 'password' });
      specs.push({ name: 'refreshHours', label: 'refreshHours', type: 'number' });
      target.replaceChildren(); let upload: HTMLInputElement | undefined;
      if (kind === 'file') { upload = el('input', { type: 'file', accept: '.m3u,.m3u8', required: true, label: 'playlistFile' }); target.append(field('playlistFile', upload)); }
      target.append(form(specs, { refreshHours: 12, ...item }, async values => {
        if (kind === 'file') { const file = upload?.files?.[0]; if (!file) return; const res = await fetch('/api/admin/lists/upload?name=' + key(values.name || file.name), { method: 'POST', credentials: 'same-origin', headers: { 'X-App': '1' }, body: file }); if (!res.ok) throw new Error((await res.json()).error); }
        else await api(item.id ? `/api/admin/lists/${key(item.id)}` : '/api/admin/lists', { ...values, type: kind }, item.id ? 'PUT' : 'POST');
        close(); ctx.refresh();
      }));
    }
    draw(type.value);
  });
}
async function integration(ctx: Context, content: HTMLElement) {
  const d = await api('/api/admin/integrations', undefined, 'GET', ctx.signal);
  ctx.mount(() => {
    content.append(el('section', { class: 'panel' }, el('h2', { text: 'subtitles' }), jsonEditor('advanced.integrations', { opensubtitles: d.opensubtitles, subdl: d.subdl, sources: d.sources, subListen: d.subListen }, v => api('/api/admin/integrations', v, 'PUT')), button('connectionTest', () => api('/api/admin/integrations/subtitles/test', {}).then(result => modal('test.result', body => { for (const [name, r] of Object.entries(result)) { const value: any = r; body.append(el('article', { class: 'connection-result' }, el('h3', { content: value?.name || name }), el('p', { content: typeof value === 'string' ? message(value) : value?.error ? message(value.error) : t(value?.ok ? 'connected' : 'attention') }))); } })))));
    const keys = el('section', { class: 'panel' }, el('h2', { text: 'apiKeys' }), button('apiKeys.create', () => modal('apiKeys.create', (body, close) => { body.append(form([{ name: 'name', label: 'name' }, { name: 'profile', label: 'profile', options: dataProfiles(ctx) }, { name: 'scope', label: 'scope', options: (d.scopes || []).map((s: any) => ({ value: typeof s === 'string' ? s : s.id, text: typeof s === 'string' ? s : s.name })) }], {}, async v => { const result = await api('/api/admin/apikeys', { ...v, scopes: [v.scope] }); close(); await modal('apiKeys.secret', body => body.append(el('code', { class: 'secret', content: result.token || result.key }))); ctx.refresh(); })); }), 'list'));
    for (const k of d.apiKeys || []) keys.append(el('div', { class: 'list-entry' }, el('span', { content: k.name }), button('revoke', async () => { if (await confirm()) await api(`/api/admin/apikeys/${key(k.id)}`, undefined, 'DELETE').then(ctx.refresh); })));
    content.append(keys);
    const hooks = el('section', { class: 'panel' }, el('h2', { text: 'webhooks' }), button('webhooks.create', () => webhookForm(ctx, d.events), 'list'));
    for (const h of d.webhooks || []) hooks.append(el('div', { class: 'list-entry' }, el('span', { content: h.name || h.url }), button('edit', () => webhookForm(ctx, d.events, h)), button('connectionTest', () => api(`/api/admin/webhooks/${key(h.id)}/test`, {}).then(() => notice('test.sent'))), button('delete', async () => { if (await confirm()) await api(`/api/admin/webhooks/${key(h.id)}`, undefined, 'DELETE').then(ctx.refresh); })));
    content.append(hooks);
  });
}
function dataProfiles(ctx: Context) { return ctx.boot.profiles.map((p: any) => ({ value: p.id, text: p.name })); }
function webhookForm(ctx: Context, events: any[], hook: RecordData = {}) { return modal('webhooks.create', (body, close) => {
  body.append(form([{ name: 'name', label: 'name' }, { name: 'url', label: 'url', type: 'url', required: true }, { name: 'event', label: 'event', options: (events || []).map(x => ({ value: typeof x === 'string' ? x : x.id, text: typeof x === 'string' ? x : x.name })) }, { name: 'enabled', label: 'enabled', type: 'checkbox' }], { enabled: true, ...hook }, async v => { await api(hook.id ? `/api/admin/webhooks/${key(hook.id)}` : '/api/admin/webhooks', { ...v, events: [v.event] }, hook.id ? 'PUT' : 'POST'); close(); ctx.refresh(); }));
}); }
async function channelEditor(ctx: Context, target: HTMLElement) {
  const data = await api('/api/admin/channels?n=100', undefined, 'GET', ctx.signal);
  ctx.mount(() => { for (const c of data.items || data.channels || []) target.append(el('section', { class: 'panel' }, el('h3', { content: c.n || c.name }), form([{ name: 'n', label: 'name' }, { name: 'g', label: 'category' }, { name: 'num', label: 'channelNumber', type: 'number' }, { name: 'eo', label: 'guideChannel' }, { name: 'logo', label: 'logo', type: 'url' }, { name: 'hide', label: 'hidden', type: 'checkbox' }], { num: c.no, ...c }, v => api(`/api/admin/channels/${key(c.k)}`, v, 'PUT')), jsonEditor('advanced.channel', c, v => api(`/api/admin/channels/${key(c.k)}`, v, 'PUT')))); });
}

function createChannel(ctx: Context, options: RecordData) { return modal('myChannels.create', (body, close) => {
  const name = el('input', { class: 'input', label: 'name', required: true });
  const categories = (options.categories || []).map((c: any) => ({ value: `${c.type}|${c.name}`, text: `${c.name} (${c.n})` }));
  const source = select('category', categories, categories[0]?.value || '', () => {});
  body.append(el('form', { class: 'settings-form', onsubmit: async (e: Event) => { e.preventDefault(); try { const sep = source.value.indexOf('|'), kind = source.value.slice(0, sep), value = source.value.slice(sep + 1); await api('/api/admin/mychannels', { name: name.value, source: { type: 'category', kind, value }, order: 'shuffle' }); close(); ctx.refresh(); } catch (e) { notifyError(e); } } }, field('name', name), field('category', source), el('button', { type: 'submit', class: 'button primary', text: 'save' })));
}); }
