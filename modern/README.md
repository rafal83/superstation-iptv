# Superstation Modern

Modern is an independent TypeScript / SolidJS browser application. No JavaScript, CSS, templates, player code or components from `web/` are imported or copied. Only `web/lang/*.json` translations are reused. The backend, sessions, profile data and bundled player libraries in `public/vendor/` are shared.

```powershell
npm run build:modern
npm run check:modern
npm start
```

Open `/modern` for Modern or `/legacy` for Legacy. The `iptv_ui` cookie remembers the presentation on the device. Existing installations retain Legacy; a new installation on a recognized TV defaults to Modern. Changing presentation keeps the same session and profile. The Legacy settings page receives a standalone Modern link without changing any file in `web/`.

Docker builds Modern in a separate build stage and includes both applications in the final image. The Node backend has no additional runtime dependencies.

## Internationalisation

- English and French are supplied, covering every Modern message ID. Existing Legacy languages are discovered automatically.
- `modern/lang/<code>.json` contains `{ name, dir, text }`. Add a language file and rebuild/restart, or add a Legacy translation file: application code does not change.
- Modern uses semantic IDs; the English JSON supplies their source messages. Existing translations of those messages are reused. A missing translation falls back to English.
- English fallback is bundled from its JSON; only the active non-English interface dictionary is fetched initially. Backend error translations are a separate namespace, loaded on first error. Dictionary caches are bounded.
- `iptv_lang` is the same device preference as Legacy. Automatic selection follows `navigator.languages`; switching uses Solid signals, without navigation, input loss, player teardown or a page reload. BroadcastChannel/storage events synchronize open Modern tabs; returning to a tab rereads the shared cookie.
- `Intl.PluralRules`, `NumberFormat` and `DateTimeFormat` handle counts, dates, clocks and durations. Plural objects use CLDR categories (`zero`, `one`, `two`, `few`, `many`, `other`). Array-form Legacy plurals are also accepted.
- Interface language does not overwrite profile content languages, preferred audio language or subtitle language.
- TMDB details use a validated request locale and the existing TMDB cache keyed by language. The response is localized without changing household metadata, matches, content filtering or parental ratings.
- HTML `lang`/`dir`, CSS logical properties and physical arrow navigation support RTL. Arabic is not advertised as a translated language unless its dictionary is installed.

## Runtime

Opening the app asks “Who’s watching?” each time; Settings → This device can open straight into the last profile instead (`src/who.ts`, kept on the device). A reload in the same session (an update, Refresh application) goes straight back in. The last profile is focused, so OK enters. Profiles show the pictures chosen for them: an uploaded photo (`/api/avatar/<id>`) or one of the drawings, which the server draws as SVG (`/api/avatar-art/<n>.svg`) from Legacy’s drawings without Modern carrying their code. A PIN is entered on a number pad (`src/pin-pad.ts`): arrows and OK over its keys, or the remote’s or keyboard’s own number keys, which it takes before anything else; Back erases, then closes. A profile the device was trusted with lately opens without it. The same pad asks for the parental PIN.

The focused control fills white with dark text, as on TV platforms, rather than wearing a frame (`src/focus.css`, loaded last): menu, buttons, tabs, fields, settings rows, guide programmes. Pictures (posters, episodes, the banner, channel logos) keep their white frame. A round action that is on (My List, liked, seen) says so by its red icon, white being the focus.

Profile settings contain an immediate, persisted interface-size control: Compact (80%), Balanced (90%) and Large (100%), using the existing shared `uiScale` preference. Compact also reduces poster geometry and control padding while retaining 44px targets and remote focus outlines. Language selection remains exclusively in the profile.

The home banner can play the featured title's trailer after a short dwell, requesting sound by default unless the viewer muted it. Browsers that deny audible autoplay get a muted retry with an explicit sound control. The official YouTube iframe API is loaded only when playback is requested. The poster remains available when metadata, autoplay or embedding fails. Pause and sound controls, offscreen/hidden/player/modal suspension, teardown on navigation, data-saver and reduced-motion behavior are handled independently of the main video player. TMDB trailer selection accepts a request locale without changing the household language.

