# Superstation Modern

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Household members choose a film, episode or channel from a sofa using a TV remote. The same account is also used on computers, tablets and phones. Different profiles have different content, audio, subtitle and parental preferences.

Modern is meant for any installation, not one known household. Someone who has never spoken to the authors installs the Docker image, adds their own providers and shares it with their own household. First launch, wording, defaults and error messages must make sense to them without help.

## Product Purpose

Modern is an independent presentation of the existing self-hosted IPTV service: live channels, films, series, guide and recordings from the household's own providers, in a browser, with nothing to install on each device.

It succeeds when a household member can identify the selected item, start playback, return to the same position, and reach secondary tools without losing focus. Mobile navigation remains visible. Changing interface language preserves form values, playback and open dialogs.

## Positioning

One self-hosted server turns a household's own providers into a single merged catalogue that every browser in the home can open. Playlists and accounts are set up once, duplicates become backup copies, and each person has a profile.

Modern and Legacy coexist by choice. Modern puts television and viewing comfort first. Legacy keeps the advanced functions. A missing advanced function in Modern is therefore not a defect in itself, and Modern is not working towards replacing Legacy.

## Operating Context

- The main setting is a television several metres away, driven by a remote: directions, OK and Back. Some TV browsers give the page a short window, such as 933x521.
- The same installation is opened on computers, tablets and phones, including through an Android wrapper that relies on the Legacy Back handshake.
- Catalogues come from providers and are uneven: thousands of titles, missing artwork, missing descriptions, inconsistent names. TMDB fills in details only when the installation has it enabled.
- Each provider limits simultaneous connections, so a preview or playback that opens a stream has a real cost.
- An administrator configures providers, profiles and limits; the other profiles only watch.

## Capabilities and Constraints

- Both interfaces use the same backend, sessions, profiles, favourites, history and provider configuration. The browser code lives in `modern/`; only translation JSON may be reused from `web/`.
- TV remote navigation is primary. Every task must also work with touch and a keyboard.
- Use only real API data. Preserve existing business rules and authentication.
- Every interface message belongs in language JSON. English is the fallback; all existing Legacy languages must remain discoverable.
- The interface language selector appears only in the profile settings. Content, audio and subtitle languages stay separate.
- Keep rendering bounded for large catalogues. Avoid blur, decorative video and expensive animation on TV hardware. The featured and title-page previews are the exception the owner asked for; they stop offscreen and respect reduced motion and data saver.
- Never assume a particular provider, language, catalogue size, artwork source or brand name.

## Brand Commitments

- Use a dark cinematic identity with vivid red accents and real catalogue artwork.
- Show the brand name configured by the installation, never a fixed one.

## Evidence on Hand

- The public screenshots in `docs/screenshots/` use invented titles and generated artwork. They predate the current Modern home and title pages.
- `modern/decisions.md` records who made each interface decision and what it rests on.
- Local test data in `.local-test/` comes from a real installation. It is ignored by git and must never appear in public captures, documentation or tests.
- There are no testimonials, usage figures or user studies. Do not write any.
- The owner reported on 2026-12-11 that Modern runs smoothly and works well on their own TV. Skip intro, the next-episode card, channel changing and the people pages came later and have only been checked in a desktop browser.

## Product Principles

1. The sofa comes first: if a choice helps a mouse but hurts a remote, the remote wins.
2. Watching comes before managing. The main action is obvious; occasional tools stay one step away.
3. Never lose someone's place: focus, position, filters and unsaved values survive navigation.
4. Work for strangers: a good result must not depend on one household's data, screens or habits.
5. Say what is true: missing data is shown as missing, never filled with something plausible.

## Accessibility & Inclusion

No special need was identified beyond the product rules: everything works with remote, keyboard and touch, text stays readable from a distance, focus is always visible, reduced motion is respected, and right-to-left languages are supported.

## Ethical stance

Preserve the household's explicit playback and privacy settings. Do not invent recommendations, activity, urgency or unavailable content. Explain destructive actions before committing them. Do not send copied test data back to production.
