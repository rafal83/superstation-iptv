import { createEffect } from 'solid-js';
import { el, icon, live } from './dom';
import { duration, number, t } from './i18n';
import type { Item } from './types';
import { isLive } from './programmes';
export function mediaFacts(item: Item) {
  const row = el('div', { class: 'media-facts' });
  if (isLive(item)) { row.append(live(() => t('live'))); return row; }
  if (item.y) row.append(live(() => number(item.y!, { useGrouping: false })));
  if (item.r) {
    const rating = el('span', { class: 'media-rating' }, icon('star'), live(() => number(item.r!)));
    createEffect(() => rating.setAttribute('aria-label', t('rating', { n: number(item.r!), max: number(10) })));
    row.append(rating);
  }
  if (item.d) row.append(live(() => duration(item.d!)));
  return row;
}