The home banner offers six mixed films/series through a manual carousel. Its compact bottom dashes replace the visible counter and previous/next buttons. Focus the banner to browse directly with Left/Right, which stop at each end: the menu is before the first title and the media actions are after the last. Down reaches media actions, Up reaches the header and OK opens details. Dashes remain clickable, mobile supports horizontal swipes, and assistive descriptions retain position/instructions. Its artwork moves for 300ms while foreground controls stay still; row pagination scrolls for 280ms and cancels on new input. Reduced motion switches immediately. Film/series details use the same trailer preview, with Back/pause/sound aligned in one header row. Live channel details start the real stream with the same sound preference; the main action promotes that same player without creating another connection. Leaving the detail disposes an unpromoted preview. Locked channels wait for an explicit playback action.

Each profile chooses the lists under the banner (`#/homeRows`, also reached from the bottom of Home and from More). `continueWatching` and `recommended` are automatic; every other list is a type, a category and an order over the catalogue, up to 60 titles, without titles already seen. Instead of a category it can hold the favourite channels or My List (`mine`), latest choice first and seen titles included. Add to Home on Movies, Series and Live starts from the category and order on screen. `PUT /api/modern/home` stores the whole ordered list in the profile (`homeRows`; null follows the defaults in `src/home-list.ts`). Legacy's own rows are separate.

Category, sort and search are retained per profile and catalogue. Session navigation retains the selected item, row offsets and scroll position across return/reload. Detail arrival focuses Play/Resume/Watch live. Sidebar Up/Down stay inside the menu; confirming a destination with Enter/OK, Right or a click closes it and selects the first content item while retaining filters. This also applies when reselecting the current destination. Pending virtual draws cannot steal focus while the user is navigating the menu. Short TV viewport rules fit all eight destinations and the profile without a scrolling rail, with WebKit scrollbar handling for TV browsers.

Search uses an explicit, remote-focusable Clear action. Right at the end of the field reaches Clear or Category; Left at the beginning reaches the menu. Live and film tiles share column widths, while channel logos keep their landscape aspect. The guide uses aligned programme blocks on a three-hour axis, a current-time marker, bounded channel pages and profile-persisted search/category/favourite-only filters. Channel time shifts are applied before clipping blocks to the visible window.

The player toolbar stays on one row, scrolling horizontally on narrow screens. Unsupported options are hidden or disabled; focus labels identify icon controls. Left/Right on a film or episode seek ten seconds immediately, including when controls are hidden; Down enters controls and Up reaches the timeline. On a channel the arrows reach the controls as on a film, CH+/CH- change channel, and Right opens the channel list while the controls are hidden (OK shows the controls); the bottom row also has next channel, previous channel and the channel list. Every navigation key renews the idle timer. Mini playback has a persistent Return action, a header shortcut and Back-to-expand without another connection. Dialogs use Back instead of a close cross. A small handshake marker allows the already installed Android wrapper to dispatch Back to Modern, without importing Legacy code or requiring a new APK.

`src/cues.ts` shows Skip intro, Skip credits and the next-episode card from `/api/markers`, whose times come from the server's own detection (it needs ffmpeg) or from someone's marks in Legacy. `src/up-next.ts` decides what follows: the queue, then the next episode. `src/zapping.ts` finds the neighbouring channels through the catalogue worker (`at` gives a position, `unlocked` passes over channels behind a PIN), so a list of thousands never reaches the page. The full-screen element is `#playback`, which outlives each video.

Search ranks names by relevance and, when nothing matches, offers close spellings computed from the catalogue's own words (`src/matching.ts`). The search page also asks `/api/search/extra` for people and other names. `#/person/<id>?n=<name>` shows a person's titles; without TMDB it relies on the providers' cast lists. The `newEpisodes` home list reads `newEps`, which the server fills for series in My List, followed or watched recently.

## Application updates

`/modern/version.json` is uncached and identifies the content of app/CSS/catalogue-worker/HTML/service-worker and translation dictionaries, independent of the package version. HTML and worker URLs use that fingerprint. Modern checks each minute, on foreground return, online recovery and service-worker controller changes. A changed build waits for an idle catalogue/home scene; playback, mini playback, dialogs, settings and administration defer automatic reload. Profile → This device → Refresh application also refreshes an unchanged build and queues while a player/dialog is active.

