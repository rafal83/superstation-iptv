'use strict';
// Catch-up URLs are provider data. Keep their interpretation beside the playback APIs and validate at playback.
function catchupAddress(item, startMs, endMs) {
  const cu = item.cu;
  if (!cu || !item.u || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || endMs - startMs > 12 * 3600e3) return null;
  const start = Math.floor(startMs / 1000), end = Math.floor(endMs / 1000), duration = end - start;
  if (startMs > Date.now() || startMs < Date.now() - (Number(cu.days) || 7) * 86400e3) return null;
  let url = cu.source || '';
  let source;
  try { source = new URL(item.u); } catch { return null; }
  if (cu.type === 'xc') {
    const m = /^\/live\/([^/]+)\/([^/]+)\/([^/.]+)/.exec(source.pathname);
    if (!m) return null;
    const stamp = new Date(startMs).toISOString().slice(0, 16).replace('T', ':');
    url = `${source.origin}/timeshift/${m[1]}/${m[2]}/${Math.ceil(duration / 60)}/${stamp}/${m[3]}.ts`;
  } else if (cu.type === 'shift' && !url) {
    source.searchParams.set('utc', String(start)); source.searchParams.set('lutc', String(end)); url = source.href;
  } else {
    const values = { utc: start, utcend: end, start, end, duration, lutc: Math.floor(Date.now() / 1000), offset: Math.floor(Date.now() / 1000) - start, timestamp: start };
    url = url.replace(/\$?\{(utc|utcend|start|end|duration|lutc|offset|timestamp)\}/g, (_, name) => String(values[name]));
    if (cu.type === 'append') url = item.u + url;
    else if (cu.type === 'flussonic' && !url) url = item.u.replace(/(?:index|mono)\.m3u8(?:\?.*)?$/, `timeshift_abs-${start}.m3u8`);
  }
  try { const parsed = new URL(url, item.u); if (!/^https?:$/.test(parsed.protocol)) return null; return parsed.href; } catch { return null; }
}
module.exports = { catchupAddress };
