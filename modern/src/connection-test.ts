// Settings → This device → Test my connection: how fast this device reaches the server, and the server the provider,
// and what that is good for. The same measures as Legacy's, on the server's /api/speedtest routes.
import { createSignal } from 'solid-js';
import { api } from './api';
import { el, button, field, select, live, modal } from './dom';
import { t, message, number } from './i18n';

export const mbps = (bytes: number, ms: number) => Math.round(bytes * 8 / Math.max(1, ms) / 1000 * 10) / 10;
/** What a speed in Mbit/s is good for: a message id. */
export function verdict(speed: number) {
  if (!speed) return 'speed.none';
  if (speed >= 25) return 'speed.great';
  if (speed >= 12) return 'speed.hd';
  if (speed >= 6) return 'speed.hd720';
  if (speed >= 3) return 'speed.sd';
  return 'speed.slow';
}
/** Reads a response for up to `ms` (or `max` bytes): bytes and the time they took after the first one. */
async function readFor(url: string, ms: number, max: number) {
  const abort = new AbortController(), t0 = performance.now();
  const timer = setTimeout(() => abort.abort(), ms + 4000);
  try {
    const r = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: abort.signal, headers: { 'X-App': '1' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const first = performance.now();
    if (!r.body?.getReader) { const b = await r.arrayBuffer(); return { bytes: b.byteLength, ms: performance.now() - first }; }
    const reader = r.body.getReader(); let bytes = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.byteLength; if (bytes >= max || performance.now() - first > ms) { abort.abort(); break; } }
    return { bytes, ms: performance.now() - first };
  } finally { clearTimeout(timer); }
}

export function connectionTest() {
  return modal('speed.title', body => {
    const [rows, setRows] = createSignal<[string, string][]>([]), [outcome, setOutcome] = createSignal(''), [busy, setBusy] = createSignal(false);
    const row = (id: string, value: string) => setRows(list => { const next = list.filter(([k]) => k !== id); next.push([id, value]); return next.sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0])); });
    const ORDER = ['speed.ping', 'speed.down', 'speed.up', 'speed.provider'];
    const providers = select('speed.providerList', [{ value: '', label: 'loading' }], '', () => {});
    let targets: { id: string; name: string; busy?: boolean }[] = [];
    void api<any[]>('/api/speedtest/targets').then(list => { targets = list || []; providers.replaceChildren(...(targets.length ? targets.map(x => el('option', { value: x.id, content: x.name + (x.busy ? ' · ' + t('speed.allBusy') : '') })) : [el('option', { value: '', text: 'speed.noLists' })])); }).catch(() => { providers.replaceChildren(el('option', { value: '', text: 'speed.noLists' })); });
    const results = el('dl', { class: 'speed-results' });
    const draw = () => results.replaceChildren(...rows().flatMap(([id, value]) => [el('dt', { text: id }), el('dd', { content: value })]));
    const run = async () => {
      if (busy()) return; setBusy(true); setRows([]); setOutcome(''); draw();
      const wait = t('speed.measuring');
      try {
        row('speed.ping', wait); draw();
        const pings: number[] = [];
        for (let i = 0; i < 5; i++) { const t0 = performance.now(); await api('/api/speedtest/ping'); pings.push(performance.now() - t0); }
        pings.sort((a, b) => a - b); const ping = Math.round(pings[2]);
        row('speed.ping', number(ping) + ' ms'); row('speed.down', wait); draw();
        await readFor('/api/speedtest/down?mb=2', 3000, 2e6);
        const d = await readFor('/api/speedtest/down?mb=40', 5000, 40e6), down = mbps(d.bytes, d.ms);
        row('speed.down', number(down) + ' Mbit/s'); row('speed.up', wait); draw();
        const size = /Mobi|Android|iPhone/i.test(navigator.userAgent) ? 4 : 10, t0 = performance.now();
        const up = await fetch('/api/speedtest/up', { method: 'POST', credentials: 'same-origin', headers: { 'X-App': '1', 'Content-Type': 'application/octet-stream' }, body: new Blob([new Uint8Array(size * 1024 * 1024)]) }).then(r => r.json());
        row('speed.up', number(mbps(up.bytes, performance.now() - t0)) + ' Mbit/s'); draw();
        let provider: number | undefined;
        const target = targets.find(x => x.id === providers.value);
        if (target) {
          row('speed.provider', wait); draw();
          const r: Record<string, any> = await api('/api/speedtest/provider', { list: target.id }).catch(e => ({ error: (e as Error).message }));
          if (r.ok) { provider = r.mbps; row('speed.provider', t('speed.providerResult', { name: target.name, speed: number(r.mbps), ttfb: number(r.ttfb) })); }
          else row('speed.provider', target.name + ' · ' + message(r.error || 'failed'));
          draw();
        }
        const limit = provider === undefined ? down : Math.min(down, provider);
        setOutcome([t(verdict(limit)), provider !== undefined && provider < down / 2 ? t('speed.providerSlow') : provider === undefined ? t('speed.providerUntested') : down < 8 && ping > 150 ? t('speed.far') : ''].filter(Boolean).join(' '));
      } catch (e) { setOutcome(message((e as Error).message)); }
      finally { setBusy(false); }
    };
    const start = button('speed.start', run, 'refresh', 'primary');
    body.append(el('p', { class: 'muted', text: 'speed.help' }), field('speed.providerList', providers), results, live(() => outcome(), 'p'), el('div', { class: 'actions' }, start));
    (body.lastElementChild!.previousElementSibling as HTMLElement).className = 'speed-verdict';
  });
}
