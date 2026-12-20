import { createSignal } from 'solid-js';
import { el, button, modal, tr, icon } from './dom';
import { isApple, isTelevision, isTouch } from './platform';

// ---- Install as an app: the browser's own offer (Chrome, Edge, Android), or the steps on an iPhone or iPad.
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<unknown> };
let offer: InstallEvent | null = null;
const [installable, setInstallable] = createSignal(false);
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallEvent; setInstallable(true); });
  window.addEventListener('appinstalled', () => { offer = null; setInstallable(false); });
}
export function standalone() { try { return matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true; } catch { return false; } }
/** How this device installs the app, if it can and hasn't: 'prompt' (the browser asks) or 'apple' (Share → Add to Home Screen). */
export function installWay(): 'prompt' | 'apple' | null {
  if (standalone() || isTelevision()) return null;
  if (installable()) return 'prompt';
  return isApple() ? 'apple' : null;
}
export async function install() {
  if (offer) { const asked = offer; offer = null; setInstallable(false); await asked.prompt(); return; }
  await modal('install.title', body => body.append(el('ol', { class: 'steps' }, el('li', { text: 'install.appleShare' }), el('li', { text: 'install.appleAdd' }), el('li', { text: 'install.appleDone' }))));
}

// ---- Keyboard and remote shortcuts.
export function shortcutsHelp() {
  const rows: [string, string][] = [
    ['shortcuts.arrows', 'shortcuts.move'], ['shortcuts.ok', 'shortcuts.choose'], ['shortcuts.back', 'shortcuts.goBack'],
    ['shortcuts.space', 'shortcuts.playPause'], ['shortcuts.leftRight', 'shortcuts.seek'], ['shortcuts.channels', 'shortcuts.zap'],
    ['shortcuts.previous', 'shortcuts.previousChannel'], ['shortcuts.digits', 'shortcuts.number'], ['shortcuts.media', 'shortcuts.mediaKeys'],
  ];
  if (!isTelevision() && !isTouch()) rows.push(['shortcuts.p', 'shortcuts.pip']);
  return modal('shortcuts.title', body => {
    const list = el('dl', { class: 'shortcut-list' });
    for (const [keys, action] of rows) list.append(el('dt', {}, el('kbd', { text: keys })), el('dd', { text: action }));
    body.append(list);
  });
}

// ---- A phone as this TV's remote: a QR code to the remote page, and the steps.
export function remoteAddress(origin = location.origin) { return origin + '/modern#/remote'; }
export function phoneRemoteDialog(profileName: string, deviceName: string) {
  return modal('phoneRemote.title', body => {
    const address = remoteAddress();
    body.closest('dialog')?.classList.add('phone-remote-dialog');
    body.append(el('div', { class: 'phone-remote' },
      el('img', { class: 'phone-remote-qr', alt: '', src: '/api/qr?text=' + encodeURIComponent(address), width: 240, height: 240 }),
      el('ol', { class: 'steps' },
        el('li', {}, tr('phoneRemote.scan'), ' ', el('span', { class: 'muted' }, tr('phoneRemote.orOpen', { host: location.host }))),
        el('li', {}, tr('phoneRemote.signIn', { name: profileName })),
        el('li', {}, tr('phoneRemote.control', { device: deviceName })))));
  });
}

// ---- Direct streams on a computer: the browser helper (desktop Chrome, Edge, Opera, Brave or Firefox).
export function directHelperBrowser(userAgent = navigator.userAgent, touch = isTouch(), tv = isTelevision()): 'chromium' | 'firefox' | null {
  if (touch || tv || /Mobile|Android/i.test(userAgent)) return null;
  if (/Firefox\//.test(userAgent)) return 'firefox';
  return /Chrome|Chromium|Edg\//.test(userAgent) ? 'chromium' : null;
}
export function extensionsPage(userAgent = navigator.userAgent) { return /Edg\//.test(userAgent) ? 'edge://extensions' : /OPR\//.test(userAgent) ? 'opera://extensions' : /Brave/.test(userAgent) ? 'brave://extensions' : 'chrome://extensions'; }
export function directHelperOn() { return document.documentElement.hasAttribute('data-iptv-direct'); }
export function directHelperSection(browser: 'chromium' | 'firefox') {
  const section = el('section', { class: 'panel', 'data-section': 'device' }, el('h2', { text: 'direct.title' }));
  if (directHelperOn()) { section.append(el('p', {}, icon('check'), ' ', tr('direct.on'))); return section; }
  section.append(el('p', { class: 'muted', text: 'direct.help' }));
  if (browser === 'chromium') section.append(el('ol', { class: 'steps' },
    el('li', {}, el('a', { class: 'button', href: '/api/direct-helper.zip', download: '' }, icon('download'), tr('direct.download')), ' ', tr('direct.unzip')),
    el('li', {}, tr('direct.developer', { address: extensionsPage() })),
    el('li', { text: 'direct.loadUnpacked' }),
    el('li', { text: 'direct.reload' })));
  else section.append(el('ol', { class: 'steps' },
    el('li', {}, el('a', { class: 'button', href: '/api/direct-helper.zip', download: '' }, icon('download'), tr('direct.download'))),
    el('li', { text: 'direct.firefoxUnzip' }),
    el('li', { text: 'direct.firefoxLoad' }),
    el('li', { text: 'direct.reload' })), el('p', { class: 'muted', text: 'direct.firefoxTemporary' }));
  return section;
}
