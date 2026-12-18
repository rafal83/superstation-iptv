import { LRU } from './api';
import { isBackKey } from './remote-back';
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
  private lastContentMove = 0;
  constructor(private back: () => void) {
    document.addEventListener('keydown', e => this.key(e), true);
    document.addEventListener('pointerdown', () => document.body.classList.remove('remote-navigation'), true);
    document.addEventListener('click', e => { const tab = (e.target as Element).closest<HTMLAnchorElement>('main .settings-tab,main .admin-nav-link'); if (tab) this.select(tab.getAttribute('href')!); }, true);
    document.addEventListener('focusin', e => { const n = e.target as HTMLElement, row = n.closest('[data-list-id]') as HTMLElement; if (n.closest('main')) this.lastContent = n; if (n.closest('.sidebar')) { document.body.classList.remove('sidebar-dismissed'); for (const list of Array.from(document.querySelectorAll<Virtual>('main [data-list-id]'))) list.cancelFocus?.(); } if (row && n.dataset.index) this.rowFocus.set(row.dataset.listId!, Number(n.dataset.index)); });
  }
  private scope(): HTMLElement {
    return Array.from(document.querySelectorAll<HTMLElement>('dialog[open]')).pop() || document.querySelector<HTMLElement>('#playback .player:not(.mini)') || (document.body.classList.contains('sidebar-open') ? document.querySelector<HTMLElement>('.sidebar') : null) || document.body;
  }
  private visible(n: HTMLElement) { const r = n.getBoundingClientRect(); return !n.closest('[hidden],[inert],[data-spatial-skip]') && r.width > 2 && r.height > 2 && getComputedStyle(n).visibility !== 'hidden'; }
  focus(n?: HTMLElement | null) { if (!n) return; n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' }); }
  private menuTarget() { return document.querySelector<HTMLElement>(document.body.dataset.page === 'settings' ? '.sidebar .profile-button' : '.sidebar .nav-link.active') || document.querySelector<HTMLElement>('.sidebar .nav-link'); }
  private identity(n: HTMLElement) { return n?.dataset.focusId ? 'item:' + n.dataset.focusId : n?.id ? 'id:' + n.id : n?.getAttribute('href') ? 'link:' + n.getAttribute('href') : n?.dataset.control ? 'control:' + n.dataset.control : ''; }
  private focusMenu(e: KeyboardEvent, active = this.menuTarget()) {
    // Only open the left menu on an intentional fresh press after settling at the left edge — never when holding Left
    // or mashing Left back to the start of a row/grid.
    if (e.repeat || performance.now() - this.lastContentMove < 260) return;
    if (active && this.visible(active)) this.focus(active);
  }
  private leaveMenu() {
    document.body.classList.add('sidebar-dismissed');
    if (document.body.classList.contains('sidebar-open')) { document.getElementById('nav-backdrop')?.click(); return; }
    if (this.lastContent?.isConnected && this.visible(this.lastContent)) { this.focus(this.lastContent); return; }
    this.restore(location.hash || '#/home', true);
  }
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
    const first = () => Array.from(document.querySelectorAll<HTMLElement>('main .settings-tab.active,main .admin-nav-link.active,main .admin-section-select,main .featured-carousel')).find(n => this.visible(n)) || Array.from(document.querySelectorAll<HTMLElement>('main .hero .primary,main button,main a,main input,main select')).find(n => this.visible(n));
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
    if (isBackKey(e)) {
      const editor = document.activeElement as HTMLElement;
      if (editor?.dataset.textEntry === 'editing') { e.preventDefault(); e.stopImmediatePropagation(); editor.dispatchEvent(new Event('text-entry-done')); return; }
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]:last-of-type');
      if (dialog) { e.preventDefault(); e.stopImmediatePropagation(); dialog.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
      const mini = document.querySelector<HTMLElement>('#playback .player.mini');
      if (mini) { e.preventDefault(); e.stopImmediatePropagation(); mini.dispatchEvent(new Event('player-expand')); return; }
      if (document.querySelector('#playback .player:not(.mini)')) return;
      if (document.body.classList.contains('sidebar-open') || (document.activeElement as HTMLElement)?.closest?.('.sidebar')) { e.preventDefault(); e.stopImmediatePropagation(); this.leaveMenu(); return; }
      e.preventDefault(); e.stopImmediatePropagation(); this.back(); return;
    }
    const direction = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(name);
    if (direction >= 0 && (document.activeElement as HTMLElement)?.dataset.textEntry === 'editing') return;
    const player = !document.querySelector('dialog[open]') && document.querySelector<HTMLElement>('#playback .player:not(.mini)');
    if (player && (direction >= 0 || name === 'Enter')) {
      const offer = (document.activeElement as HTMLElement)?.closest<HTMLElement>('.player-cue');
      if (offer && name === 'Enter') return;
      if (offer) {
        e.preventDefault(); e.stopImmediatePropagation();
        const choices = Array.from(offer.querySelectorAll<HTMLElement>('button')), index = choices.indexOf(document.activeElement as HTMLElement);
        if (direction < 2) player.dispatchEvent(new CustomEvent('player-wake', { detail: direction === 0 ? 'timeline' : 'controls' }));
        else if (choices.length > 1) choices[index + (direction === 3 ? 1 : -1) * (document.documentElement.dir === 'rtl' ? -1 : 1)]?.focus({ preventScroll: true });
        else if (player.dataset.seekable === 'true' && (!e.repeat || performance.now() - this.lastPress >= 120)) { this.lastPress = performance.now(); player.dispatchEvent(new CustomEvent('player-seek', { detail: direction === 3 ? 10 : -10 })); }
        return;
      }
      const direct = !player.classList.contains('controls-visible') || document.activeElement === player;
      // On a channel, controls hidden: Right opens the channel list; OK and the other arrows show the controls as on a
      // film, CH+/CH- change channel.
      if (direct && player.dataset.zaps === 'true' && direction === (document.documentElement.dir === 'rtl' ? 2 : 3)) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) player.dispatchEvent(new Event('player-channels'));
        return;
      }
      player.dispatchEvent(new Event('player-activity'));
      if (direct) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (direction > 1 && player.dataset.seekable === 'true') { if (!e.repeat || performance.now() - this.lastPress >= 120) { this.lastPress = performance.now(); player.dispatchEvent(new CustomEvent('player-seek', { detail: direction === 3 ? 10 : -10 })); } }
        else player.dispatchEvent(new CustomEvent('player-wake', { detail: direction === 0 ? 'timeline' : 'controls' }));
        return;
      }
    }
    if (direction < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const from = document.activeElement as HTMLElement;
    const playerButtons = from?.closest('.player-buttons');
    if (player && playerButtons && direction === 0) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(player.querySelector<HTMLElement>('.seek:not([hidden])') || player.querySelector<HTMLElement>('.player-top button')); return; }
    if (player && from?.matches('.seek') && direction < 2) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(direction === 1 ? player.querySelector<HTMLElement>('[data-control=playPause]') : player.querySelector<HTMLElement>('.player-cue:not([hidden]) button') || player); return; }
    if (from?.matches('textarea')) { const input = from as HTMLTextAreaElement; if (direction > 1 || (direction === 0 && input.value.lastIndexOf('\n', input.selectionStart - 1) >= 0) || (direction === 1 && input.value.indexOf('\n', input.selectionEnd) >= 0)) return; }
    if (from?.matches('input[type="range"]') && direction > 1) return;
    if (from?.matches('input') && direction > 1) {
      const input = from as HTMLInputElement, towardsEnd = direction === (document.documentElement.dir === 'rtl' ? 2 : 3);
      const filters = from.closest('.catalog-filters,.guide-filters');
      if (filters && from.closest('.search-field') && input.selectionStart === input.selectionEnd && (towardsEnd ? input.selectionEnd === input.value.length : input.selectionStart === 0)) {
        const controls = Array.from(filters.querySelectorAll<HTMLElement>(SELECTOR)).filter(node => this.visible(node)), index = controls.indexOf(from), target = controls[index + (towardsEnd ? 1 : -1)];
        if (target || !towardsEnd) { e.preventDefault(); e.stopImmediatePropagation(); if (target) { this.lastContentMove = performance.now(); this.focus(target); } else this.focusMenu(e); }
      }
      return;
    }
    if (from?.matches('[data-scroll-region]') && direction < 2) { const delta = direction === 0 ? -100 : 100, next = Math.max(0, Math.min(from.scrollHeight - from.clientHeight, from.scrollTop + delta)); if (Math.abs(next - from.scrollTop) > 1) { e.preventDefault(); e.stopImmediatePropagation(); from.scrollTop = next; return; } }
    if (from?.matches('[data-scroll-region]') && direction > 1) { const previous = from.scrollLeft; from.scrollLeft += direction === 2 ? -100 : 100; if (Math.abs(previous - from.scrollLeft) > 1) { e.preventDefault(); e.stopImmediatePropagation(); return; } }
    if (e.repeat && performance.now() - this.lastPress < 80) { e.preventDefault(); return; }
    this.lastPress = performance.now();
    const menu = from?.closest<HTMLElement>('.sidebar'), rtl = document.documentElement.dir === 'rtl';
    if (menu) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (direction < 2) { this.enterRoute = ''; this.firstRoute = ''; const links = Array.from(menu.querySelectorAll<HTMLElement>('.nav-link,.profile-button')).filter(n => this.visible(n)); const index = links.indexOf(from); this.focus(links[Math.max(0, Math.min(links.length - 1, index + (direction === 0 ? -1 : 1)))]); }
      else if (direction === (rtl ? 2 : 3)) {
        const current = location.hash || '#/home';
        const destination = from.getAttribute('href') || (from.dataset.focusId === 'profile' ? '#/settings?section=profile' : '');
        if (destination && destination !== current) { this.enterRoute = destination; from.click(); }
        else this.leaveMenu();
      }
      return;
    }
    const root = this.scope();
    const towardsMenu = direction === (rtl ? 3 : 2), inContent = root === document.body && !!from?.closest('main');
    const adminNav = from?.closest<HTMLElement>('.admin-nav');
    if (adminNav && inContent) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (direction < 2) { const links = Array.from(adminNav.querySelectorAll<HTMLElement>('.admin-nav-link')), index = links.indexOf(from); this.focus(links[Math.max(0, Math.min(links.length - 1, index + (direction === 0 ? -1 : 1)))]); }
      else if (towardsMenu) this.focusMenu(e);
      else { this.lastContentMove = performance.now(); this.focus(Array.from(document.querySelectorAll<HTMLElement>('.admin-content ' + SELECTOR.split(',').join(',.admin-content '))).find(n => this.visible(n))); }
      return;
    }
    const settingsTabs = from?.closest<HTMLElement>('.settings-tabs');
    if (settingsTabs && inContent) {
      e.preventDefault(); e.stopImmediatePropagation();
      const tabs = Array.from(settingsTabs.querySelectorAll<HTMLElement>('.settings-tab')), index = tabs.indexOf(from);
      if (direction > 1) { const next = index + ((direction === 3 ? 1 : -1) * (rtl ? -1 : 1)); if (tabs[next]) { this.lastContentMove = performance.now(); this.focus(tabs[next]); } else if (towardsMenu) this.focusMenu(e); }
      else if (direction === 1) this.focus(document.querySelector<HTMLElement>('main .panel:not([hidden]) input,main .panel:not([hidden]) select,main .panel:not([hidden]) button,main .panel:not([hidden]) a'));
      return;
    }
    // A title's page reads as three steps: its actions, the section tabs, then the section shown.
    const tab = document.querySelector<HTMLElement>('main .detail-tab.active');
    if (inContent && tab && direction < 2) {
      const target = direction === 1 && from.closest('.detail-body') ? tab
        : direction === 0 && from.closest('.detail-tabs') ? document.querySelector<HTMLElement>('main .detail-body .actions .button')
        : direction === 1 && from.closest('.detail-tabs') ? Array.from(document.querySelectorAll<HTMLElement>(SELECTOR.split(',').map(s => 'main .detail-section:not([hidden]) ' + s).join(','))).find(n => this.visible(n)) || from : undefined;
      if (target) { e.preventDefault(); e.stopImmediatePropagation(); if (target.closest('.detail-body')) window.scrollTo(0, 0); this.focus(target); return; }
    }
    const carousel = from?.closest<HTMLElement & { step?: (direction: number, wrap?: boolean) => boolean }>('.featured-carousel');
    if (carousel && from === carousel) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (direction > 1) {
        // Past the first title is the menu, past the last one are the banner's actions. A held key stops at the end.
        const step = (direction === 3 ? 1 : -1) * (rtl ? -1 : 1);
        if (carousel.step?.(step, false)) this.lastContentMove = performance.now();
        else if (step < 0) this.focusMenu(e);
        else if (!e.repeat) this.focus(carousel.querySelector<HTMLElement>('.hero-body .primary'));
      }
      else if (direction === 1) this.focus(carousel.querySelector<HTMLElement>('.hero-body .primary'));
      else this.focus(document.querySelector<HTMLElement>('.topline-actions a'));
      return;
    }
    if (carousel && direction === 0 && from.closest('.hero-body .actions')) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(carousel); return; }
    let candidates = Array.from(root.querySelectorAll<HTMLElement>(SELECTOR)).filter(n => n !== from && this.visible(n));
    if (playerButtons && direction > 1) candidates = candidates.filter(node => node.closest('.player-buttons') === playerButtons);
    // The rail is reached only at the horizontal edge, never as a nearby Up/Down target.
    if (root === document.body) candidates = candidates.filter(n => !n.closest('.sidebar'));
    if (inContent && from.closest('.admin-content')) candidates = candidates.filter(n => !n.closest('.admin-nav'));
    if (carousel) candidates = candidates.filter(n => n !== carousel);
    const mainEl = document.getElementById('main');
    if (!from || from === document.body || from === mainEl || !this.visible(from)) { this.focus(candidates[0]); e.preventDefault(); e.stopImmediatePropagation(); return; }
    const row = from.closest<Virtual>('[data-list-id]');
    if (row?.jump && from.dataset.index !== undefined) {
      const i = Number(from.dataset.index), cols = row.columns || 1, horizontal = row.classList.contains('horizontal');
      const rtl = document.documentElement.dir === 'rtl';
      const step = direction === 2 ? (rtl ? 1 : -1) : direction === 3 ? (rtl ? -1 : 1) : direction === 0 ? -cols : cols;
      const next = i + step;
      if ((!horizontal || direction > 1) && next >= 0 && next < (row.total || 0) && (horizontal || direction < 2 || Math.floor(next / cols) === Math.floor(i / cols))) {
        e.preventDefault(); e.stopImmediatePropagation(); if (direction > 1) this.lastContentMove = performance.now(); row.jump(next); return;
      }
      if (direction < 2) candidates = candidates.filter(n => n.closest('[data-list-id]') !== row);
    }
    if (towardsMenu && inContent && row && (row.classList.contains('horizontal') ? Number(from.dataset.index) === 0 : Number(from.dataset.index) % (row.columns || 1) === 0)) { e.preventDefault(); e.stopImmediatePropagation(); this.focusMenu(e); return; }
    // An episode's Seen button sits on its picture: Left/Right reach it, Up/Down go from episode to episode.
    if (direction < 2 && !from.classList.contains('episode-seen')) candidates = candidates.filter(n => !n.classList.contains('episode-seen'));
    const a = from.getBoundingClientRect(), x = (a.left + a.right) / 2, y = (a.top + a.bottom) / 2;
    if (direction > 1 && inContent && !row) candidates = candidates.filter(n => { const b = n.getBoundingClientRect(); return !!n.closest('main') && b.top < a.bottom && b.bottom > a.top; });
    if (direction > 1 && row?.classList.contains('horizontal')) candidates = candidates.filter(n => n.closest('[data-list-id]') === row || n.closest('.sidebar'));
    const sorted = candidates.map(n => {
      const b = n.getBoundingClientRect(), dx = (b.left + b.right) / 2 - x, dy = (b.top + b.bottom) / 2 - y;
      const main = direction === 0 ? -dy : direction === 1 ? dy : direction === 2 ? -dx : dx;
      const cross = direction < 2 ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom);
      return { n, main, score: main + cross * 5 };
    }).filter(x => x.main > 4).sort((a, b) => a.score - b.score);
    if (direction === 0 && inContent && tab && from.closest('.detail-section') && !sorted[0]?.n.closest('.detail-section')) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(tab); return; }
    if (direction === 0 && inContent && from.closest('.page-settings .panel') && !sorted[0]?.n.closest('.page-settings .panel:not([hidden])')) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(document.querySelector<HTMLElement>('main .settings-tab.active')); return; }
    if (towardsMenu && inContent && from.closest('.admin-content') && !sorted[0]?.n.closest('.admin-content')) { e.preventDefault(); e.stopImmediatePropagation(); this.focus(Array.from(document.querySelectorAll<HTMLElement>('.admin-nav-link.active,.admin-section-select')).find(n => this.visible(n))); return; }
    if ((player || root !== document.body) && !sorted[0]) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (sorted[0]) { e.preventDefault(); e.stopImmediatePropagation(); if (direction > 1) this.lastContentMove = performance.now(); const next = sorted[0].n, nextRow = next.closest<Virtual>('[data-list-id]'); const remembered = nextRow && (nextRow.total || 0) > 0 ? this.rowFocus.get(nextRow.dataset.listId!) : undefined; if (direction < 2 && nextRow && nextRow !== row && remembered !== undefined) nextRow.jump?.(remembered); else this.focus(next); }
    else if (towardsMenu && (inContent || from.closest('.topline'))) { e.preventDefault(); e.stopImmediatePropagation(); this.focusMenu(e); }
    else if (direction > 1 && inContent) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
}
