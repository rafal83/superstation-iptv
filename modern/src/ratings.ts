import { el } from './dom';
import type { Item, PlatformRating } from './types';

export interface FormattedRating {
  src: string;
  tag: string;
  name: string;
  text: string;
  votes: string;
  tone: string;
}

const NAMES: Record<string, [string, string]> = {
  imdb: ['IMDb', 'IMDb'],
  tomatoes: ['RT', 'Rotten Tomatoes'],
  popcorn: ['Audience', 'Rotten Tomatoes Audience'],
  metacritic: ['MC', 'Metacritic'],
  letterboxd: ['LB', 'Letterboxd'],
  tmdb: ['TMDB', 'TMDB'],
  trakt: ['Trakt', 'Trakt'],
  rogerebert: ['Ebert', 'Roger Ebert'],
  myanimelist: ['MAL', 'MyAnimeList'],
};

/** Compact human-readable vote count (e.g. 412000 → "412K", 1250000 → "1.3M"). */
export function formatVotes(votes?: number): string {
  if (!votes || !Number.isFinite(votes) || votes <= 0) return '';
  if (votes >= 1_000_000) return `${(votes / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (votes >= 10_000) return `${Math.round(votes / 1000)}K`;
  if (votes >= 1_000) return `${(votes / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(votes));
}

/** Format a single platform rating into badge tag, score text, tone class and compact votes. */
export function formatRating(r: PlatformRating): FormattedRating | null {
  if (!r || typeof r.value !== 'number' || !Number.isFinite(r.value) || r.value < 0) return null;
  const src = String(r.src || '').toLowerCase();
  const [defaultTag, defaultName] = NAMES[src] || [r.label || src.toUpperCase(), r.label || src];
  const name = r.label || defaultName;
  let text = String(r.value);
  let tone = src || 'default';

  if (src === 'imdb' || src === 'tmdb' || src === 'myanimelist') {
    text = r.value.toFixed(1);
  } else if (src === 'letterboxd') {
    text = r.value.toFixed(1);
  } else if (src === 'rogerebert') {
    text = `${Number(r.value.toFixed(1))}/4`;
  } else if (src === 'tomatoes') {
    text = `${Math.round(r.value)}%`;
    tone = r.value >= 60 ? 'rt-fresh' : 'rt-rotten';
  } else if (src === 'popcorn' || src === 'trakt') {
    text = `${Math.round(r.value)}%`;
  } else if (src === 'metacritic') {
    const score = Math.round(r.value);
    text = String(score);
    tone = score >= 61 ? 'mc-good' : score >= 40 ? 'mc-mixed' : 'mc-bad';
  }

  return { src, tag: defaultTag, name, text, votes: formatVotes(r.votes), tone };
}

/** Immediate compact ratings already carried on catalogue items (IMDb ×10 and Rotten Tomatoes %). */
export function compactRatingsFromItem(item: Item): PlatformRating[] {
  const list: PlatformRating[] = [];
  if (typeof item.ri === 'number' && item.ri > 0) list.push({ src: 'imdb', value: item.ri / 10 });
  if (typeof item.rtm === 'number' && item.rtm >= 0) list.push({ src: 'tomatoes', value: item.rtm });
  return list;
}

export interface RatingPillsOptions {
  /** Allow opening external rating URLs (disabled on TV remotes and kids profiles). */
  interactive?: boolean;
  /** Show compact vote counts next to scores (detail screen). */
  showVotes?: boolean;
  /** Tighter presentation for hero banners. */
  compact?: boolean;
}

/** Render a clean horizontal row of multi-platform rating pills. */
export function renderRatingPills(ratings: PlatformRating[], options: RatingPillsOptions = {}): HTMLElement[] {
  const { interactive = false, showVotes = false } = options;
  const nodes: HTMLElement[] = [];
  for (const raw of ratings) {
    const f = formatRating(raw);
    if (!f) continue;
    const safeUrl = interactive && typeof raw.url === 'string' && /^https?:\/\//i.test(raw.url) ? raw.url : '';
    const title = f.votes ? `${f.name} · ${f.text} (${f.votes})` : `${f.name} · ${f.text}`;
    const children: HTMLElement[] = [
      el('span', { class: `rating-src is-${f.tone}`, content: f.tag }),
      el('span', { class: 'rating-val', content: f.text }),
    ];
    if (showVotes && f.votes) children.push(el('span', { class: 'rating-votes', content: f.votes }));
    const pill = safeUrl
      ? el('a', { class: `rating-pill is-${f.tone} is-link`, href: safeUrl, target: '_blank', rel: 'noopener noreferrer', title, 'aria-label': title }, ...children)
      : el('span', { class: `rating-pill is-${f.tone}`, title, 'aria-label': title }, ...children);
    nodes.push(pill);
  }
  return nodes;
}
