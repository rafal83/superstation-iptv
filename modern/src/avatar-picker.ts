// Choosing a profile's picture: one of the drawings (the same as Legacy's), or a photo from this device.
import { api, ApiError } from './api';
import { avatarSource } from './avatar';
import { el, icon, modal, notifyError, tr } from './dom';
import { t } from './i18n';
import { isTelevision } from './platform';
import type { Profile } from './types';
type Categories = { count: number; categories: { name: string; from: number; to: number }[] };
const CATEGORY_IDS: Record<string, string> = { 'Animals': 'avatar.category.animals', 'Birds & Sea': 'avatar.category.sea', 'Fantasy': 'avatar.category.fantasy', 'Food': 'avatar.category.food', 'Space & Nature': 'avatar.category.nature', 'Movie Night': 'avatar.category.movies', 'Patterns': 'avatar.category.patterns' };
/** A photo as a square JPEG data URL of size × size, cropped to its middle (what /api/me/avatar takes, under 400 kB). */
export function squareImage(file: File, size = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const side = Math.min(img.naturalWidth, img.naturalHeight); if (!side) { reject(new Error('empty')); return; }
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
      const pen = canvas.getContext('2d'); if (!pen) { reject(new Error('canvas')); return; }
      pen.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      let quality = .88, data = canvas.toDataURL('image/jpeg', quality);
      while (data.length > 500e3 && quality > .4) { quality -= .12; data = canvas.toDataURL('image/jpeg', quality); }
      resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
    img.src = url;
  });
}
/** Resolves to the updated profile, or undefined when nothing was chosen. */
export async function pickAvatar(current: Profile['avatar']): Promise<Profile | undefined> {
  const list = await api<Categories>('/api/avatar-art');
  let chosen: Profile | undefined;
  await modal('avatar.choose', (body, close) => {
    body.closest('dialog')?.classList.add('avatar-dialog');
    const save = async (request: Promise<Profile>) => { try { chosen = await request; close(); } catch (e) { notifyError(e); } };
    // A photo needs a file picker: not on a TV.
    if (!isTelevision()) {
      const file = el('input', { type: 'file', accept: 'image/*', class: 'sr-only', tabindex: '-1' });
      file.addEventListener('change', async () => {
        const f = file.files?.[0]; if (!f) return;
        try { const image = await squareImage(f); await save(api<Profile>('/api/me/avatar', { image }, 'PUT')); }
        catch (e) { notifyError(e instanceof ApiError ? e : new Error(t('avatar.unreadable'))); }
      });
      body.append(el('div', { class: 'avatar-upload' }, el('button', { type: 'button', class: 'button', onclick: () => file.click() }, icon('user'), tr('avatar.photo')), file));
    }
    for (const c of list.categories) {
      const grid = el('div', { class: 'avatar-grid' });
      for (let n = c.from; n <= c.to; n++) {
        const on = current === n;
        grid.append(el('button', { type: 'button', class: 'avatar-choice' + (on ? ' is-selected' : ''), 'aria-pressed': String(on), 'aria-label': `${t(CATEGORY_IDS[c.name] || c.name)} ${n - c.from + 1}`, onclick: () => save(api<Profile>('/api/me', { avatar: n }, 'PUT')) },
          el('img', { src: avatarSource(n), alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' })));
      }
      body.append(el('h3', { class: 'avatar-category', content: CATEGORY_IDS[c.name] ? t(CATEGORY_IDS[c.name]) : c.name }), grid);
    }
    // The current one is where the remote starts.
    requestAnimationFrame(() => body.querySelector<HTMLElement>('.avatar-choice.is-selected')?.focus({ preventScroll: false }));
  });
  return chosen;
}
