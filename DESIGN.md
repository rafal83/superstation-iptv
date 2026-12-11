---
name: Superstation Modern
description: A cinematic, remote-first interface with quiet operational screens.
colors:
  background: '#080808'
  surface: '#161616'
  raised: '#242424'
  text: '#ffffff'
  secondary: '#b3b3b3'
  accent: '#e50914'
  border: '#323232'
typography:
  body:
    fontFamily: 'Schibsted, system-ui, sans-serif'
    fontSize: '1rem'
    lineHeight: 1.5
  display:
    fontFamily: 'Schibsted, system-ui, sans-serif'
    fontSize: '4.25rem'
    fontWeight: 650
    lineHeight: 1.05
    letterSpacing: '-0.03em'
rounded:
  control: '10px'
  surface: '14px'
spacing:
  compact: '8px'
  control: '12px'
  related: '16px'
  section: '32px'
---

## Overview

Modern is an operational media application. Real artwork supplies the visual character; the interface makes selection and playback clear. Use deep black surfaces, vivid cinematic red and white controls. The Modern palette follows the requested Netflix-inspired colour direction; the saved Legacy brand configuration remains unchanged.

## Colors

The dark ground supports viewing in a dim room. Red is kept for the primary action, playback progress and the brand. Selection is neutral: a raised grey tile in the menu, a white underline on tabs, a filled white circle for saved states, a white dash in the carousel. White focus outlines remain distinct from selected states. White button labels on #e50914 have 4.79:1 contrast; the primary hover colour is the darker #c90812. Secondary text must remain readable over artwork; on banners, words sit on the ground beside the picture, which dissolves into it; use directional image scrims instead of blur. State colours communicate errors or status, never decoration.

## Typography

Use the bundled Schibsted font throughout. Hero titles use the display scale; task headings use 2–2.5rem. Button labels and poster titles remain readable at TV distance. Long titles can occupy two lines. All authored words come from language dictionaries; media names remain provider data.

## Layout

A compact, expanding rail contains primary destinations. Secondary features are grouped on More. On phones, a five-destination bottom dock remains available while browsing; the drawer is optional. Profile settings contain the interface-language selector. Preferences use section tabs rather than one long form.

