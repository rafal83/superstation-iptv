## 2026-12-08 · Interface language is changed in profile settings
- Decided by: User
- Why: The language selector is not useful as a permanent browsing control.
- Rejected: A language dropdown in the global header and sign-in form.
- Rests on: The user's instruction in this session to keep the language choice only on the profile.

## 2026-12-08 · Secondary tools are grouped under More
- Decided by: Codex default
- Why: The previous rail pushed the profile outside the 1080px capture and required scrolling through many small icons. Core destinations need to fit without scrolling on a TV.
- Rejected: Keeping every feature as an equal primary destination.
- Rests on: `.local-test/modern-final-tv.png`, the TV-first brief, and Intent's information-architecture reference.

## 2026-12-08 · Mobile browsing has a persistent navigation dock
- Decided by: Codex default
- Why: The previous mobile capture had no visible menu entry because a broad CSS selector hid the drawer trigger. A dock also makes primary destinations reachable without opening a drawer.
- Rejected: Relying on a hidden rail and a single drawer trigger for every destination.
- Rests on: `.local-test/modern-final-mobile.png`, the mobile CSS rules, and Intent's accessibility-foundations reference.

## 2026-12-09 · Red and black streaming palette
- Decided by: User
- Why: The previous palette felt bland; the user explicitly preferred the Netflix colour direction. Use vivid red primary actions, neutral dark surfaces and white remote focus, with separate semantic status colours.
- Rests on: The user's feedback and rendered TV/mobile captures.

## 2026-12-09 · Personal actions expose their saved state
- Decided by: User
- Why: Saved titles and liked titles previously retained their initial action labels. Shared reactive state now drives labels, icons and pressed states, with explicit removal, exclusive votes, pending protection, rollback and incoming synchronization.
- Rests on: Real-data browser checks and personal-state tests.

## 2026-12-09 · Restrained transition continuity
- Decided by: User, refined through motion review
- Why: Navigation was static. A 260ms aspect-preserving poster transition stays beneath destination text; routine route movement lasts 180ms and is cancelled on new navigation. System and profile reduced motion remove spatial transitions. Initial foreground stretching and dimming were removed after review.
- Rests on: Normal/reduced timeline captures, interruption assertions and the final scoped motion review.

## 2026-12-09 · Compact display and programme-based live information
- Decided by: User
- Why: Large text felt oversized on an 85-inch screen. The existing profile scale now controls a denser presentation. A live channel has no finite runtime; its current EPG programme has a duration and progress, shown on home cards, details and the player.
- Rests on: Profile persistence and responsive browser checks, real EPG availability, programme boundary/time-shift tests.

## 2026-12-09 · Featured background trailer
- Decided by: User
- Why: The user liked the trailer-backed banner in Legacy. Modern implements an independent delayed, muted preview with pause/audio controls, poster fallback, visibility suspension and complete teardown. No Legacy frontend code is reused.
- Rests on: Real embedded playback and controlled reduced-motion/lifecycle browser checks.

## 2026-12-09 · Carousel and animated row pagination
- Decided by: User
- Why: One featured title and instant row jumps felt static. Six mixed titles are manually selectable; artwork moves without moving controls, and rows glide one viewport. Reduced motion changes state immediately.
- Rests on: Real-time Chrome screencasts, normal/reduced motion review and browser pagination assertions.

## 2026-12-09 · Media-detail preview and primary focus
- Decided by: User
- Why: Live details should play their stream in the background; films/series should show their trailer. The live preview is muted and reuses its player when promoted. The primary action receives focus on arrival, including revisits.
- Rests on: Controlled stream-count/promotion assertions and detail focus checks.

## 2026-12-09 · Retained catalogue context and bounded remote menu navigation
- Decided by: User
- Why: Category/sort choices and catalogue position must survive returning from a detail. Menu up/down should never jump into a poster, including while a destination or virtual viewport finishes loading. Enter keeps menu focus; Right enters the intended catalogue.
- Rests on: Profile/catalogue isolation tests and rapid keyboard sequence, reload and delayed-draw browser checks.

