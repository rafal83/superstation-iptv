import test from 'node:test';
import assert from 'node:assert/strict';
import esbuild from 'esbuild';

async function loadNavigation() {
  const built = await esbuild.build({
    entryPoints: ['src/navigation.ts'],
    bundle: true,
    format: 'esm',
    write: false,
    platform: 'browser',
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64');
  return import(url);
}

/** Minimal deterministic DOM harness for spatial TV-remote navigation tests. */
function makeEnv() {
  let now = 1000;
  let active = null;
  const docListeners = new Map();

  class FakeClassList {
    constructor(el) { this.el = el; this.set = new Set(); }
    add(...c) { for (const x of c) this.set.add(x); }
    remove(...c) { for (const x of c) this.set.delete(x); }
    contains(x) { return this.set.has(x); }
    toggle(x, v) { const on = v === undefined ? !this.set.has(x) : !!v; if (on) this.set.add(x); else this.set.delete(x); return on; }
  }

  class FakeElement {
    constructor(tag, attrs = {}, rect = { left: 0, top: 0, width: 100, height: 40 }) {
      this.tagName = tag.toUpperCase();
      this.attrs = {};
      this.dataset = {};
      this.classList = new FakeClassList(this);
      this.children = [];
      this.parentNode = null;
      this.isConnected = false;
      this.hidden = false;
      this.disabled = false;
      this.rect = { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height };
      this.listeners = new Map();
      this.clicked = 0;
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') for (const c of String(v).split(/\s+/).filter(Boolean)) this.classList.add(c);
        else if (k === 'id') this.id = v;
        else if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v);
        else this.attrs[k] = String(v);
      }
    }
    getAttribute(k) {
      if (k === 'id') return this.id ?? null;
      if (k === 'class') return [...this.classList.set].join(' ');
      if (k.startsWith('data-')) {
        const key = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        return key in this.dataset ? this.dataset[key] : null;
      }
      return k in this.attrs ? this.attrs[k] : null;
    }
    hasAttribute(k) { return this.getAttribute(k) !== null || (k === 'hidden' && this.hidden) || (k === 'open' && this.open); }
    setAttribute(k, v) { if (k === 'hidden') this.hidden = true; else if (k === 'open') this.open = true; else this.attrs[k] = String(v); }
    append(...nodes) {
      for (const n of nodes) {
        n.parentNode = this;
        n._setConnected(this.isConnected);
        this.children.push(n);
      }
      return this;
    }
    _setConnected(v) { this.isConnected = v; for (const c of this.children) c._setConnected(v); }
    getBoundingClientRect() { return { ...this.rect, right: this.rect.left + this.rect.width, bottom: this.rect.top + this.rect.height }; }
    focus() {
      active = this;
      dispatchDoc('focusin', { target: this });
    }
    scrollIntoView() {}
    click() { this.clicked++; this.dispatchEvent({ type: 'click', target: this }); }
    addEventListener(type, fn) { (this.listeners.get(type) || this.listeners.set(type, []).get(type)).push(fn); }
    dispatchEvent(e) {
      e.target ||= this;
      for (const fn of this.listeners.get(e.type) || []) fn(e);
      return true;
    }
    matches(sel) {
      return sel.split(',').some(part => matchSingle(this, part.trim()));
    }
    closest(sel) {
      let cur = this;
      while (cur) { if (cur.matches(sel)) return cur; cur = cur.parentNode; }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = node => {
        for (const c of node.children) {
          if (c.matches(sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  function matchSingle(el, part) {
    // Support descendant selectors like "main .detail-tab.active"
    const chain = part.split(/\s+/).filter(Boolean);
    if (chain.length > 1) {
      if (!matchSimple(el, chain[chain.length - 1])) return false;
      let p = el.parentNode;
      for (let i = chain.length - 2; i >= 0; i--) {
        while (p && !matchSimple(p, chain[i])) p = p.parentNode;
        if (!p) return false;
        p = p.parentNode;
      }
      return true;
    }
    return matchSimple(el, chain[0]);
  }

  function matchSimple(el, s) {
    // Handle :not(...)
    const nots = [];
    s = s.replace(/:not\(([^)]+)\)/g, (_, inner) => { nots.push(inner); return ''; });
    s = s.replace(/:last-of-type/g, '');
    for (const inner of nots) if (matchSimple(el, inner)) return false;
    if (s.includes(':disabled') && !el.disabled) return false;
    s = s.replace(/:disabled/g, '');
    const tokens = s.match(/([#.\[]?[^#.\[]+(?:\])?)/g) || [];
    for (const tok of tokens) {
      if (tok.startsWith('#')) { if (el.id !== tok.slice(1)) return false; }
      else if (tok.startsWith('.')) { if (!el.classList.contains(tok.slice(1))) return false; }
      else if (tok.startsWith('[')) {
        const m = tok.match(/^\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/);
        if (!m) return false;
        const val = el.getAttribute(m[1]);
        if (m[2] !== undefined) { if (val !== m[2]) return false; }
        else if (!el.hasAttribute(m[1])) return false;
      } else {
        if (el.tagName !== tok.toUpperCase()) return false;
      }
    }
    return true;
  }

  const body = new FakeElement('body', {}, { left: 0, top: 0, width: 1920, height: 1080 });
  body.isConnected = true;
  const documentElement = new FakeElement('html', {}, { left: 0, top: 0, width: 1920, height: 1080 });
  documentElement.dir = 'ltr';

  function dispatchDoc(type, event) {
    for (const fn of docListeners.get(type) || []) fn(event);
  }

  const doc = {
    body,
    documentElement,
    get activeElement() { return active || body; },
    addEventListener(type, fn) { (docListeners.get(type) || docListeners.set(type, []).get(type)).push(fn); },
    querySelectorAll: sel => body.querySelectorAll(sel),
    querySelector: sel => body.querySelector(sel),
    getElementById: id => body.querySelector('#' + id),
  };

  globalThis.document = doc;
  globalThis.window = { innerWidth: 1920, scrollY: 0, scrollTo() {} };
  globalThis.location = { hash: '#/home' };
  globalThis.getComputedStyle = () => ({ visibility: 'visible' });
  globalThis.performance = { now: () => now };
  globalThis.requestAnimationFrame = fn => fn();
  globalThis.CSS = { escape: s => s };
  globalThis.Event = class FakeEvent { constructor(type, opts = {}) { this.type = type; Object.assign(this, opts); } };
  globalThis.CustomEvent = class FakeCustomEvent { constructor(type, opts = {}) { this.type = type; this.detail = opts.detail; } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {} };

  function press(key, { repeat = false, keyCode = 0, advance = 100 } = {}) {
    now += advance;
    let prevented = false, stopped = false;
    const e = {
      key, keyCode, repeat, altKey: false, ctrlKey: false, metaKey: false,
      preventDefault() { prevented = true; },
      stopImmediatePropagation() { stopped = true; },
    };
    dispatchDoc('keydown', e);
    return { prevented, stopped, active: doc.activeElement };
  }

  return { FakeElement, body, doc, press, advance: ms => { now += ms; } };
}

test('Remote navigation: holding or rapidly mashing Left on a row never opens the left sidebar accidentally', async () => {
  const { Navigation } = await loadNavigation();
  const { FakeElement, body, doc, press, advance } = makeEnv();
  let backCalls = 0;
  new Navigation(() => { backCalls++; });

  const sidebar = new FakeElement('aside', { class: 'sidebar' }, { left: 0, top: 0, width: 92, height: 1080 });
  const navHome = new FakeElement('a', { class: 'nav-link active', href: '#/home' }, { left: 10, top: 100, width: 70, height: 48 });
  const navMovies = new FakeElement('a', { class: 'nav-link', href: '#/movies' }, { left: 10, top: 160, width: 70, height: 48 });
  sidebar.append(navHome, navMovies);

  const main = new FakeElement('main', { id: 'main' }, { left: 92, top: 0, width: 1828, height: 1080 });
  const row = new FakeElement('div', { class: 'horizontal', 'data-list-id': 'row-1' }, { left: 120, top: 300, width: 1700, height: 260 });
  const cards = [0, 1, 2].map(i => new FakeElement('button', { class: 'poster', 'data-index': i }, { left: 120 + i * 220, top: 300, width: 200, height: 260 }));
  row.total = cards.length;
  row.columns = 1;
  row.jump = i => cards[i].focus();
  row.append(...cards);
  main.append(row);
  body.append(sidebar, main);

  cards[2].focus();
  assert.equal(doc.activeElement, cards[2]);

  // Rapidly move Left: 2 -> 1 -> 0 -> extra Left within 100ms
  press('ArrowLeft', { advance: 100 });
  assert.equal(doc.activeElement, cards[1]);
  press('ArrowLeft', { advance: 100 });
  assert.equal(doc.activeElement, cards[0]);
  press('ArrowLeft', { advance: 100 }); // overshoot right after arriving at 0!
  assert.equal(doc.activeElement, cards[0], 'rapid extra Left at card 0 must not open sidebar');

  // Holding Left (repeat: true) even after waiting still must NOT open sidebar
  advance(400);
  press('ArrowLeft', { repeat: true, advance: 100 });
  assert.equal(doc.activeElement, cards[0], 'held ArrowLeft repeat must not open sidebar');

  // Intentional fresh press after settling opens the sidebar cleanly
  advance(300);
  press('ArrowLeft', { repeat: false, advance: 10 });
  assert.equal(doc.activeElement, navHome, 'intentional fresh Left at card 0 opens sidebar');

  // Pressing Right on the SAME route (#/home) dismisses sidebar & returns to card 0 WITHOUT clicking/re-rendering
  press('ArrowRight', { advance: 300 });
  assert.equal(doc.activeElement, cards[0], 'Right from current route in sidebar returns to lastContent');
  assert.equal(navHome.clicked, 0, 'returning to same route must not re-click/re-render Home');
  assert.equal(body.classList.contains('sidebar-dismissed'), true);

  // Re-open sidebar, press Back -> closes sidebar and returns to card 0 WITHOUT calling back()
  advance(300);
  press('ArrowLeft', { advance: 10 });
  assert.equal(doc.activeElement, navHome);
  press('Escape', { advance: 100 });
  assert.equal(doc.activeElement, cards[0], 'Back inside sidebar returns to content');
  assert.equal(backCalls, 0, 'Back inside sidebar must not exit or navigate back');

  // Re-open sidebar, move Down to Movies (#/movies), press Right -> clicks Movies to navigate
  advance(300);
  press('ArrowLeft', { advance: 10 });
  press('ArrowDown', { advance: 100 });
  assert.equal(doc.activeElement, navMovies);
  press('ArrowRight', { advance: 100 });
  assert.equal(navMovies.clicked, 1, 'Right on a different route in sidebar activates that route');
});

test('Remote navigation: focus on <main> recovers to first control instead of opening sidebar, and modals trap arrows', async () => {
  const { Navigation } = await loadNavigation();
  const { FakeElement, body, doc, press } = makeEnv();
  new Navigation(() => {});

  const sidebar = new FakeElement('aside', { class: 'sidebar' }, { left: 0, top: 0, width: 92, height: 1080 });
  const navHome = new FakeElement('a', { class: 'nav-link active', href: '#/home' }, { left: 10, top: 100, width: 70, height: 48 });
  sidebar.append(navHome);

  const main = new FakeElement('main', { id: 'main' }, { left: 92, top: 0, width: 1828, height: 1080 });
  const playBtn = new FakeElement('button', { class: 'button primary' }, { left: 160, top: 420, width: 160, height: 48 });
  const infoBtn = new FakeElement('button', { class: 'button' }, { left: 340, top: 420, width: 160, height: 48 });
  main.append(playBtn, infoBtn);
  body.append(sidebar, main);

  // Focus lands on <main> (e.g. during route render)
  main.focus();
  press('ArrowLeft', { advance: 500 });
  assert.equal(doc.activeElement, playBtn, 'ArrowLeft from <main> focuses first control instead of jumping into sidebar');

  // Open a modal dialog -> arrows must never escape to sidebar or <main>
  const dlg = new FakeElement('dialog', { open: '' }, { left: 600, top: 300, width: 700, height: 400 });
  dlg.open = true;
  const okBtn = new FakeElement('button', { class: 'button primary' }, { left: 650, top: 600, width: 120, height: 48 });
  dlg.append(okBtn);
  body.append(dlg);

  okBtn.focus();
  const res = press('ArrowLeft', { advance: 500 });
  assert.equal(doc.activeElement, okBtn, 'ArrowLeft inside modal never escapes to sidebar');
  assert.equal(res.prevented, true, 'unhandled arrow inside modal is swallowed');
});

test('Remote navigation: full-screen player traps arrows and switches between seek bar and control row', async () => {
  const { Navigation } = await loadNavigation();
  const { FakeElement, body, doc, press } = makeEnv();
  new Navigation(() => {});

  const sidebar = new FakeElement('aside', { class: 'sidebar' }, { left: 0, top: 0, width: 92, height: 1080 });
  const navHome = new FakeElement('a', { class: 'nav-link active', href: '#/home' }, { left: 10, top: 100, width: 70, height: 48 });
  sidebar.append(navHome);

  const playback = new FakeElement('div', { id: 'playback' }, { left: 0, top: 0, width: 1920, height: 1080 });
  const player = new FakeElement('section', { class: 'player controls-visible', 'data-seekable': 'true' }, { left: 0, top: 0, width: 1920, height: 1080 });
  const seek = new FakeElement('input', { type: 'range', class: 'seek' }, { left: 60, top: 920, width: 1800, height: 22 });
  const buttons = new FakeElement('div', { class: 'player-buttons' }, { left: 60, top: 960, width: 1800, height: 60 });
  const playPause = new FakeElement('button', { 'data-control': 'playPause' }, { left: 120, top: 960, width: 46, height: 46 });
  const muteBtn = new FakeElement('button', { 'data-control': 'player.mute' }, { left: 200, top: 960, width: 46, height: 46 });
  buttons.append(playPause, muteBtn);
  player.append(seek, buttons);
  playback.append(player);
  body.append(sidebar, playback);

  playPause.focus();
  // ArrowLeft at leftmost player button is swallowed, never opens sidebar
  const leftEdge = press('ArrowLeft', { advance: 500 });
  assert.equal(doc.activeElement, playPause);
  assert.equal(leftEdge.prevented, true);

  // ArrowRight moves to mute button
  press('ArrowRight', { advance: 100 });
  assert.equal(doc.activeElement, muteBtn);

  // ArrowUp from player buttons goes to seek bar
  press('ArrowUp', { advance: 100 });
  assert.equal(doc.activeElement, seek);

  // ArrowDown from seek bar returns to playPause
  press('ArrowDown', { advance: 100 });
  assert.equal(doc.activeElement, playPause);
});

test('Remote navigation: multi-column grid moves cleanly, clamps right edge, and guards column 0 sidebar entry', async () => {
  const { Navigation } = await loadNavigation();
  const { FakeElement, body, doc, press, advance } = makeEnv();
  new Navigation(() => {});

  const sidebar = new FakeElement('aside', { class: 'sidebar' }, { left: 0, top: 0, width: 92, height: 1080 });
  const navMovies = new FakeElement('a', { class: 'nav-link active', href: '#/movies' }, { left: 10, top: 160, width: 70, height: 48 });
  sidebar.append(navMovies);

  const main = new FakeElement('main', { id: 'main' }, { left: 92, top: 0, width: 1828, height: 1080 });
  const grid = new FakeElement('div', { class: 'grid', 'data-virtual-list': '' }, { left: 140, top: 200, width: 900, height: 600 });
  const items = [];
  for (let i = 0; i < 8; i++) {
    const col = i % 4;
    const rowIdx = Math.floor(i / 4);
    items.push(new FakeElement('button', { class: 'card', 'data-index': String(i) }, { left: 140 + col * 220, top: 200 + rowIdx * 280, width: 200, height: 260 }));
  }
  grid.append(...items);
  grid.grid = {
    columns: 4,
    total: 8,
    focus(index) {
      items[index]?.focus();
      return Boolean(items[index]);
    }
  };
  main.append(grid);
  body.append(sidebar, main);

  items[1].focus();
  // Move right to end of row 0 (index 3), extra Right clamps at 3
  press('ArrowRight', { advance: 80 });
  assert.equal(doc.activeElement, items[2]);
  press('ArrowRight', { advance: 80 });
  assert.equal(doc.activeElement, items[3]);
  press('ArrowRight', { advance: 80 });
  assert.equal(doc.activeElement, items[3], 'ArrowRight at last column stays on column 3');

  // Move down to row 1 col 3 (index 7), then rapidly Left to col 0 (index 4) + overshoot
  press('ArrowDown', { advance: 80 });
  assert.equal(doc.activeElement, items[7]);
  press('ArrowLeft', { advance: 80 });
  assert.equal(doc.activeElement, items[6]);
  press('ArrowLeft', { advance: 80 });
  assert.equal(doc.activeElement, items[5]);
  press('ArrowLeft', { advance: 80 });
  assert.equal(doc.activeElement, items[4]);
  press('ArrowLeft', { advance: 80 }); // rapid overshoot
  assert.equal(doc.activeElement, items[4], 'rapid ArrowLeft at grid col 0 must not open sidebar');

  // Wait and press intentional Left -> opens sidebar
  advance(300);
  press('ArrowLeft', { advance: 10 });
  assert.equal(doc.activeElement, navMovies, 'settled ArrowLeft at grid col 0 opens sidebar');
});

test('Remote navigation: detail page moves from actions to tabs to section and back up', async () => {
  const { Navigation } = await loadNavigation();
  const { FakeElement, body, doc, press } = makeEnv();
  new Navigation(() => {});

  const sidebar = new FakeElement('aside', { class: 'sidebar' }, { left: 0, top: 0, width: 92, height: 1080 });
  const navHome = new FakeElement('a', { class: 'nav-link active', href: '#/home' }, { left: 10, top: 100, width: 70, height: 48 });
  sidebar.append(navHome);

  const main = new FakeElement('main', { id: 'main' }, { left: 92, top: 0, width: 1828, height: 1080 });
  const detail = new FakeElement('section', { class: 'detail' }, { left: 92, top: 0, width: 1828, height: 1080 });
  const detailBody = new FakeElement('div', { class: 'detail-body' }, { left: 140, top: 160, width: 1400, height: 320 });
  const playBtn = new FakeElement('button', { class: 'button primary' }, { left: 140, top: 400, width: 160, height: 48 });
  const listBtn = new FakeElement('button', { class: 'button' }, { left: 320, top: 400, width: 140, height: 48 });
  detailBody.append(playBtn, listBtn);

  const tabs = new FakeElement('div', { class: 'detail-tabs' }, { left: 140, top: 520, width: 600, height: 44 });
  const tabEp = new FakeElement('button', { class: 'tab', 'aria-selected': 'true' }, { left: 140, top: 520, width: 140, height: 44 });
  const tabCast = new FakeElement('button', { class: 'tab', 'aria-selected': 'false' }, { left: 300, top: 520, width: 140, height: 44 });
  tabs.append(tabEp, tabCast);

  const section = new FakeElement('div', { class: 'detail-section' }, { left: 140, top: 600, width: 1400, height: 300 });
  const ep1 = new FakeElement('button', { class: 'card' }, { left: 140, top: 600, width: 220, height: 140 });
  section.append(ep1);

  detail.append(detailBody, tabs, section);
  main.append(detail);
  body.append(sidebar, main);

  playBtn.focus();
  press('ArrowDown', { advance: 100 });
  assert.equal(doc.activeElement, tabEp, 'Down from detail actions focuses active detail tab');

  press('ArrowDown', { advance: 100 });
  assert.equal(doc.activeElement, ep1, 'Down from detail tabs focuses detail section content');

  press('ArrowUp', { advance: 100 });
  assert.equal(doc.activeElement, tabEp, 'Up from detail section returns to active detail tab');

  press('ArrowUp', { advance: 100 });
  assert.equal(doc.activeElement, playBtn, 'Up from detail tabs returns to detail primary action');
});

test('Remote navigation: RTL swaps sidebar entry and exit directions', async () => {
  const { Navigation } = await loadNavigation();
  const { FakeElement, body, doc, press, advance } = makeEnv();
  doc.documentElement.dir = 'rtl';
  new Navigation(() => {});

  const sidebar = new FakeElement('aside', { class: 'sidebar' }, { left: 1828, top: 0, width: 92, height: 1080 });
  const navHome = new FakeElement('a', { class: 'nav-link active', href: '#/home' }, { left: 1838, top: 100, width: 70, height: 48 });
  sidebar.append(navHome);

  const main = new FakeElement('main', { id: 'main' }, { left: 0, top: 0, width: 1828, height: 1080 });
  const row = new FakeElement('div', { class: 'row', 'data-virtual-list': '' }, { left: 200, top: 500, width: 1600, height: 260 });
  const card0 = new FakeElement('button', { class: 'card', 'data-index': '0' }, { left: 1500, top: 500, width: 200, height: 260 });
  row.append(card0);
  row.grid = { columns: 1, total: 1, focus: (i) => (i === 0 ? (card0.focus(), true) : false) };
  main.append(row);
  body.append(sidebar, main);

  card0.focus();
  advance(350);
  // In RTL, ArrowRight goes towards the right-docked sidebar
  press('ArrowRight', { advance: 10 });
  assert.equal(doc.activeElement, navHome, 'RTL ArrowRight at card 0 opens sidebar');

  // In RTL, ArrowLeft leaves the sidebar back to content
  press('ArrowLeft', { advance: 100 });
  assert.equal(doc.activeElement, card0, 'RTL ArrowLeft leaves sidebar back to lastContent');
});
