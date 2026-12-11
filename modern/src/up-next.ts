import type { Context } from './context';
import type { Item } from './types';
/** The episode after this one, in the order of its series. Nothing after the last, nor for one that is no longer listed. */
export function episodeAfter(episodes: Item[], k: string): Item | undefined { const index = episodes.findIndex(e => e.k === k); return index < 0 ? undefined : episodes[index + 1]; }
/** What plays after an item: what the viewer queued, else the next episode. */
export async function upNext(ctx: Context, item: Item): Promise<Item | undefined> {
  const queued = (ctx.personal.read().queue || []).find((q: Item) => q.k !== item.k && q.k !== item.sk);
  if (queued) return ctx.catalog.detail(queued.k);
  if (!item.sk) return undefined;
  const show = await ctx.catalog.detail(item.sk, undefined, item.s), next = episodeAfter(show.episodes || [], item.k);
  return next && { ...next, bd: next.bd || show.bd };
}