## 2026-12-09 · Reversible seen status excludes discovery suggestions
- Decided by: User
- Why: Automatically finished films were excluded by the ranking engine, but there was no manual action for titles seen elsewhere, and the carousel used unfiltered catalogue fallbacks. An explicit per-profile override now complements playback completion without inventing viewing history or changing likes. One shared exclusion policy filters cached API results and Modern home discovery before pagination; the ordinary catalogue stays browsable.
- Rests on: Persistence/profile-isolation tests, worker cache/pagination tests and real-data browser checks for two-tab exclusion, reload, undo, failed-request rollback and authenticated API validation.

## 2026-12-09 · Menu confirmation closes and starts the destination at its first item
- Decided by: User
- Why: The actual TV capture uses a short 933x521 webview and clipped the profile, with a scrollbar in the rail. Height-aware spacing now fits the entire menu. The user also changed the desired confirmation behavior: Enter/OK, Right and pointer selection close the menu and focus the destination's first content item. This supersedes the earlier decision to retain menu focus after Enter. Filters remain remembered, and returning from a detail still restores the selected item.
- Rests on: Browser measurements at eight viewport sizes and three interface scales; keyboard/pointer/mobile checks for initial selection, reselection, visible remote focus, closed rail width and retained filters/detail position. A delayed worker-query test verifies that readiness follows the latest catalogue result before applying first-item focus.

## 2026-12-09 · Direct banner navigation with bottom dashes
- Decided by: User
- Why: The top pagination buttons and visible count occupied too much of the artwork. Only discreet bottom dashes remain. The banner receives focus for direct Left/Right title selection; Down preserves access to media actions, Up returns to the menu and OK opens details. Indicators are not extra remote focus stops; pointer activation and touch swipes remain available. Position and instructions are translated for assistive technology.
- Rests on: TV/desktop/mobile captures and browser checks for wrapping, action/menu access, OK, reduced motion, RTL direction, touch swipes and indicator activation.

## 2026-12-09 · Predictable content navigation and denser operational screens
- Decided by: User
- Why: Up from a catalogue poster must reach search/category/sort, with the primary menu reserved for the horizontal edge. Varying poster-title heights must not make Up select a neighbour in the same row. Profile tabs retain focus on activation and use padded focus targets; compact mode reduces geometry as well as text. Administration uses grouped sections, consistent forms and compact profile rows with editing on demand. Statistics and error reports expose human-readable data instead of raw JSON.
- Rests on: Browser checks across every first-row column, six TV/desktop density combinations, all four profile tabs, all 18 administration sections, mobile layouts, profile edit/PIN preservation and focus restoration, populated/empty statistics, period failures, error filtering and resolution, and manager-only sections. This supersedes the earlier banner-Up-to-menu behavior.

## 2026-12-09 · Playback controls hide independently of focus
- Decided by: User
- Why: Focus-within kept the overlay visible indefinitely. Inactivity now moves focus to the player and makes controls inert; the next remote command restores the previous control without accidentally activating it. Finite media expose symmetric ten-second skips and a thumb-based timeline focus; live channels remain unseekable.
- Rests on: Controlled-media browser checks for auto-hide, wake without activation, pause/dialog behavior, remote timeline steps, physical media-key events, live promotion and detail focus restoration; unit checks for invalid seeks, media bounds and server segment offsets.

## 2026-12-09 · Automatic and explicit application refresh
- Decided by: User
- Why: An already open application did not reload when a new Docker build reused version 3.0.4. A content identity now covers every shell asset and dictionary, and periodic/foreground checks defer refresh until safe. Profile device settings can force the same-version refresh. A fresh shell is prepared before old Modern shell caches are retired; session, downloads, Legacy caches and route context remain.
- Rests on: Build-identity and deferred-update unit tests; real service-worker browser checks through a local version-switching proxy with year-long HTTP asset caching, automatic/manual refresh, preserved offline/Legacy caches, blocked playback/forms, same-build refresh and offline failure.

