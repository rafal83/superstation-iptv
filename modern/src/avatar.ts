import { el, icon } from './dom';
import type { Profile } from './types';
/** The picture a profile chose: its photo ("img:<id>:<version>"), one of the drawings (a number), or its initial. */
export function avatarSource(value: Profile['avatar']): string {
  if (typeof value === 'string' && value.startsWith('img:')) { const [, id, version] = value.split(':'); return id ? `/api/avatar/${encodeURIComponent(id)}?v=${encodeURIComponent(version || '')}` : ''; }
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 0 ? `/api/avatar-art/${n}.svg` : '';
}
export function avatar(p: Pick<Profile, 'name' | 'avatar' | 'guest'>, cls = '') {
  const node = el('span', { class: `avatar ${cls}`.trim(), 'aria-hidden': 'true' });
  if (p.guest || p.avatar === 'guest') { node.classList.add('guest'); node.append(icon('user')); return node; }
  const src = avatarSource(p.avatar), initial = () => { node.classList.remove('picture'); node.replaceChildren(String(p.name || '?').slice(0, 1)); };
  if (!src) { initial(); return node; }
  const img = el('img', { src, alt: '', decoding: 'async', draggable: 'false' }); img.addEventListener('error', initial, { once: true });
  node.classList.add('picture'); node.append(img); return node;
}
