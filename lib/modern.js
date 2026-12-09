'use strict';
// Modern owns its whole browser application. Its only input from web/ is web/lang/*.json.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { I18n } = require('./i18n');
const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const TV = /Tizen|SMART-TV|SmartTV|Web0S|webOS|BRAVIA|AFT[A-Z]|GoogleTV|Google TV|Android TV|AndroidTV|SHIELD|HbbTV|MIBOX/i;
function frontend(req, setup) {
  const m = /(?:^|;\s*)iptv_ui=(modern|legacy)(?:;|$)/.exec(req.headers.cookie || '');
  if (m) return m[1];
  const ua = req.headers['user-agent'] || '';
  return setup && (TV.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) ? 'modern' : 'legacy';
}
class Modern {
  constructor(root) { this.root = path.join(root, 'modern'); this.legacy = path.join(root, 'web', 'lang'); this.cached = null; }
  dictionaries() {
    const files = [this.legacy, path.join(this.root, 'lang')].flatMap(dir => fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => path.join(dir, f)));
    const stamp = files.map(f => f + ':' + fs.statSync(f).mtimeMs).join('|');
    if (this.cached && this.cached.stamp === stamp) return this.cached.all;
    const tr = new I18n(this.legacy);
    const all = new Map(tr.list().map(l => [l.code, { name: l.name, text: l.code === 'en' ? {} : tr.langs.get(l.code).text }]));
    for (const f of fs.readdirSync(path.join(this.root, 'lang')).filter(f => /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?\.json$/i.test(f))) {
      const code = f.slice(0, -5).toLowerCase(), own = JSON.parse(fs.readFileSync(path.join(this.root, 'lang', f), 'utf8'));
      all.set(code, { ...own, text: { ...(all.get(code) || {}).text, ...own.text } });
    }
    const en = all.get('en').text;
    // Semantic Modern IDs reuse the existing translations; no application code contains English messages.
    for (const [code, dict] of all) {
      if (code === 'en') continue;
      for (const id of Object.keys(en)) if (!(id in dict.text) && typeof en[id] === 'string' && dict.text[en[id]]) dict.text[id] = dict.text[en[id]];
    }
    this.cached = { stamp, all };
    return all;
  }
  languageList() { return [...this.dictionaries()].map(([code, d]) => ({ code, name: d.name, dir: d.dir || (/^(ar|he|fa|ur)(-|$)/.test(code) ? 'rtl' : 'ltr') })); }
  hasLanguage(code) { return this.dictionaries().has(code); }
  version() {
    const files = ['app.js', 'style.css', 'catalog-worker.js', 'index.html'].map(file => path.join(this.root, 'dist', file));
    files.push(path.join(this.root, 'sw.js'));
    for (const dir of [this.legacy, path.join(this.root, 'lang')]) for (const file of fs.readdirSync(dir).filter(file => file.endsWith('.json')).sort()) files.push(path.join(dir, file));
    const stamp = files.map(file => { const stat = fs.statSync(file); return `${file}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`; }).join('|');
    if (this.versionCache?.stamp === stamp) return this.versionCache.id;
    const hash = crypto.createHash('sha256');
    for (const file of files) hash.update(path.relative(this.root, file)).update('\0').update(fs.readFileSync(file)).update('\0');
    const id = hash.digest('hex').slice(0, 16); this.versionCache = { stamp, id }; return id;
  }
  html(req, brand) {
    const html = fs.readFileSync(path.join(this.root, 'dist', 'index.html'), 'utf8');
    const tr = new I18n(path.join(this.root, 'lang'));
    tr.has = code => this.hasLanguage(code);
    const code = tr.pick(req), dict = this.dictionaries().get(code), dir = dict.dir === 'rtl' || (!dict.dir && /^(ar|he|fa|ur)(-|$)/.test(code)) ? 'rtl' : 'ltr';
    const stamp = this.version();
    return html.replace(/__LANG__/g, esc(code)).replace(/__DIR__/g, dir).replace(/__V__/g, stamp).replace(/__BRAND__/g, esc(brand));
  }
  resource(pathname) {
    if (pathname === '/modern/version.json') return { body: JSON.stringify({ version: this.version() }), type: 'application/json; charset=utf-8', cache: 'no-store' };
    if (pathname === '/modern/sw.js') {
      const version = this.version();
      return { body: fs.readFileSync(path.join(this.root, 'sw.js'), 'utf8').replace('__VERSION__', version), type: 'text/javascript; charset=utf-8' };
    }
    if (pathname === '/modern/languages.json') return { body: JSON.stringify(this.languageList()), type: 'application/json; charset=utf-8' };
    const dict = /^\/modern\/lang\/([a-z0-9-]+)\.json$/.exec(pathname);
    if (dict) {
      const all = this.dictionaries(), value = all.get(dict[1]);
      if (!value) return null;
      const ids = Object.keys(all.get('en').text);
      return { body: JSON.stringify({ ...value, text: Object.fromEntries(ids.filter(id => id in value.text).map(id => [id, value.text[id]])) }), type: 'application/json; charset=utf-8' };
    }
    const errors = /^\/modern\/errors\/([a-z0-9-]+)\.json$/.exec(pathname);
    if (errors) {
      const all = this.dictionaries(), value = all.get(errors[1]);
      if (!value) return null;
      const ids = new Set(Object.keys(all.get('en').text));
      return { body: JSON.stringify({ text: Object.fromEntries(Object.entries(value.text).filter(([id]) => !ids.has(id))) }), type: 'application/json; charset=utf-8' };
    }
    const file = /^\/modern\/assets\/(app\.js(?:\.map)?|catalog-worker\.js(?:\.map)?|style\.css)$/.exec(pathname);
    if (file) return { file: path.join(this.root, 'dist', file[1]), type: file[1].endsWith('.css') ? 'text/css; charset=utf-8' : file[1].endsWith('.map') ? 'application/json' : 'text/javascript; charset=utf-8' };
    if (pathname === '/modern/legacy-switch.js') return { file: path.join(this.root, 'legacy-switch.js'), type: 'text/javascript; charset=utf-8' };
    return null;
  }
}
module.exports = { Modern, frontend };