## 2026-12-09 · Aligned media headers, audible defaults and a rebuilt guide
- Decided by: User
- Why: Back and trailer controls belong to the same header row. Sound is requested by default on home/details/main playback with a browser-policy muted fallback. Live tiles share film column widths. The guide replaces variable-width flex blocks with an exact time axis, profile-persisted search/category/favourite filters, channel paging, missing-guide states and shift-aware programme placement.
- Rests on: Browser measurements of header centers and tile widths, audible-preview/fallback checks, guide filters/paging/reload/empty cases at TV/desktop/mobile sizes and time-clipping/time-shift unit tests. This supersedes previous muted-by-default preview behavior.

## 2026-12-09 · Direct seeking, dependable Back and returning from mini playback
- Decided by: User
- Why: Left/Right on the picture should seek immediately; navigation inside the toolbar must stay in that row. Focus restoration created an orphan idle timer, which hid controls during navigation; the player now keeps one timer. Unsupported controls are hidden/disabled and the toolbar stays on one line. The installed Android wrapper required the Legacy Back handshake marker, so Modern implements that small contract without Legacy modules. Dialogs use Back without crosses; mini playback can return by button, header shortcut or Back without reconnecting.
- Rests on: Native-wrapper-style event injection in browser tests, direct/hidden seeking, sustained toolbar navigation, one-row alignment, capability states, modal cancellation without route changes, mini-return stream reuse, accessible search Clear, orphan-timer regression and text-edit/remote-Back unit tests. This supersedes consuming hidden Left/Right solely to wake controls.

