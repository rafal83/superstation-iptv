import { LRU } from './api';
const SELECTOR = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"],summary';
type Virtual = HTMLElement & { jump?: (index: number) => void; cancelFocus?: () => void; columns?: number; total?: number };
type Position = { id: string; scope: 'main' | 'body'; index?: number; list?: string; y: number; rows: [string, number][] };
export class Navigation {
  private memory = new LRU<string, Position>(40);
  private rowFocus = new Map<string, number>();
  private profileId = '';
  private saved: [string, Position][] = [];
  private lastContent?: HTMLElement;
  private enterRoute = '';
  private firstRoute = '';
  private lastPress = 0;
  constructor(private back: () => void) {
    document.addEventListener('keydown', e => this.key(e), true);
    document.addEventListener('pointerdown', () => document.body.classList.remove('remote-navigation'), true);
    document.addEventListener('focusin', e => { const n = e.target as HTMLElement, row = n.closest('[data-list-id]') as HTMLElement; if (n.closest('main')) this.lastContent = n; if (n.closest('.sidebar')) { document.body.classList.remove('sidebar-dismissed'); for (const list of Array.from(document.querySelectorAll<Virtual>('main [data-list-id]'))) list.cancelFocus?.(); } if (row && n.dataset.index) this.rowFocus.set(row.dataset.listId!, Number(n.dataset.index)); });
  }
  private scope(): HTMLElement {
    return Array.from(document.querySelectorAll<HTMLElement>('dialog[open]')).pop() || document.querySelector<HTMLElement>('#playback .player:not(.mini)') || (document.body.classList.contains('sidebar-open') ? document.querySelector<HTMLElement>('.sidebar') : null) || document.body;
  }
  private visible(n: HTMLElement) { const r = n.getBoundingClientRect(); return !n.closest('[hidden],[inert],[data-spatial-skip]') && r.width > 2 && r.height > 2 && getComputedStyle(n).visibility !== 'hidden'; }
  focus(n?: HTMLElement | null) { if (!n) return; n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' }); }
  private identity(n: HTMLElement) { return n?.dataset.focusId ? 'item:' + n.dataset.focusId : n?.id ? 'id:' + n.id : n?.getAttribute('href') ? 'link:' + n.getAttribute('href') : n?.dataset.control ? 'control:' + n.dataset.control : ''; }
  profile(id: string) {
    if (this.profileId === id) return; this.profileId = id; this.memory.clear(); this.rowFocus.clear(); this.saved = []; this.enterRoute = ''; this.firstRoute = ''; this.lastContent = undefined;
    try { const saved = JSON.parse(sessionStorage.getItem('superstation.modern.navigation.' + id) || '[]'); if (Array.isArray(saved)) for (const [route, p] of saved.slice(-40)) if (typeof route === 'string' && p && typeof p.id === 'string' && Number.isFinite(p.y) && Array.isArray(p.rows)) { this.memory.set(route, p); this.saved.push([route, p]); } } catch { /* Invalid or unavailable session storage uses in-memory navigation. */ }
  }
  save(route: string) {
    if (!route) return;
    let n = document.activeElement as HTMLElement; if (n?.closest('.sidebar') && this.lastContent?.isConnected) n = this.lastContent;
    const row = n?.closest('[data-list-id]') as HTMLElement;
    const rows = Array.from(document.querySelectorAll<HTMLElement>('.horizontal[data-list-id]')).map(r => [r.dataset.listId!, r.scrollLeft] as [string, number]);
    const position: Position = { id: this.identity(n), scope: n?.closest('main') ? 'main' : 'body', index: row ? Number(n.dataset.index || 0) : undefined, list: row?.dataset.listId, y: window.scrollY, rows };
    this.memory.set(route, position); this.saved = [...this.saved.filter(([r]) => r !== route), [route, position] as [string, Position]].slice(-40);
    try { sessionStorage.setItem('superstation.modern.navigation.' + this.profileId, JSON.stringify(this.saved)); } catch {}
  }
  select(route: string) { this.enterRoute = route; this.firstRoute = route; }
  selecting(route: string) { return this.firstRoute === route; }
  restore(route: string, intoContent = false) {
    if (document.querySelector('dialog[open],#playback .player:not(.mini)')) return;
    const firstSelection = this.firstRoute === route, enter = firstSelection || intoContent || this.enterRoute === route;
    if (!enter && window.innerWidth > 600 && document.activeElement?.closest('.sidebar')) return;
    if (enter) this.enterRoute = '';
    const play = document.querySelector<HTMLElement>('main .detail-body .actions .button.primary');
    if (/^#\/(title|channel)\//.test(route) && play) { this.focus(play); return; }
    const first = () => document.querySelector<HTMLElement>('main .featured-carousel') || document.querySelector<HTMLElement>('main .hero .primary,main button,main a,main input,main select');
    if (firstSelection) {
      window.scrollTo(0, 0);
      const grid = document.querySelector<Virtual>('main .virtual-grid');
      if (grid?.jump) { this.firstRoute = ''; grid.jump(0); }
      else { const target = first(); if (target) { this.firstRoute = ''; this.focus(target); } else this.enterRoute = route; }
      return;
    }
    const p = this.memory.get(route); if (!p || (enter && p.scope !== 'main')) { const grid = document.querySelector<Virtual>('main .virtual-grid'); if (grid?.jump) grid.jump(0); else { const target = first(); if (target) this.focus(target); else if (enter) this.enterRoute = route; } return; }
    window.scrollTo(0, p.y);
    for (const [id, x] of p.rows) { const row = Array.from(document.querySelectorAll<HTMLElement>('[data-list-id]')).find(r => r.dataset.listId === id); if (row) row.scrollLeft = x; }
    if (p.list && p.index !== undefined) { const row = Array.from(document.querySelectorAll<Virtual>('[data-list-id]')).find(r => r.dataset.listId === p.list); row?.jump?.(p.index); }
    requestAnimationFrame(() => { if ((location.hash || '#/home') !== route || (!enter && window.innerWidth > 600 && document.activeElement?.closest('.sidebar'))) return; const n = p.list ? document.querySelector<HTMLElement>(`[data-list-id="${CSS.escape(p.list)}"] [data-index="${p.index}"]`) : p.id ? Array.from((document.querySelector(p.scope) || document.body).querySelectorAll<HTMLElement>(SELECTOR)).find(n => this.identity(n) === p.id) : undefined; this.focus(n || first()); });
  }
  private key(e: KeyboardEvent) {
    const code = e.keyCode, name = e.key;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(name) && !document.body.classList.contains('remote-navigation')) document.body.classList.add('remote-navigation');
    if (['BrowserBack', 'GoBack'].includes(name) || [10009, 461].includes(code) || name === 'Escape') {
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]:last-of-type');
      if (dialog) { e.preventDefault(); e.stopImmediatePropagation(); dialog.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
      if (document.querySelector('#playback .player:not(.mini)')) return;
      if (document.body.classList.contains('sidebar-open')) { e.preventDefault(); e.stopImmediatePropagation(); document.getElementById('nav-backdrop')?.click(); return; }
      e.preventDefault(); e.stopImmediatePropagation(); this.back(); return;
    }
    const direction = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(name);
    if (direction < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const from = document.activeElement as HTMLElement;
    if (from?.matches('textarea')) { const input = from as HTMLTextAreaElement; if (direction > 1 || (direction === 0 && input.value.lastIndexOf('\n', input.selectionStart - 1) >= 0) || (direction === 1 && input.value.indexOf('\n', input.selectionEnd) >= 0)) return; }
    if (from?.matches('input[type="range"]') && direction > 1) return;
    if (from?.matches('input') && direction > 1) return;
    if (e.repeat && performance.now() - this.lastPress < 80) { e.preventDefault(); return; }
    this.lastPress = performance.now();
    const menu = from?.closest<HTMLElement>('.sidebar'), rtl = document.documentElement.dir === 'rtl';
    if (menu) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (direction < 2) { this.enterRoute = ''; this.firstRoute = ''; const links = Array.from(menu.querySelectorAll<HTMLElement>('.nav-link,.profile-button')).filter(n => this.visible(n)); const index = links.indexOf(from); this.focus(links[Math.max(0, Math.min(links.length - 1, index + (direction === 0 ? -1 : 1)))]); }
      else if (direction === (rtl ? 2 : 3)) {
        const destination = from.getAttribute('href') || (from.dataset.focusId === 'profile' ? '#/settings?section=profile' : '');
        if (destination) { this.enterRoute = destination; from.click(); }
        else this.restore(location.hash || '#/home', true);
      }
      return;
    }
    const root = this.scope();
    const carousel = from?.closest<HTMLElement & { step?: (direction: number) => void }>('.featured-carousel');
    if (carousel && from === carousel) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (direction > 1) carousel.step?.((direction === 3 ? 1 : -1) * (rtl ? -1 : 1));
      else if (direction === 1) this.focus(carousel.querySelector<HTMLElement>('.hero-body .primary'));
      else this.focus(document.querySelector<HTMLElement>('.sidebar .nav-link.active'));
      return;
    }
    if (carousel && direction === 0 && from.closest('.hero-body .actions')) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(carousel); return; }
    let candidates = Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter(n => n !== from && this.visible(n));
    if (carousel) candidates = candidates.filter(n => n !== carousel);
    if (!from || from === document.body || !this.visible(from)) { this.focus(candidates[0]); e.preventDefault(); return; }
    const row = from.closest<Virtual>('[data-list-id]');
    if (row?.jump && from.dataset.index !== undefined) {
      const i = Number(from.dataset.index), cols = row.columns || 1, horizontal = row.classList.contains('horizontal');
      const rtl = document.documentElement.dir === 'rtl';
      const step = direction === 2 ? (rtl ? 1 : -1) : direction === 3 ? (rtl ? -1 : 1) : direction === 0 ? -cols : cols;
      const next = i + step;
      if ((!horizontal || direction > 1) && next >= 0 && next < (row.total || 0) && (horizontal || direction < 2 || Math.floor(next / cols) === Math.floor(i / cols))) {
        e.preventDefault(); e.stopImmediatePropagation(); row.jump(next); return;
      }
    }
    if (direction === (rtl ? 3 : 2) && from?.closest('main') && row && (row.classList.contains('horizontal') ? Number(from.dataset.index) === 0 : Number(from.dataset.index) % (row.columns || 1) === 0)) { const active = document.querySelector<HTMLElement>('.sidebar .nav-link.active'); if (active && this.visible(active)) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(active); return; } }
    const a = from.getBoundingClientRect(), x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2;
    if (direction > 1 && row?.classList.contains('horizontal')) candidates = candidates.filter(n => n.closest('[data-list-id]') === row || n.closest('.sidebar'));
    const sorted = candidates.map(n => {
      const b = n.getBoundingClientRect(), dx = (b.left + b.right) / 2 - x, dy = (b.top + b.bottom) / 2 - y;
      const main = direction === 0 ? -dy : direction === 1 ? dy : direction === 2 ? -dx : dx;
      const cross = direction < 2 ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom);
      return { n, main, score: main + cross * 5 };
    }).filter(x => x.main > 4).sort((a, b) => a.score - b.score);
    if (sorted[0]) { e.preventDefault(); e.stopImmediatePropagation(); const next = sorted[0].n, nextRow = next.closest<Virtual>('[data-list-id]'); const remembered = nextRow ? this.rowFocus.get(nextRow.dataset.listId!) : undefined; if (direction < 2 && nextRow && nextRow !== row && remembered !== undefined) nextRow.jump?.(remembered); else this.focus(next); }
  }
}