A complete fresh shell and the active dictionary are fetched before retiring only `superstation-modern-shell-*` caches. Legacy caches, downloaded media, cookies and preferences remain. The current hash and saved navigation position survive reload; offline/network failures preserve the running app. Service-worker fetches and updates bypass the HTTP cache. Existing clients predating this mechanism need one initial navigation/reopen after deploying it.

Film/series details expose a reversible Seen action. Its explicit profile override is stored separately from playback, ratings and lists; automatic completion still counts as seen. Completing another viewing supersedes an earlier manual unseen choice. One shared policy removes seen, hidden and disliked titles from cached recommendation responses and every home discovery source, including fallback carousel titles, before worker pagination. Catalogue browsing remains available. Changes update open Modern home screens through the shared profile events. Marking one episode complete does not mark its entire series seen. A series' episodes each carry their own Seen button on their picture, and the season choice has Mark season as seen (`PUT /api/seen` with the season's keys, all unseen again when all were seen); the series' Play then moves to the first episode not seen.

Live cards, channel details and the top of the player (with the channel's logo and name, shown again after each channel change) show the current programme's title, times, duration and progress when EPG is available. The channel itself has no finite runtime or VOD seek controls. Programme updates share a bounded feed per visible list, respect channel time shifts, refresh the clock every 15 seconds and the guide every five minutes. Missing listings remain explicit; progress is never invented.

`src/navigation.ts` centralizes spatial navigation, modal/player focus scopes, repeat handling, row positions and restoration by route. Up from the first catalogue row reaches search/category/sort; the primary rail is reached only at the horizontal edge. Profile tabs keep focus when activated, Down enters their fields and Up returns to the active tab. `src/virtual.ts` mounts only a visible window, with disposed Solid owners and bounded image elements. Compact mode reduces cell geometry and metadata space as well as typography. The catalogue worker performs pagination, filtering, searching and sorting away from the UI thread; its query cache and the details cache have explicit limits.

Administration uses grouped section navigation, shared controls and spacing, and a section selector on mobile. Profiles are compact rows with an edit dialog. Statistics use localized totals and tables with a period filter; error reports offer status filters, details, technical traces and resolution actions. Those report screens do not render API objects as JSON. Advanced configuration editors remain explicitly disclosed.

The player loads existing public hls.js, mpegts.js and Shaka libraries on demand. Direct playback can fall back to the relay, then to the existing server remux/transcode API, which requires ffmpeg on the server; when a copy cannot be played at all, `/api/play/race` picks another free one. Audio, text subtitles, external subtitle search, Cast, mini player and server quality/source selection have independent Modern controls. Playback controls hide after inactivity even when focused; Left/Right on the picture seek directly, while Down/OK restore toolbar focus. Finite media have visible ten-second skip controls, bounded timeline steps and thumb focus; live channels have programme progress instead of a finite seek timeline. Multiview uses independent players and reports all active provider connections.

Modern currently uses Solid's DOM renderer, not LightningJS/WebGL. TV hardware frame rate, DRM, picture subtitle decoding, legacy offline-download interoperability and every provider-specific playback path have not been certified. Advanced administration exposes the persisted configuration in translated editor panels; it does not yet reproduce every specialized Legacy editor.

## Verification

```powershell
npm --prefix modern run check
npm --prefix modern run build
npm --prefix modern test
node --test test/modern.test.js test/seen.test.js test/recs.test.js test/i18n.test.js test/authfix.test.js test/backup.test.js
```

The Modern tests cover interface migration, dictionary discovery, RTL metadata, interpolation parity, request-scoped TMDB metadata/trailers, catch-up bounds, persisted personal-action states, optimistic rollback, isolated catalogue preferences and programme boundaries/time shifts. Browser verification on a local copy covers real background trailer playback, personal actions, repeated presses, two-tab synchronization, rollback, profile-only language changes, compact persistence, spacing, mobile overflow, filter/position restoration and remote menu navigation during asynchronous rendering. Controlled playback fixtures verify live background promotion reuses one stream, film details never autoplay the film, and preview pause/mute/reduced-motion/cleanup. Normal/reduced captures were reviewed for poster-to-detail, carousel and row pagination continuity through Impeccable's fallback review protocol; this is not physical TV frame-rate certification.