Horizontal lists and catalogue grids share CSS geometry tokens with the virtual renderer. Rows on Home and related titles use landscape 16:9 cards whose picture carries the title (the titled TMDB backdrop, else the backdrop with the title's lettering, else its name), so nothing is printed under them. Catalogue grids keep portrait posters with their facts. TV, desktop and mobile layouts must be checked with real catalogue artwork.

Profile settings expose Compact (80%), Balanced (90%) and Large (100%) interface sizes through the shared profile preference. Compact reduces typography, poster/live column cells to 160px, row height, hero height and padding, with 44px minimum action targets. Channel logos keep a landscape format within that shared column system. Profile fields share a row on wide screens and stack on phones. Avoid oversized controls solely because the screen is a TV.

Live metadata describes the current EPG programme: title, start/end times, duration and elapsed progress. A channel never receives a fictional total runtime. Keep unavailable guide information explicit.

## Elevation & Depth

Use surface contrast and a full border for operational panels. Limit shadows to genuinely floating surfaces. No decorative blur or coloured halo.

## Shapes

Controls use 10px radii, surfaces 14px, and artwork 8px. Authored SVG icons share a consistent stroke; only Play is filled. Circles are for icon-only actions.

## Components

Primary actions have a solid accent fill and are the only worded button on a banner; they name the episode they start. The others are borderless circles that show their label when focused or hovered, and keep it printed underneath on phones. Occasional actions (queue, watch party, follow, downloads) are in a labelled options dialog. Below the banner, a title's episodes, related titles and details are tabs; a title's lettering replaces its heading when TMDB has it, with its name kept as alternative text. Keyboard focus uses a 3–4px outline, with a small poster scale change. Remote focus must remain visible and restore by route and list index. Saved lists, likes, dislikes, queues and followed series have persistent icon and aria-pressed states, with the label read by assistive technology at all times. Optimistic changes roll back on failure. Navigation transitions last 180ms; opening a poster into its detail backdrop lasts 260ms. Interrupt motion on a new command and honour both system and profile reduced-motion preferences. Dialogs protect focus only for interrupted tasks; drawers and settings stay navigable without a pointer.

Detail arrival focuses Play/Resume/Watch live. On a title's page, Down goes from the actions to the active tab, then into its section; Up returns the same way. In content, Up/Down never enter the primary rail: Up from the first catalogue row reaches the filters. Only the horizontal edge towards the rail opens it (Left in LTR, Right in RTL). In the TV rail, Up/Down remain within the menu. Confirming a destination with Enter/OK, Right or a click closes the menu and focuses its first content item, including when reselecting the active destination. Category and sort choices remain; returning from a detail or reloading restores catalogue position. Background rendering must never take focus away from a menu the user is still navigating. Short TV webviews keep every menu destination and the profile visible without scrolling the rail.

The featured carousel contains six films/series with discreet dashes at the bottom, without a visible counter or previous/next buttons. The banner is its own focus target: Left/Right change titles and stop at each end (Left from the first opens the menu, Right from the last reaches the actions), Down enters the media actions, Up reaches the header and OK opens details. Indicators remain clickable and touch devices can swipe. Artwork moves for 300ms without moving foreground controls. Row pagination scrolls continuously for 280ms. The rows below are the profile's own lists, managed on one flat page (name, contents, then Up/Down/Edit/Remove circles) and added from there or from a catalogue page's current category and order. Live detail backgrounds request sound by default and reuse the stream when promoted into the main player without a second connection; films/series use a trailer instead.

Profile section tabs have padded focus targets; Left/Right move between them, OK activates a section while retaining its tab focus, Down enters its controls and Up from the first controls returns to the active tab. Administration shares those controls and spacing, with grouped secondary navigation and a section selector on phones. Its profile list uses compact rows and an edit dialog. Statistics use localized totals and tables; errors use a filterable list, resolution actions and readable details. Raw API objects are never the main report view.

During playback, controls hide after five seconds of inactivity even when a button held focus; every navigation key renews a single timer. Hidden controls are inert. Left/Right on the video seek ten seconds immediately, including when controls were hidden; Down enters the toolbar, Up reaches the timeline and OK restores controls. Paused playback and dialogs retain controls. The toolbar remains one row, with disabled/hidden unavailable options and readable focus labels for icons. The timeline thumb indicates focus instead of an outline around the whole range; live channels keep programme progress without a finite seek timeline. Mini playback exposes Return in the video and header; Back expands it without restarting playback.

Offers during playback (Skip intro, Skip credits, next episode) stand at the bottom end side, above the controls and never under them, and take the focus only when nobody is using the controls. One is shown at a time. Back closes the next-episode card before it closes the player. The channel list is a full-height panel at the end side, so the channel being watched stays visible; the focused channel is a solid white row, the one playing has its name in red. A short label on artwork (`poster-badge`) is reserved for new episodes.

The guide uses one shared time axis with exactly clipped programme blocks, a now marker, channel search, category and favourite-only filters, and bounded channel pages. Filters persist per profile. Its channel column remains visible during horizontal scrolling and its time header remains visible during vertical scrolling. Search clear is a real focusable control rather than an inaccessible native decoration. Dialogs close with Back/Esc or their Back action; no close cross is used.

New application builds are detected automatically; an idle catalogue/home scene can reload, while players, dialogs and forms defer it. Profile device settings provide an explicit refresh. Refresh replaces only the Modern shell cache after fresh assets are available, retaining downloaded media, Legacy caches, the session and navigation context.

## Do's and Don'ts

- Retain focus, selections and unsaved form values during language changes.
- Keep profile controls and every primary navigation target visible at supported sizes.
- Use real art and real API state.
- The featured title may have a delayed background trailer with sound enabled by default, as explicitly requested by the user. Preserve readable foreground copy, aligned Back/pause/sound controls on detail pages and the poster fallback; suspend it offscreen or behind the player and respect reduced motion/data saver. If a browser denies audible autoplay, retry muted and retain an explicit sound action.
- Do not add a permanent language selector, decorative text above headings, imitation proof, unrelated autoplaying decoration or a new identity for each screen.