## 2026-12-11 · Cleaner home and title pages, after Prime Video
- Decided by: User (reference captures of Prime Video); the details below are Claude defaults.
- Why: Eight outlined, worded buttons on two rows, boxed episodes, portrait posters with captions and stretched 780px backdrops made the interface look busy. The banner picture now keeps its 16:9 frame at the end side and fades into the ground, one worded action leads, the others are circles, occasional ones move to an options dialog, rows are landscape cards that carry their own title, and episodes, related titles and details are tabs.
- Kept: The red and black palette chosen on 2026-12-09 (Prime Video's blue-black and white button were not copied), the carousel without arrows, aligned Back/pause/sound controls, the TV focus rules and the 44px targets.
- Rejected: A third layer of CSS overrides. The rules for banners, title pages, cards and episodes were removed from style.css and refinement.css and written once in media.css.
- Rests on: Captures at 1872x965, 933x521 and 390x844 with the real catalogue, a keyboard walk of Home, a film and a series, a real YouTube preview, right-to-left direction and overflow checks from 320 to 2560px.

## 2026-12-11 · Each profile chooses its home lists
- Decided by: User (add, change and remove lists, such as a category with the newest first); the details below are Claude defaults.
- Why: The five rows were fixed in code. The three catalogue rows are now ordinary lists that can be changed or removed; the two automatic ones can be moved, removed and put back. A list is added where it is found (the category and order on screen) or on one management page.
- Rejected: Reusing Legacy's row settings, whose identifiers and contents differ, and edit buttons beside each row on Home, which would add remote stops between rows.
- Rests on: Remote walks of adding, changing, moving, removing and restoring, a second open screen, a refused save, and captures at 1872x965, 933x521 and 390x844.

## 2026-12-11 · Left and Right lead out of the banner
- Decided by: User
- Why: The carousel wrapped, so a remote could only leave it with Up or Down. It now stops at each end: the menu is before the first title, the actions after the last, and a held key does not overshoot. Swipes still go round. This supersedes the wrapping in "Direct banner navigation with bottom dashes".
- Rests on: A remote walk in both directions.

## 2026-12-11 · The player offers what comes next
- Decided by: User (skip intro, next episode, changing channel during playback, another source by itself, people, misspelt searches, new episodes); the details below are Claude defaults.
- Why: The skip-intro setting did nothing in Modern, the next episode only started after the last second, a channel had to be left to reach another, and a dead source ended in an error although other copies existed.
- Intro and credits: the times come from the server and are never guessed. Without credits times the next-episode card comes at the end of the file. When more than 45 seconds follow the credits, they can be skipped but the episode is not left. The card counts down 10 seconds, OK plays at once, Back cancels.
- Channels: Up and CH+ go to the next channel, Down and CH- to the previous one, in the list the viewer came from (Live TV as filtered, the guide, else the channel's category). Legacy goes the other way; Modern follows television remotes. Presses add up and only the channel stopped at is opened, because each stream costs a provider connection. Left and Right open the channel list, OK the controls.
- Sources: each way of playing a copy is tried once, then the server tests the other copies together and the first working one plays. A source that stays silent for 20 seconds (40 through the server) counts as failed. Busy copies are never taken, and a background preview never changes source.
- Rejected: Skipping at a guessed time before the end, opening each channel passed while zapping, and a list of every channel on the page.
- Rests on: Unit tests, and browser walks with a local test file in place of every stream (working, dead and silent sources, 120 presses down the channel list, full screen, mini player, 390x800, 933x521 and 1920x1080). No real stream of each format was replayed for this change.

## 2026-12-12 · On a channel the arrows reach the controls
- Decided by: User, after using it on the TV (the arrows changed channel or opened the list, and the buttons could not be reached).
- Why: The controls were only reachable with OK, which nobody guesses; right after a channel change the arrows still changed channel although the controls were showing.
- Now: the arrows behave as on a film (Down reaches Play/Pause or the last bottom button used, never a remembered top button). CH+/CH- change channel, OK opens the channel list while the controls are hidden, and the bottom row keeps next channel, previous channel and the channel list.
- Replaces: "Channels" in the entry of 2026-12-11, where Up/Down changed channel and Left/Right opened the list.
- Rests on: A browser walk with a local test file in place of the stream (arrows, OK, CH+, the Channels button, the zap-then-Down case) and the film flow run again.

## 2026-12-12 · Channel names as people write them, and a channel banner in the player
- Decided by: User ("on peut améliorer l'affichage du nom de la chaîne ?"), choosing the names themselves and the top of the player.
- Why: Providers write "Paris.Premiere", "France2", "beIN:Sport2.QHD", "NEW:Al.Jazeera", "MBC:MBC1"; the player only showed the name small with "Live" under it, and the programme was at the bottom.
- Now: the server tidies channel names (dots and underscores become spaces, a number glued to a word is set apart, "QHD"/"QSD" go, shelf tags such as NEW:/KID: go, a brand tag repeated in the name goes, "Canal+Sport" becomes "Canal+ Sport"; names in capitals such as TF1, DAZN2, M6 stay). Copies that differed only by such a tag are one channel with backups (1,040 channels became 906 on the test copy); favourites, history and the admin's channel edits follow through the old keys. On a channel the top of the player shows the logo, the name in large type and the programme on now with its times and progress; it shows again after each channel change.
- Rests on: Unit tests on real name patterns and on the merge with its old keys, the server tests, a rebuild of the test copy's catalogue (guide links kept for TF1, France 2, France 5, ARTE, Paris Premiere), and browser captures at 1280x720, 1920x1080 and 412x860.

## 2026-12-12 · On a channel Right opens the channel list, OK shows the controls
- Decided by: User, on the TV ("repasse sur OK pour activer les boutons et droite pour afficher la liste des chaînes").
- Why: OK is the key people press to bring the controls back; the channel list is easier to guess on the arrow that points to where it opens.
- Now: controls hidden on a channel, Right (Left in right-to-left languages) opens the channel list; OK, Up, Down and Left show the controls as on a film. Once the controls show, the arrows move along the buttons.
- Replaces: OK opening the channel list in the entry "On a channel the arrows reach the controls" of the same day.
- Rests on: The browser walk run again (OK, Right with controls hidden and showing, CH+, the Channels button, Back).
