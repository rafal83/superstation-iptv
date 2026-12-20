import { createEffect, createRoot, createSignal, getOwner, onCleanup, runWithOwner } from 'solid-js';
import { api, key, cookie, setCookie } from './api';
import { el, button, link, tr, live, field, select, modal, confirm, prompt, notice, notifyError, icon } from './dom';
import { t, plural, locale, date, clock, duration, number, changeLanguage, languages, onLanguage, message } from './i18n';
import { virtualList, image, picture } from './virtual';
import type { Context } from './context';
import type { Item, PlatformRating, RecordData } from './types';
import { adminScreen } from './settings';
import { multiview, downloads, sports, saveDownload } from './extras';
import { mediaFacts } from './media-facts';
import { compactRatingsFromItem, renderRatingPills } from './ratings';
import { isTelevision } from './platform';
import { listButton, ratingButton, queueButton, followButton, seenButton, seasonSeenButton, episodeSeenButton } from './personal-actions';
import { excludedKeys, isSeen } from '../shared/seen';
import { isLive, programmeFeed, programmeInfo } from './programmes';
import { featuredCarousel } from './featured-carousel';
import { asksWhoIsWatching, setAskWhoIsWatching } from './who';
import { heroPreview } from './hero-preview';
import { guideScreen } from './guide';
import { openTrailer } from './trailer-player';
import { titleArt } from './artwork';
import { readBrowseState, writeBrowseState } from './browse-state';
import { homeRows, isAutomatic, newEpisodeKeys, rowName } from './home-list';
import { names, once, peopleGrid, peopleHits, person, worksOf, type Person, type SearchExtra } from './people';
import { editHomeRow, homeRowsLink, homeRowsScreen, rowQuery } from './home-rows';
import { collectionKeys, readCollection, writeCollection } from './collections';
export function heading(id: string, extra?: HTMLElement) { return el('header', { class: 'page-heading' }, el('div', {}, el('h1', { text: id })), extra); }
function empty() { return el('div', { class: 'empty' }, el('h2', { text: 'empty' }), el('p', { text: 'empty.help' })); }
function row(ctx: Context, target: HTMLElement, id: string, items: Item[], title: () => string, badge?: (item: Item) => string) {
  if (!items.length) return;
  const heading = live(title, 'h2'); heading.id = 'row-' + id;
  const section = el('section', { class: 'media-row', 'aria-labelledby': heading.id });
  const list = virtualList({ id, total: items.length, horizontal: true, slice: async (start, length) => items.slice(start, start + length), open: ctx.open, progress: ctx.data.progress, wide: true, channel: items[0].t === 'live' || items[0].t === 'radio', badge });
  const move = (direction: number) => list.page(direction);
  section.append(el('header', { class: 'row-heading' }, heading, el('div', { class: 'row-paging' }, button('previous', () => move(-1), 'back', 'icon-button'), button('next', () => move(1), 'next', 'icon-button'))), list); target.append(section);
}
export async function home(ctx: Context, view: HTMLElement) {
  const data = ctx.personal.read(), exclude = excludedKeys(data), excluded = new Set(exclude);
  const lists = homeRows(data);
  const [movies, shows, channels, lines, recs, resumed] = await Promise.all([
    ctx.catalog.query({ type: 'movie', limit: 6, sort: 'rating', exclude }), ctx.catalog.query({ type: 'show', limit: 6, exclude }), ctx.catalog.query({ type: 'live', limit: 1 }),
    Promise.all(lists.map(list => isAutomatic(list) ? undefined : rowQuery(ctx, list, exclude, 60))),
    api('/api/recs', undefined, 'GET', ctx.signal).catch(() => ({ top: [], rows: [] })),
    ctx.catalog.get(Object.entries(data.progress || {}).filter(([k, p]: any) => p.p > 30 && p.d > p.p + 30 && !p.w && !isSeen(data, { k }) && !(p.sk && data.seen?.[p.sk] === true)).sort((a: any, b: any) => b[1].at - a[1].at).slice(0, 40).map(([k]) => k))]);
  const fresh = lists.some(list => list.id === 'newEpisodes') ? (await ctx.catalog.get(newEpisodeKeys(data).slice(0, 40))).filter(it => !(data.hidden || []).includes(it.k)) : [];
  const automatic: Record<string, Item[]> = { continueWatching: resumed, newEpisodes: fresh };
  const top = await ctx.catalog.get((recs.top || []).map((x: any) => typeof x === 'string' ? x : x.k).filter((k: string) => k && !excluded.has(k)));
  ctx.mount(() => {
    view.replaceChildren();
    const featured = top[0] || movies.items.find(i => i.bd) || shows.items.find(i => i.bd) || movies.items[0] || shows.items[0];
    if (featured) {
      const candidates = [featured];
      for (let i = 0; i < 6; i++) for (const item of [shows.items[i], top[i], movies.items[i]]) if (item && !candidates.some(x => x.k === item.k)) candidates.push(item);
      view.append(featuredCarousel(ctx, candidates.slice(0, 6)));
    } else view.append(heading('home'));
    const rows = el('div', { class: 'home-rows' }); view.append(rows);
    lists.forEach((list, i) => row(ctx, rows, list.id, lines[i]?.items || automatic[list.id] || top, () => rowName(list, t), list.id === 'newEpisodes' ? it => plural('episodes.new', data.newEps?.[it.k]?.n || 0) : undefined));
    if (!featured && !channels.items.length) { view.append(empty()); if (ctx.me.admin) view.append(link('providers.add', '#/admin/providers', 'list', 'button primary')); }
    else view.append(homeRowsLink());
  });
}
export function browse(ctx: Context, view: HTMLElement, kind: string, params: URLSearchParams) {
  const collection = readCollection(ctx.me.id, params);
  const type = kind === 'mine' ? collection.source === 'channels' ? 'live' : collection.type : ({ movies: 'movie', series: 'show', live: 'live', radio: 'radio' } as Record<string, string>)[kind];
  const statePage = kind === 'mine' ? `mine.${collection.source}.${type}` : kind === 'search' ? 'find' : kind;
  const saved = readBrowseState(ctx.me.id, statePage, kind === 'search' ? 'match' : 'new');
  const search = el('input', { class: 'input search-input', type: 'search', label: 'search', placeholder: 'search.placeholder', value: params.has('q') ? params.get('q') || '' : saved.search, autocomplete: 'off' });
  const clearSearch = button('search.clear', () => { search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); search.focus(); }, 'close', 'icon-button search-clear'); clearSearch.hidden = !search.value;
  search.addEventListener('input', () => { clearSearch.hidden = !search.value; });
  const tools = el('div', { class: 'filters catalog-filters' + (kind === 'live' ? ' has-favourites' : '') + (['movies', 'series', 'live'].includes(kind) ? ' for-home' : '') }, el('div', { class: 'search-field' }, search, clearSearch)), people = el('div', { class: 'people-hits', hidden: true }), host = el('div'); view.append(heading(kind), tools, people, host);
  if (kind === 'mine') {
    writeCollection(ctx.me.id, collection);
    const choose = (source = collection.source, media = collection.type) => { writeCollection(ctx.me.id, { source, type: media }); ctx.go(`mine?collection=${source}&type=${media}`); };
    const choices = el('div', { class: 'collection-choices', role: 'group', label: 'mine' });
    for (const source of ['saved', 'liked', 'channels'] as const) { const b = button('collection.' + source, () => choose(source), source === 'liked' ? 'thumbup' : source === 'channels' ? 'heart' : 'list', 'tab' + (source === collection.source ? ' active' : '')); b.setAttribute('aria-pressed', String(source === collection.source)); choices.append(b); }
    const controls = el('div', { class: 'collection-controls' }, choices);
    if (collection.source !== 'channels') controls.append(select('collection.type', [{ value: 'movie', label: 'movies' }, { value: 'show', label: 'series' }], collection.type, value => choose(collection.source, value as 'movie' | 'show')));
    view.insertBefore(controls, tools);
  }
  let group = saved.group, sort = saved.sort, favourites = kind === 'live' && saved.favourites === true, ticket = 0, timeout: ReturnType<typeof setTimeout>, disposeList: (() => void) | undefined;
  let latestLoad: Promise<void> | undefined;
  const groups = select('category', [{ value: '', label: 'allCategories' }], '', value => { group = value; return load(); }); tools.append(groups);
  tools.append(select('sort', [...(kind === 'search' ? [{ value: 'match', label: 'sort.match' }] : []), { value: 'new', label: 'sort.new' }, ...(type === 'movie' || type === 'show' ? [{ value: 'year', label: 'sort.year' }] : []), { value: 'az', label: 'sort.az' }, { value: 'rating', label: 'sort.rating' }], sort, v => { sort = v; return load(); }));
  const onlyFavourites = kind === 'live' ? button('catalog.favourites', () => { favourites = !favourites; return load(); }, 'heart', 'catalog-favourites') : undefined;
  if (onlyFavourites) tools.append(onlyFavourites);
  if (['movies', 'series', 'live'].includes(kind)) tools.append(button('homeRows.addThis', () => editHomeRow(ctx, { t: type, g: group, sort, mine: favourites || undefined }), 'home', 'catalog-to-home'));
  // Names on the page are searched here; who is in a title and its other names are known by the server.
  let extra: { text: string; also: string[] } | undefined, asking: AbortController | undefined, wordsTimer: ReturnType<typeof setTimeout>;
  const askPeople = () => {
    asking?.abort(); clearTimeout(wordsTimer); const text = search.value.trim();
    if (extra?.text === text) return; extra = undefined;
    if (text.length < 3) { people.hidden = true; people.replaceChildren(); return; }
    wordsTimer = setTimeout(() => {
      const request = asking = new AbortController();
      void api<SearchExtra>(`/api/search/extra?q=${key(text)}`, undefined, 'GET', request.signal).then(found => ctx.mount(() => {
        if (request.signal.aborted || search.value.trim() !== text) return;
        const held = people.contains(document.activeElement);
        people.replaceChildren(...peopleHits(ctx, found.people)); people.hidden = !found.people.length; if (held) search.focus();
        // A full name asks for that person's titles; a single word mostly asks for a title.
        const named = /\s/.test(text) ? found.people.slice(0, 1) : [];
        extra = { text, also: [...found.aka, ...named.flatMap(worksOf), ...found.akaMore] };
        if (extra.also.length) return void load().catch(notifyError);
      })).catch(error => { if (error?.name !== 'AbortError') { people.hidden = true; people.replaceChildren(); } });
    }, 180);
  };
  function load(): Promise<void> { const job = loadResult(); latestLoad = job; return job; }
  async function loadResult(): Promise<void> {
    writeBrowseState(ctx.me.id, statePage, { group, sort, search: search.value, favourites });
    onlyFavourites?.setAttribute('aria-pressed', String(favourites)); onlyFavourites?.classList.toggle('is-selected', favourites);
    const data = ctx.personal.read();
    const current = ++ticket, query = { type, search: search.value, group, sort, keys: kind === 'mine' ? collectionKeys(data, collection.source) : favourites ? data.favs || [] : undefined, also: extra?.text === search.value.trim() ? extra.also : undefined };
    const result = await ctx.catalog.query({ ...query, limit: 1 }); const { createRoot } = await import('solid-js'); if (current !== ticket) { if (!ctx.signal.aborted) await latestLoad; return; }
    ctx.mount(() => {
      if (groups.options.length === 1) for (const g of result.groups) groups.append(el('option', { value: g, content: g }));
      groups.value = group;
      const selected = document.activeElement as HTMLElement; const focus = host.contains(selected) ? Number(selected.dataset.index) : -1;
      disposeList?.(); host.replaceChildren();
      if (!result.total) { host.append(favourites && !data.favs?.length ? el('div', { class: 'empty' }, el('h2', { text: 'guide.noFavourites' }), el('p', { text: 'guide.favouritesHelp' })) : empty()); return; }
      // Each replacement owns its own virtual viewport and releases its listeners and effects.
      disposeList = createRoot(dispose => { const list = virtualList({ id: kind, total: result.total, slice: (offset, limit) => ctx.catalog.query({ ...query, offset, limit }).then(r => r.items), open: ctx.open, progress: ctx.data.progress, channel: type === 'live' || type === 'radio' }); host.append(live(() => result.close ? t('search.close', { text: query.search.trim() }) : plural('catalog.count', result.total)), list); if (focus >= 0) list.jump(focus); return dispose; });
    });
  }
  if (kind === 'search') { search.addEventListener('input', askPeople); askPeople(); onCleanup(() => { asking?.abort(); clearTimeout(wordsTimer); }); }
  search.addEventListener('input', () => { clearTimeout(timeout); timeout = setTimeout(() => { void load().catch(notifyError); }, 180); });
  if (kind === 'mine' || kind === 'live') { const signatureOf = (data: RecordData) => JSON.stringify(kind === 'mine' ? collectionKeys(data, collection.source) : data.favs); let signature = signatureOf(ctx.personal.read()); createEffect(() => { const next = signatureOf(ctx.personal.read()); if (next !== signature) { signature = next; if (kind === 'mine' || favourites) void load().catch(notifyError); } }); }
  const off = ctx.catalog.onLoad(() => { void load().catch(notifyError); }); const offLang = onLanguage(() => { void load().catch(notifyError); });
  onCleanup(() => { ticket++; clearTimeout(timeout); disposeList?.(); off(); offLang(); });
  return load();
}
/** A title's sections below its banner. One is shown at a time, so a long series never buries what comes after it. */
function sections(view: HTMLElement) {
  const tabs = el('div', { class: 'detail-tabs', role: 'tablist' }), host = el('div', { class: 'detail-sections' }), all: { tab: HTMLElement; panel: HTMLElement }[] = [];
  view.append(tabs, host);
  const select = (panel: HTMLElement) => { for (const x of all) { const on = x.panel === panel; x.panel.hidden = !on; x.tab.classList.toggle('active', on); x.tab.setAttribute('aria-selected', String(on)); } };
  return {
    select,
    add(id: string, ...children: HTMLElement[]) {
      const panel = el('section', { class: 'detail-section', role: 'tabpanel', id: 'section-' + id, 'aria-labelledby': 'tab-' + id }, ...children);
      const tab = el('button', { type: 'button', class: 'detail-tab', role: 'tab', id: 'tab-' + id, 'aria-controls': panel.id, text: id, onclick: () => select(panel) });
      all.push({ tab, panel }); tabs.append(tab); host.append(panel); if (all.length === 1) select(panel); else select(all.find(x => !x.panel.hidden)!.panel);
      return panel;
    },
    remove(panel: HTMLElement) {
      const x = all.find(x => x.panel === panel); if (!x) return;
      const focused = document.activeElement === x.tab, shown = !panel.hidden; all.splice(all.indexOf(x), 1); x.tab.remove(); panel.remove();
      if (shown && all[0]) select(all[0].panel); if (focused) all[0]?.tab.focus({ preventScroll: true });
    },
  };
}
export async function title(ctx: Context, view: HTMLElement, id: string, autoplay = false) {
  const item = await ctx.catalog.detail(id, ctx.signal);
  ctx.mount(() => {
    view.replaceChildren(); const owner = getOwner(), film = item.t === 'movie' || item.t === 'show';
    const titleText = el('h1'), setTitle = titleArt(titleText, item), plot = el('p', { class: 'detail-plot', content: item.plot || '' }), fullPlot = el('p', { content: item.plot || '' }); setTitle(item.localizedTitle || item.n);
    let facts = mediaFacts(item, true);
    const ratingsBar = el('div', { class: 'detail-ratings', hidden: true });
    const applyRatings = (list: PlatformRating[]) => {
      const pills = renderRatingPills(list, { interactive: !ctx.me.kids && !isTelevision(), showVotes: true });
      ratingsBar.replaceChildren(...pills);
      ratingsBar.hidden = !pills.length;
    };
    if (film) {
      applyRatings(compactRatingsFromItem(item));
      if (ctx.settings.mdblist) {
        void api<{ ratings?: PlatformRating[] }>(`/api/title/${key(item.k)}/ratings`, undefined, 'GET', ctx.signal)
          .then(data => ctx.mount(() => { if (data?.ratings?.length) applyRatings(data.ratings); }))
          .catch(() => {});
      }
    }
    const art = el('div', { class: 'detail-art' + (isLive(item) ? ' channel-art' : '') }); const artwork = image(item.bd || item.i || '', 1280); if (artwork) art.style.backgroundImage = `url(${JSON.stringify(artwork)})`;
    const body = el('div', { class: 'detail-body' }, titleText, facts, ratingsBar, plot);
    const detail = el('section', { class: 'detail' }, art, el('div', { class: 'detail-shade' }), el('header', { class: 'detail-header' }, button('back', () => history.back(), 'back', 'round')), body);
    view.append(detail);
    // A series plays its first episode not seen yet; marking episodes or a season as seen moves it on.
    const nextUp = () => item.t === 'show' ? item.episodes?.find(e => !isSeen(ctx.data, e)) || item.episodes?.[0] : item;
    const first = nextUp();
    let promoted = false;
    const watch = () => { const next = nextUp(); if (!next) return; promoted = true; if (ctx.player.previewing && ctx.player.item?.k === next.k) ctx.player.promote(); else return ctx.player.play(next); };
    const started = !!(first && ctx.data.progress?.[first.k]?.p);
    const play = first ? button(isLive(first) ? 'watchLive' : started ? 'resume' : 'play', watch, 'play', 'primary') : null;
    // Opened from the TV's home screen ("Continue watching"): it plays at once, and Back comes to this page.
    if (autoplay && first) { history.replaceState(null, '', '#/title/' + encodeURIComponent(id)); void Promise.resolve(watch()).catch(notifyError); }
    if (play && first && item.t === 'show' && first.s && first.e) play.lastElementChild!.replaceWith(live(() => { const next = nextUp() || first, going = !!ctx.data.progress?.[next.k]?.p; return next.s && next.e ? t(going ? 'episode.resume' : 'episode.play', { s: number(next.s), n: number(next.e) }) : t(going ? 'resume' : 'play'); }));
    // Providers often omit the trailer; the server may still find one, which the background preview looks up.
    const trailer = button('trailer', () => openTrailer(ctx, item), 'clip', 'round'); trailer.hidden = !item.tr;
    // What is used now and then waits one step away, with its words, so the banner keeps a single row.
    const options = () => modal('title.options', (box, close) => {
      box.classList.add('option-list');
      if (item.t === 'show') box.append(followButton(ctx, item));
      const first = nextUp();
      if (first) box.append(queueButton(ctx, first), button('watchParty', async () => { const party = await api('/api/party', { k: first.k, n: first.n, t: first.t, i: first.i }); close(); ctx.go(`party/${party.id}`); }, 'chat', 'block'));
      if (first && !isLive(first) && ctx.settings.allowDownloads) box.append(link('download', `/api/download/${key(first.k)}`, 'download', 'button block'), button('download.offline', () => { close(); return saveDownload(first); }, 'download', 'block'));
    });
    body.append(el('div', { class: 'actions' }, play, trailer, listButton(ctx, item), ratingButton(ctx, item, 1), ratingButton(ctx, item, -1),
      film ? seenButton(ctx, item) : null,
      isLive(item) ? button('recordNow', () => api('/api/dvr/now', { k: item.k }).then(() => notice('recording.scheduled')), 'record', 'round') : null,
      first || item.t === 'show' ? button('title.options', options, 'dots', 'round') : null));
    if (isLive(item)) { const feed = programmeFeed(ctx.signal); feed.watch([item]); body.insertBefore(programmeInfo(item, () => feed.current(item)), plot); }
    if (item.t === 'live') {
      const start = () => { if (!item.lk && !promoted && !document.hidden && !ctx.signal.aborted && (!ctx.player.item || ctx.player.previewing)) void ctx.player.play(item, { preview: true, host: art }); };
      const timer = setTimeout(start, 450);
      const visibility = () => { if (ctx.player.previewing && ctx.player.item?.k === item.k && document.hidden) void ctx.player.stop(); else if (!document.hidden) start(); };
      document.addEventListener('visibilitychange', visibility);
      onCleanup(() => { clearTimeout(timer); document.removeEventListener('visibilitychange', visibility); if (ctx.player.previewing && ctx.player.item?.k === item.k) void ctx.player.stop(); });
    } else if (film) heroPreview(ctx, detail, item, () => { trailer.hidden = false; });
    let updateEpisodes: ((items: Item[]) => void) | undefined, selectedSeason: number | undefined;
    if (film) {
      const parts = sections(view);
      if (item.t === 'show' && item.episodes?.length) {
        const eps = item.episodes, seasons = [...new Set(eps.map(e => e.s || 1))], episodes = el('div', { class: 'episodes' });
        // Each drawing owns its effects (seen state, progress): the next one disposes them.
        let disposeDraw: (() => void) | undefined; onCleanup(() => disposeDraw?.());
        const draw = (s: number) => { disposeDraw?.(); episodes.replaceChildren(); createRoot(dispose => { disposeDraw = dispose; for (const ep of eps.filter(e => (e.s || 1) === s)) {
          // TMDB's still first: providers delete theirs, or ask for a portrait crop. Then theirs, then the series' own picture.
          const art = el('div', { class: 'episode-art' }), still = picture([ep.i2, ep.i, item.bd], 500, () => art.prepend(icon('play')));
          if (still) art.append(still); if (ctx.data.newEps?.[id]?.eps?.includes(ep.k)) art.append(el('span', { class: 'poster-badge', text: 'episode.new' }));
          const card = el('button', { type: 'button', class: 'episode', 'data-focus-id': ep.k, 'aria-label': `${ep.e ? ep.e + '. ' : ''}${ep.et || ep.n}`, onclick: () => ctx.player.play(ep) },
            art,
            el('h3', { content: `${ep.e ? ep.e + '. ' : ''}${ep.et || ep.n}` }), ep.plot ? el('p', { content: ep.plot }) : null,
            live(() => [ep.d ? duration(ep.d) : '', ep.air ? date(Date.parse(ep.air)) : ''].filter(Boolean).join(' · ')));
          const bar = el('progress', { max: 1 });
          createEffect(() => {
            const p = ctx.data.progress?.[ep.k], seen = isSeen(ctx.data, ep), fraction = seen ? 1 : p?.p && p?.d ? p.p / p.d : 0;
            bar.value = fraction; if (fraction) art.append(bar); else bar.remove(); card.classList.toggle('is-seen', seen);
          });
          episodes.append(el('div', { class: 'episode-item' }, card, episodeSeenButton(ctx, ep.sk ? ep : { ...ep, sk: item.k })));
        } }); };
        selectedSeason = first?.s && seasons.includes(first.s) ? first.s : seasons[0];
        const [season, setSeason] = createSignal(selectedSeason);
        const seasonEpisodes = () => { const s = season(); return eps.filter(e => (e.s || 1) === s).map(e => e.sk ? e : { ...e, sk: item.k }); };
        const merge = (items: Item[]) => { const byKey = new Map(items.map(e => [e.k, e])); for (const ep of eps) { const updated = byKey.get(ep.k); if (updated) Object.assign(ep, updated); } };
        updateEpisodes = items => { merge(items); draw(selectedSeason!); };
        const load = async (s: number) => { selectedSeason = s; setSeason(s); draw(s); const d = await ctx.catalog.detail(id, undefined, s); if (selectedSeason === s) ctx.mount(() => { merge(d.episodes || []); draw(s); }); };
        const choice = select('season', seasons.map(s => ({ value: String(s), text: () => t('season.number', { n: number(s) }) })), String(selectedSeason), v => load(Number(v))); choice.classList.add('season-select'); choice.hidden = seasons.length < 2;
        const seasonSeen = seasonSeenButton(ctx, seasonEpisodes, () => `seen-season:${item.k}:${season()}`);
        parts.add('episodes', el('div', { class: 'season-bar' }, choice, seasonSeen), episodes); draw(selectedSeason);
        // Only the first season arrives in the viewer's language; the one being watched asks for its own.
        if (selectedSeason !== seasons[0]) void load(selectedSeason).catch(() => {});
      }
      // Recommendations must never delay the sheet or move its initial Play focus.
      const related = parts.add('relatedTitles', el('div', { class: 'loading', role: 'status', text: 'loading' }));
      void api<{ items: Item[] }>(`/api/modern/related/${key(item.k)}`, undefined, 'GET', ctx.signal)
        .then(({ items }) => ctx.mount(() => {
          const excluded = new Set(excludedKeys(ctx.personal.read())), shown = items.filter(i => i.k !== item.k && !excluded.has(i.k));
          if (!shown.length) { parts.remove(related); return; }
          related.replaceChildren(virtualList({ id: 'relatedTitles', total: shown.length, wide: true, slice: async (start, length) => shown.slice(start, start + length), open: ctx.open, progress: ctx.data.progress }));
        })).catch(error => { if (error?.name !== 'AbortError') ctx.mount(() => parts.remove(related)); });
      // Names are here at once from the provider; photos and roles arrive with TMDB's page for the title.
      const known = names(item.cast), cast = parts.add('castMembers', peopleGrid(ctx, known));
      void api(`/api/title/${key(item.k)}/more`, undefined, 'GET', ctx.signal).then(more => ctx.mount(() => {
        const made: Person[] = (more.crew || []).filter((c: RecordData) => ['Director', 'Creator'].includes(c.job)).map((c: RecordData) => ({ ...c, as: t(c.job === 'Director' ? 'person.director' : 'person.creator') }));
        const all = once([...made, ...(more.cast || [])]);
        if (!all.length) { if (!known.length) parts.remove(cast); return; }
        const held = cast.contains(document.activeElement); cast.replaceChildren(peopleGrid(ctx, all, more.people !== false && undefined)); if (held) cast.querySelector('button')?.focus({ preventScroll: true });
      })).catch(error => { if (error?.name !== 'AbortError' && !known.length) ctx.mount(() => parts.remove(cast)); });
      const entry = (label: string, value?: string) => value ? el('div', {}, el('dt', { text: label }), el('dd', { content: value })) : null;
      parts.add('details', fullPlot, el('dl', { class: 'detail-list' }, entry('director', item.dir), entry('genres', item.gn?.join(', '))));
    }
    const refresh = () => { ctx.catalog.details.clear(); const language = locale(); void ctx.catalog.detail(id, undefined, selectedSeason).then(d => ctx.mount(() => { if (view.isConnected && language === locale()) { setTitle(d.localizedTitle || d.n); plot.textContent = fullPlot.textContent = d.plot || ''; runWithOwner(owner, () => { const next = mediaFacts(d, true); facts.replaceWith(next); facts = next; }); updateEpisodes?.(d.episodes || []); const img = image(d.bd || d.i || '', 1280); if (img) art.style.backgroundImage = `url(${JSON.stringify(img)})`; } })).catch(notifyError); }; onCleanup(onLanguage(refresh));
  });
}
export function guide(ctx: Context, view: HTMLElement, params: URLSearchParams) { return guideScreen(ctx, view, params, programActions); }
function programActions(ctx: Context, channel: Item, p: RecordData) { return modal('guide.programme', (body, close) => {
  body.append(el('h3', { content: p.t }), live(() => `${date(p.s)} · ${clock(p.s)} – ${clock(p.e)}`), el('p', { content: p.d || '' }));
  if (p.s <= Date.now() && p.e > Date.now()) body.append(button('watchLive', () => { close(); return ctx.player.play(channel); }, 'play', 'primary'));
  if (p.s > Date.now()) body.append(button('remindMe', () => api('/api/reminders', { add: { k: channel.k, s: p.s, e: p.e, t: p.t } }).then(() => { notice('saved'); close(); }), 'star'));
  if (p.e > Date.now()) body.append(button('record', () => api('/api/dvr/record', { k: channel.k, ...p }).then(() => { notice('recording.scheduled'); close(); }), 'record'));
  if (p.s < Date.now() && channel.cu) body.append(button('catchup', async () => { const { url, duration } = await api(`/api/modern/catchup/${key(channel.k)}?from=${p.s}&to=${p.e}`); close(); await ctx.player.play({ ...channel, t: 'catchup', d: duration }, { url, mode: 'auto', start: 0 }); }, 'play'));
}); }
export async function recordings(ctx: Context, view: HTMLElement) {
  const data = await api('/api/dvr', undefined, 'GET', ctx.signal);
  ctx.mount(() => { view.replaceChildren(heading('recordings')); for (const r of data.recs || []) view.append(el('article', { class: 'panel record-card' }, el('div', {}, el('h2', { content: r.t || r.ch }), live(() => `${date(r.s)} · ${clock(r.s)} – ${clock(r.e)}`), el('p', { content: r.error || '' }), tr(`recording.${r.state}`)), el('div', { class: 'actions' },
    ['done', 'recording', 'finished'].includes(r.state) ? button('play', () => ctx.player.play({ k: `rec:${r.id}`, n: r.t, t: 'movie', d: r.duration || (r.e - r.s) / 1000 }), 'play', 'primary') : null,
    r.state === 'recording' ? button('stop', () => api(`/api/dvr/${key(r.id)}/stop`, {}).then(ctx.refresh)) : null,
    button(r.keep ? 'recording.unkeep' : 'recording.keep', () => api(`/api/dvr/${key(r.id)}`, { keep: !r.keep }, 'PUT').then(ctx.refresh)),
    button('delete', async () => { if (await confirm()) { await api(`/api/dvr/${key(r.id)}`, undefined, 'DELETE'); ctx.refresh(); } }, 'close')))); if (!data.recs?.length) view.append(empty());
    for (const r of data.rules || []) view.append(el('div', { class: 'panel' }, el('h3', { content: r.t }), button('delete', async () => { if (await confirm()) await api(`/api/dvr/rules/${key(r.id)}`, undefined, 'DELETE').then(ctx.refresh); })));
  });
}
export async function remote(ctx: Context, view: HTMLElement) {
  const devices = await api<any[]>('/api/devices', undefined, 'GET', ctx.signal);
  ctx.mount(() => { view.replaceChildren(heading('remote')); for (const d of devices.filter(d => d.conn !== ctx.player.conn)) { const command = (cmd: string, more = {}) => api(`/api/devices/${key(d.conn)}/command`, { cmd, ...more }); const panel = el('article', { class: 'panel' }, el('h2', { content: d.name }), el('p', { content: d.playing?.n || '' }));
    if (d.ok) panel.append(el('div', { class: 'remote-pad' }, button('up', () => command('key', { key: 'ArrowUp' })), button('left', () => command('key', { key: 'ArrowLeft' })), button('ok', () => command('key', { key: 'Enter' }), undefined, 'primary'), button('right', () => command('key', { key: 'ArrowRight' })), button('down', () => command('key', { key: 'ArrowDown' }))), el('div', { class: 'actions' }, button('back', () => command('key', { key: 'GoBack' }), 'back'), button('playPause', () => command('toggle'), 'play'), button('stop', () => command('stop')), button('mute', () => command('mute'))));
    else panel.append(button('remote.request', () => api(`/api/devices/${key(d.conn)}/ask`, {}).then(() => notice('remote.requested')))); view.append(panel); }
    if (!devices.length) view.append(empty()); view.append(button('pairTV', async () => { const code = await prompt('pair.code'); if (code) await api('/api/pair/approve', { code }).then(() => notice('saved')); }));
  });
}
export async function social(ctx: Context, view: HTMLElement, page: string, id?: string) {
  const data = await api('/api/social', undefined, 'GET', ctx.signal);
  ctx.mount(() => { view.replaceChildren(heading(page));
    if (page === 'messages') {
      const list = el('div', { class: 'conversation-list' }); const conv = id || 'all';
      list.append(link('everyone', '#/messages/all', 'chat', 'button'));
      for (const p of data.profiles.filter((p: any) => p.id !== ctx.me.id)) list.append(el('a', { href: `#/messages/${key(p.id)}`, class: 'button', content: p.name }));
      const thread = el('div', { class: 'thread', role: 'log' }); const input = el('textarea', { class: 'input', label: 'message', placeholder: 'message.placeholder', rows: 2, required: true, maxlength: 2000 });
      const load = async () => { const messages = await api<any[]>(`/api/messages/${key(conv)}`); ctx.mount(() => { thread.replaceChildren(...messages.map(m => el('article', { class: 'bubble' + (m.from === ctx.me.id ? ' own' : '') }, el('small', { content: data.profiles.find((p: any) => p.id === m.from)?.name || '' }), el('p', { content: m.text }), m.item ? el('a', { href: `#/title/${key(m.item.k)}`, content: m.item.n }) : null, live(() => clock(m.at))))); }); await api(`/api/messages/${key(conv)}/read`, {}); };
      view.append(list, thread, el('form', { class: 'message-form', onsubmit: async (e: Event) => { e.preventDefault(); try { await api('/api/messages', { to: conv, text: input.value }); input.value = ''; await load(); } catch (e) { notifyError(e); } } }, input, el('button', { class: 'button primary', type: 'submit', text: 'send' })));
      void load().catch(notifyError); const timer = setInterval(() => { void load().catch(() => {}); }, 5000); onCleanup(() => clearInterval(timer));
    } else if (page === 'parties') {
      for (const p of data.parties || []) view.append(el('a', { class: 'panel party-card', href: `#/party/${key(p.id)}`, content: p.n })); if (!data.parties?.length) view.append(empty());
    } else {
      view.append(button('sharedLists.create', async () => { const name = await prompt('sharedLists.name'); if (name) await api('/api/lists', { name }).then(ctx.refresh); }, 'list', 'primary'));
      for (const list of data.lists || []) { const panel = el('section', { class: 'panel' }, el('h2', { content: list.name }), button('delete', async () => { if (await confirm()) await api(`/api/lists/${key(list.id)}`, undefined, 'DELETE').then(ctx.refresh); })); view.append(panel); void ctx.catalog.get(list.items.map((i: any) => i.k)).then(items => ctx.mount(() => row(ctx, panel, list.id, items, list.name))); }
    }
  });
}
export async function party(ctx: Context, view: HTMLElement, id: string) {
  const data = await api(`/api/party/${key(id)}/join`, {}, 'POST', ctx.signal);
  const items = await ctx.catalog.get([data.k]);
  ctx.mount(() => { view.replaceChildren(heading('watchParty'), el('h2', { class: 'party-title', content: data.n })); const thread = el('div', { class: 'thread' }), input = el('input', { class: 'input', label: 'message', placeholder: 'message.placeholder', required: true });
    view.append(el('div', { class: 'actions party-actions' }, button('party.watch', async () => { ctx.player.party = ''; await ctx.player.play(items[0] || { k: data.k, n: data.n, t: data.t }); ctx.player.party = id; ctx.player.applyParty(data.state); }, 'play', 'primary'), button('party.leave', async () => { ctx.player.party = ''; await api(`/api/party/${key(id)}/leave`, {}); ctx.go('parties'); })), thread,
      el('form', { class: 'message-form', onsubmit: async (e: Event) => { e.preventDefault(); try { await api(`/api/party/${key(id)}/chat`, { text: input.value }); input.value = ''; } catch (e) { notifyError(e); } } }, input, el('button', { type: 'submit', class: 'button', text: 'send' })));
    const timer = setInterval(() => { void api(`/api/party/${key(id)}`).then(p => ctx.mount(() => { thread.replaceChildren(...p.chat.map((m: any) => el('p', { content: m.text }))); if (p.state?.by !== ctx.me.id && ctx.player.party === id) ctx.player.applyParty(p.state); })).catch(notifyError); }, 3000); onCleanup(() => clearInterval(timer));
  });
}
export async function library(ctx: Context, view: HTMLElement, page: string) {
  const endpoint = ({ history: '/api/me', queue: '/api/queue', wishlist: '/api/wishlist', alerts: '/api/alerts', viewing: '/api/viewing', bookmarks: '/api/me', onlater: '/api/onlater' } as Record<string, string>)[page];
  const data = await api(endpoint, undefined, 'GET', ctx.signal);
  ctx.mount(() => {
    view.replaceChildren(heading(page));
    if (page === 'history' || page === 'queue' || page === 'bookmarks') {
      const entries = page === 'history' ? data.data.history : page === 'bookmarks' ? data.data.bookmarks : data.queue;
      if (page === 'history') view.append(button('history.clear', async () => { if (await confirm('history.confirm')) await api('/api/history', undefined, 'DELETE').then(ctx.refresh); }));
      for (const x of entries || []) view.append(el('article', { class: 'panel list-entry' }, el('div', {}, el('h3', { content: x.n || x.note || x.k }), x.at ? live(() => date(x.at)) : null),
        button('play', async () => { const [it] = await ctx.catalog.get([x.k]); if (it) ctx.open(it); else ctx.open(await ctx.catalog.detail(x.k)); }, 'play'),
        button('delete', async () => { if (page === 'queue') { const result = await api('/api/queue', { op: 'remove', k: x.k }); ctx.personal.update({ queue: result.queue }); } else if (page === 'bookmarks') await api(`/api/bookmarks/${key(x.id)}`, undefined, 'DELETE'); else await api(`/api/history?k=${key(x.k)}`, undefined, 'DELETE'); ctx.refresh(); })));
      if (!entries?.length) view.append(empty());
    } else if (page === 'wishlist') {
      view.append(button('wishlist.add', async () => { const name = await prompt('title.name'); if (name) await api('/api/wishlist', { n: name, t: 'movie' }).then(ctx.refresh); }, 'list'));
      for (const x of data.list || []) view.append(el('article', { class: 'panel list-entry' }, el('h3', { content: x.n }), x.k ? el('a', { href: `#/title/${key(x.k)}`, class: 'button' }, tr('moreInfo')) : tr('wishlist.waiting'), button('delete', () => api(`/api/wishlist/${key(x.id)}`, undefined, 'DELETE').then(ctx.refresh))));
    } else if (page === 'alerts') {
      for (const x of data.list || []) view.append(el('article', { class: 'panel' }, el('h3', { content: x.n || x.title || '' }), live(() => date(x.at)), x.k ? link('moreInfo', `#/title/${key(x.k)}`, 'info', 'button') : null, button('delete', () => api(`/api/alerts/${key(x.id)}`, undefined, 'DELETE').then(ctx.refresh))));
      view.append(button('alerts.read', () => api('/api/alerts/read', {}).then(ctx.refresh)));
    } else if (page === 'onlater') {
      for (const x of data.list || data.items || data.events || []) view.append(el('article', { class: 'panel' }, el('h3', { content: x.t || x.n }), live(() => date(x.s || x.at)), button('remindMe', () => api('/api/reminders', { add: x }).then(() => notice('saved')))));
    } else {
      const stats = el('div', { class: 'stats-grid' }), totals = data.total || {};
      view.append(live(() => `${date(data.from)} – ${date(data.to)}`));
      for (const [name, value, time] of [['seconds', totals.s || 0, true], ['movies', totals.f || 0, false], ['episodes', totals.e || 0, true], ['live', totals.l || 0, true], ['days', totals.days || 0, false]] as [string, number, boolean][]) stats.append(el('article', { class: 'panel stat' }, el('h2', { text: `viewing.${name}` }), live(() => time ? duration(value) : number(value))));
      view.append(stats);
      for (const kind of ['films', 'shows', 'channels']) { const panel = el('section', { class: 'panel' }, el('h2', { text: `viewing.${kind}` })); for (const item of data[kind] || []) panel.append(el('div', { class: 'list-entry' }, el('a', { href: `#/title/${key(item.k)}`, content: item.n || item.name || '' }), live(() => duration(item.s || 0)))); view.append(panel); }
    }
  });
}
export function settings(ctx: Context, view: HTMLElement, _args?: string[], params = new URLSearchParams(location.hash.split('?')[1] || '')) {
  view.append(heading('settings'));
  const current = params.get('section') || 'profile';
  const tabs = el('nav', { class: 'settings-tabs', label: 'settings.sections' });
  for (const [id, label] of [['profile', 'profile'], ['languages', 'languages'], ['playback', 'playback'], ['device', 'thisDevice']]) { const a = link(label, `#/settings?section=${id}`, undefined, 'settings-tab' + (id === current ? ' active' : '')); if (id === current) a.setAttribute('aria-current', 'page'); tabs.append(a); }
  view.append(tabs);
  const languagesPanel = el('section', { class: 'panel' }, el('h2', { text: 'languages' }), el('p', { class: 'muted', text: 'languages.help' }));
  const langs = ctx.boot.languages || [];
  const prefs = async (patch: RecordData) => { const prefs = await api('/api/me/prefs', patch, 'PUT'); ctx.personal.update({ prefs }); notice('saved'); };
  for (const [name, label] of [['audioLang', 'audioLanguage'], ['subLang', 'subtitleLanguage']]) languagesPanel.append(field(label, select(label, [{ value: '', label: 'noPreference' }, ...langs.map((l: any) => ({ value: l.code, text: l.name }))], ctx.data.prefs[name], v => prefs({ [name]: v }))));
  const choices = el('div', { class: 'language-checks' }); for (const l of langs) { const input = el('input', { type: 'checkbox', value: l.code, checked: (ctx.me.langs || ctx.settings.defaultLangs || []).includes(l.code) }); choices.append(el('label', {}, input, l.name)); }
  languagesPanel.append(field('contentLanguage', choices), button('saveLanguages', async () => { const picked = Array.from(choices.querySelectorAll<HTMLInputElement>('input:checked')).map(i => i.value); await api('/api/me', { langs: picked.length ? picked : null }, 'PUT'); await ctx.reloadMe(); await ctx.catalog.load(); notice('saved'); }));
  view.append(languagesPanel);
  const profile = el('section', { class: 'panel' }, el('h2', { text: 'profile' })); const name = el('input', { class: 'input', value: ctx.me.name, label: 'name', maxlength: 40 });
  profile.dataset.section = 'profile';
  const scale = select('display.size', [{ value: '0.8', label: 'display.compact' }, { value: '0.9', label: 'display.balanced' }, { value: '1', label: 'display.comfortable' }], String(Number(ctx.data.prefs.uiScale) < .9 ? .8 : Number(ctx.data.prefs.uiScale) < 1 ? .9 : 1), async v => {
    const previous = ctx.personal.read().prefs.uiScale || 1;
    ctx.personal.update({ prefs: { ...ctx.personal.read().prefs, uiScale: Number(v) } });
    try { await prefs({ uiScale: Number(v) }); } catch (error) { ctx.personal.update({ prefs: { ...ctx.personal.read().prefs, uiScale: previous } }); scale.value = String(previous); throw error; }
  });
  profile.append(el('div', { class: 'profile-fields' }, field('interfaceLanguage', select('interfaceLanguage', [{ value: '', label: 'automatic' }, ...languages.map(l => ({ value: l.code, text: l.name }))], cookie('iptv_lang'), v => changeLanguage(v))), field('display.size', scale), field('name', name)), el('p', { class: 'muted display-help', text: 'display.help' }), el('div', { class: 'actions' }, button('save', async () => { await api('/api/me', { name: name.value }, 'PUT'); await ctx.reloadMe(); notice('saved'); }), button('profile.changePin', async () => { const currentPin = ctx.me.hasPin ? await prompt('profile.currentPin', 'password') : ''; if (currentPin === null) return; const pin = await prompt('profile.newPin', 'password'); if (pin !== null) await api('/api/me', { currentPin, pin }, 'PUT').then(() => notice('saved')); }), button('switchProfile', ctx.selectProfile, 'user')));
  view.insertBefore(profile, languagesPanel);
  const playback = el('section', { class: 'panel' }, el('h2', { text: 'playback' }));
  playback.append(field('subtitles', select('subtitles', [{ value: 'off', label: 'off' }, { value: 'foreign', label: 'subtitles.foreign' }, { value: 'always', label: 'always' }], ctx.data.prefs.subsMode || 'off', v => prefs({ subsMode: v }))));
  for (const [name, label] of [['autoplayNext', 'autoplayNext'], ['autoSkipIntro', 'skipIntro'], ['reduceMotion', 'reduceMotion'], ['historyPaused', 'history.pause'], ['presence', 'presence'], ['dataSaver', 'dataSaver']]) { const input = el('input', { type: 'checkbox', checked: !!ctx.data.prefs[name], onchange: () => { void prefs({ [name]: input.checked }).catch(notifyError); } }); const control = field(label, input); control.classList.add('toggle-field'); playback.append(control); }
  view.append(playback);
  const device = el('section', { class: 'panel' }, el('h2', { text: 'thisDevice' }), field('interface', select('interface', [{ value: 'modern', label: 'modern' }, { value: 'legacy', label: 'legacy' }], 'modern', async v => { if (v === 'legacy') { await ctx.player.stop(); setCookie('iptv_ui', 'legacy'); location.assign('/legacy' + (location.hash || '#/home')); } })), button('parental.lock', () => api('/api/parental/lock', {}).then(() => notice('saved'))), button('signOut', async () => { if (await confirm('signOut.confirm')) { await ctx.player.stop(); await api('/api/logout', {}); location.assign('/modern'); } }));
  // "Who's watching?" each time the app opens on this device (the default), or straight into the last profile.
  const ask = el('input', { type: 'checkbox', checked: asksWhoIsWatching(), onchange: () => { setAskWhoIsWatching(ask.checked); notice(ask.checked ? 'whoWatching.asks' : 'whoWatching.straight'); } });
  const askField = field('whoWatching.ask', ask); askField.classList.add('toggle-field'); device.querySelector('.field')?.after(askField);
  view.append(device);
  device.append(el('div', { class: 'app-refresh' }, button('app.refresh', ctx.reloadApp, 'refresh'), el('p', { class: 'muted', text: 'app.refreshHelp' })));
  const advanced = el('section', { class: 'panel' }, el('h2', { text: 'advanced' }), link('bookmarks', '#/bookmarks', 'list', 'button'), link('downloads', '#/downloads', 'download', 'button'), link('sports', '#/sports', 'star', 'button'), link('sharedLists', '#/sharedLists', 'user', 'button'), link('wishlist', '#/wishlist', 'star', 'button'), link('viewing', '#/viewing', 'info', 'button'), link('history', '#/history', 'guide', 'button'), link('queue', '#/queue', 'series', 'button'));
  view.append(advanced);
  languagesPanel.dataset.section = 'languages'; playback.dataset.section = 'playback'; device.dataset.section = 'device'; advanced.dataset.section = 'device';
  for (const section of [profile, languagesPanel, playback, device, advanced]) section.hidden = section.dataset.section !== current;
}
export function more(ctx: Context, view: HTMLElement) {
  view.append(heading('more'));
  const groups: { title: string; links: [string, string, string, string][] }[] = [
    { title: 'more.watch', links: [['guide', 'guide', 'guide', 'more.guide'], ['radio', 'radio', 'radio', 'more.radio'], ['multiview', 'multiview', 'grid', 'more.multiview'], ['onlater', 'onlater', 'live', 'more.onlater']] },
    { title: 'more.library', links: [['recordings', 'recordings', 'record', 'more.recordings'], ['downloads', 'downloads', 'download', 'more.downloads'], ['queue', 'queue', 'series', 'more.queue'], ['history', 'history', 'guide', 'more.history'], ['bookmarks', 'bookmarks', 'list', 'more.bookmarks'], ['wishlist', 'wishlist', 'star', 'more.wishlist'], ['homeRows', 'homeRows', 'home', 'more.homeRows']] },
    { title: 'more.household', links: [['messages', 'messages', 'chat', 'more.messages'], ['parties', 'parties', 'user', 'more.parties'], ['sharedLists', 'sharedLists', 'list', 'more.sharedLists'], ['remote', 'remote', 'cast', 'more.remote'], ['sports', 'sports', 'star', 'more.sports']] },
    { title: 'more.account', links: [['settings?section=profile', 'profile', 'user', 'more.profile'], ['viewing', 'viewing', 'info', 'more.viewing'], ['alerts', 'alerts', 'bell', 'more.alerts'], ...(ctx.me.admin || ctx.me.manager ? [['admin', 'admin', 'settings', 'more.admin']] as [string, string, string, string][] : [])] },
  ];
  const columns = el('div', { class: 'feature-groups' });
  for (const group of groups) {
    const section = el('section', { class: 'feature-group' }, el('h2', { text: group.title })), list = el('div', { class: 'feature-list' });
    for (const [path, title, symbol, description] of group.links) if (!ctx.settings.off?.[path.split('?')[0]]) list.append(el('a', { class: 'feature-link', href: '#/' + path }, icon(symbol), el('span', {}, tr(title), el('small', { text: description })), icon('next')));
    section.append(list); columns.append(section);
  }
  view.append(columns);
}
export const screens: Record<string, (ctx: Context, view: HTMLElement, args: string[], params: URLSearchParams) => unknown> = {
  home, homeRows: (c, v) => homeRowsScreen(c, v), movies: (c, v, _, p) => browse(c, v, 'movies', p), series: (c, v, _, p) => browse(c, v, 'series', p), live: (c, v, _, p) => browse(c, v, 'live', p), radio: (c, v, _, p) => browse(c, v, 'radio', p), search: (c, v, _, p) => browse(c, v, 'search', p), mine: (c, v, _, p) => browse(c, v, 'mine', p),
  person: (c, v, a, p) => person(c, v, a[0], p), title: (c, v, a, p) => title(c, v, a[0], p.get('play') === '1'), channel: (c, v, a) => title(c, v, a[0]), guide: (c, v, _, p) => guide(c, v, p), recordings, remote,
  messages: (c, v, a) => social(c, v, 'messages', a[0]), parties: (c, v) => social(c, v, 'parties'), party: (c, v, a) => party(c, v, a[0]), sharedLists: (c, v) => social(c, v, 'sharedLists'),
  history: (c, v) => library(c, v, 'history'), queue: (c, v) => library(c, v, 'queue'), wishlist: (c, v) => library(c, v, 'wishlist'), alerts: (c, v) => library(c, v, 'alerts'), viewing: (c, v) => library(c, v, 'viewing'), bookmarks: (c, v) => library(c, v, 'bookmarks'), onlater: (c, v) => library(c, v, 'onlater'),
  multiview, downloads, sports, settings, more, admin: (c, v, a) => adminScreen(c, v, a[0] || 'overview'),
};
