import { createEffect } from 'solid-js';
import { button, el, icon, live, notice, notifyError } from './dom';
import { t } from './i18n';
import type { Context } from './context';
import type { Item } from './types';
function stateButton(action: string, selected: () => boolean, busy: () => boolean, offLabel: string, onLabel: string, offIcon: string, onIcon: string, run: () => unknown, look = 'round') {
  const b = button(offLabel, run, undefined, look + ' state-button');
  const glyph = icon(offIcon), label = live(() => t(selected() ? onLabel : offLabel)); b.replaceChildren(glyph, label); b.dataset.action = action;
  let restoreFocus = false;
  createEffect(() => { const on = selected(), waiting = busy(); if (waiting && document.activeElement === b) restoreFocus = true; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-busy', String(waiting)); b.classList.toggle('is-selected', on); b.classList.toggle('is-pending', waiting); b.disabled = waiting; if (!waiting && restoreFocus) { if (document.activeElement === document.body && b.isConnected) b.focus({ preventScroll: true }); restoreFocus = false; } const path = icon(on ? onIcon : offIcon); glyph.replaceChildren(...Array.from(path.childNodes)); });
  return b;
}
export function listButton(ctx: Context, item: Item) {
  const field = item.t === 'live' || item.t === 'radio' ? 'favs' : 'list';
  return stateButton(field, () => ctx.personal.has(field, item.k), () => ctx.personal.busy(`list:${field}:${item.k}`), field === 'favs' ? 'favourites.add' : 'list.add', field === 'favs' ? 'favourites.remove' : 'list.remove', field === 'favs' ? 'heart' : 'list', field === 'favs' ? 'heart' : 'check', async () => { const on = await ctx.personal.toggle(field, item.k); notice(on ? 'list.added' : 'list.removed'); });
}
export function ratingButton(ctx: Context, item: Item, value: 1 | -1) {
  return stateButton(value === 1 ? 'like' : 'dislike', () => ctx.personal.rating(item.k) === value, () => ctx.personal.busy(`rating:${item.k}`), value === 1 ? 'rating.like' : 'rating.dislike', value === 1 ? 'rating.liked' : 'rating.disliked', value === 1 ? 'thumbup' : 'thumbdown', value === 1 ? 'thumbup' : 'thumbdown', async () => { await ctx.personal.rate(item.k, value); });
}
export function seenButton(ctx: Context, item: Item) {
  const b = stateButton('seen', () => ctx.personal.seen(item), () => ctx.personal.busy(`seen:${item.k}`), 'seen.mark', 'seen.active', 'eye', 'eye', async () => { const on = await ctx.personal.markSeen(item); notice(on ? 'seen.saved' : 'seen.removed'); });
  createEffect(() => b.setAttribute('title', t(ctx.personal.seen(item) ? 'seen.undo' : 'seen.mark'))); return b;
}
// A season: episodes() are the season shown, id() names it (a different season is a different action).
export function seasonSeenButton(ctx: Context, episodes: () => Item[], id: () => string) {
  const b = stateButton('seasonSeen', () => ctx.personal.allSeen(episodes()), () => ctx.personal.busy(id()), 'season.seen.mark', 'season.seen.active', 'eye', 'check', async () => { const on = await ctx.personal.markAllSeen(id(), episodes()); notice(on ? 'season.seen.saved' : 'season.seen.removed'); }, 'season-seen');
  createEffect(() => { b.setAttribute('title', t(ctx.personal.allSeen(episodes()) ? 'season.seen.undo' : 'season.seen.mark')); b.hidden = !episodes().length; }); return b;
}
// On an episode's picture: only an icon, its words for assistive technology and the tooltip.
export function episodeSeenButton(ctx: Context, ep: Item) {
  const b = el('button', { type: 'button', class: 'episode-seen', 'data-action': 'episodeSeen', onclick: () => { ctx.personal.markSeen(ep).catch(notifyError); } });
  const glyph = icon('eye'), label = el('span', { class: 'sr-only' }); b.append(glyph, label);
  createEffect(() => {
    const on = ctx.personal.seen(ep), waiting = ctx.personal.busy(`seen:${ep.k}`), words = t(on ? 'episode.seen.undo' : 'episode.seen.mark');
    label.textContent = words; b.title = words; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-busy', String(waiting)); b.classList.toggle('is-selected', on); b.classList.toggle('is-pending', waiting);
    glyph.replaceChildren(...Array.from(icon(on ? 'check' : 'eye').childNodes));
  });
  return b;
}
// The occasional actions sit in a title's menu, so they keep their words.
export function queueButton(ctx: Context, item: Item) { return stateButton('queue', () => ctx.personal.queued(item.k), () => ctx.personal.busy(`queue:${item.k}`), 'queue.add', 'queue.remove', 'series', 'check', () => ctx.personal.queue(item), 'block'); }
export function followButton(ctx: Context, item: Item) { return stateButton('follow', () => ctx.personal.followed(item.k), () => ctx.personal.busy(`follow:${item.k}`), 'followSeries', 'series.unfollow', 'star', 'check', () => ctx.personal.follow(item.k), 'block'); }
