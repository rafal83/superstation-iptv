import { notice } from './dom';

type UpdateEnvironment = {
  version: () => Promise<string>;
  safe: (forced: boolean) => boolean;
  prepare: (version: string) => Promise<void>;
  reload: (version: string) => void;
  available: () => void;
};
export class AppUpdates {
  private pending = '';
  private forced = false;
  private applying = false;
  private reading?: Promise<string>;
  constructor(private current: string, private env: UpdateEnvironment) {}
  private read() { return this.reading ||= this.env.version().finally(() => { this.reading = undefined; }); }
  async check() {
    const version = await this.read();
    if (!this.current) { this.current = version; return; }
    if (version !== this.current && version !== this.pending) { this.pending = version; this.env.available(); }
    await this.apply();
  }
  async force() { this.pending = await this.read(); this.forced = true; return this.apply(); }
  async apply() {
    if (!this.pending || this.applying || !this.env.safe(this.forced)) return false;
    this.applying = true;
    try {
      const version = this.pending; await this.env.prepare(version);
      if (!this.env.safe(this.forced)) { this.applying = false; return false; }
      this.env.reload(version); return true;
    } catch (error) { this.applying = false; throw error; }
  }
}

// App lifetime only: no route render or profile change creates additional timers/listeners.
export function watchAppUpdates(savePosition: () => void) {
  let interacted = Date.now();
  const safe = (forced: boolean) => !document.hidden && !document.querySelector('.player,dialog[open]') && !document.body.classList.contains('sidebar-open') && (forced || (['home', 'movies', 'series', 'live', 'radio', 'mine', 'more', 'search', 'alerts'].includes(document.body.dataset.page || '') && !document.activeElement?.matches('input,textarea,select') && Date.now() - interacted >= 10000));
  const fetchFresh = async (path: string) => {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 10000);
    try { const response = await fetch(path, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal }); if (!response.ok || response.redirected) throw new Error('app.refreshFailed'); return response; }
    finally { clearTimeout(timer); }
  };
  const updates = new AppUpdates(document.querySelector<HTMLMetaElement>('meta[name=modern-version]')?.content || '', {
    safe,
    version: async () => { const data = await (await fetchFresh('/modern/version.json?_=' + Date.now())).json(); if (!/^[a-f0-9]{16}$/.test(data.version || '')) throw new Error('app.refreshFailed'); return data.version; },
    prepare: async version => {
      const response = await fetchFresh('/modern?_refresh=' + Date.now()), html = await response.text();
      if (!html.includes(`name="modern-version" content="${version}"`)) throw new Error('app.refreshFailed');
      // Warm a complete new shell before retiring old Modern caches. Offline media and Legacy are untouched.
      const shell: [string, Response][] = [['/modern', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })]];
      for (const path of ['/modern/assets/app.js', '/modern/assets/style.css', '/modern/assets/catalog-worker.js', '/modern/languages.json']) shell.push([path, await fetchFresh(path + '?v=' + version)]);
      const language = document.documentElement.lang;
      if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(language)) { const path = '/modern/lang/' + language + '.json'; shell.push([path, await fetchFresh(path + '?v=' + version)]); }
      if (window.isSecureContext && 'caches' in window) {
        const name = 'superstation-modern-shell-' + version, cache = await caches.open(name);
        await Promise.all(shell.map(([path, value]) => cache.put(path, value)));
        await Promise.all((await caches.keys()).filter(key => key.startsWith('superstation-modern-shell-') && key !== name).map(key => caches.delete(key)));
      }
      if ('serviceWorker' in navigator) { const registration = await navigator.serviceWorker.getRegistration('/modern').catch(() => undefined); await registration?.update().catch(() => {}); }
    },
    reload: version => { savePosition(); const url = new URL(location.href); url.pathname = '/modern'; url.searchParams.set('_modern', version + '-' + Date.now()); location.replace(url.href); },
    available: () => notice('app.updateAvailable'),
  });
  const check = () => { if (!document.hidden) void updates.check().catch(() => {}); };
  const interact = () => { interacted = Date.now(); };
  for (const event of ['keydown', 'pointerdown', 'input']) document.addEventListener(event, interact, true);
  document.addEventListener('visibilitychange', check); window.addEventListener('online', check); window.addEventListener('pageshow', check);
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('controllerchange', check);
  const polling = setInterval(check, 60000), applying = setInterval(() => { void updates.apply().catch(() => {}); }, 2000);
  window.addEventListener('pagehide', event => { if (!event.persisted) { clearInterval(polling); clearInterval(applying); } });
  return async () => { try { if (!await updates.force()) notice('app.refreshDeferred'); } catch { throw new Error('app.refreshFailed'); } };
}
