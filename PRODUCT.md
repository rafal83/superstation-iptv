# Superstation Modern

## Users

Household members choose a film, episode or channel from a sofa using a TV remote. The same account is also used on computers, tablets and phones. Different profiles have different content, audio, subtitle and parental preferences.

## Product

Modern is an independent presentation of the existing self-hosted IPTV service. Legacy remains available. Both use the same backend, sessions, profiles, favourites, history and provider configuration. The browser code lives in `modern/`; only translation JSON may be reused from `web/`.

## Constraints

- TV remote navigation is primary. Every task must also work with touch and a keyboard.
- Use a dark cinematic identity with vivid red accents, real catalogue artwork and the household's configured brand name.
- Use only real API data. Preserve existing business rules and authentication.
- Every interface message belongs in language JSON. English is the fallback; all existing Legacy languages must remain discoverable.
- The interface language selector appears only in the profile settings. Content, audio and subtitle languages stay separate.
- Keep rendering bounded for large catalogues. Avoid blur, decorative video and expensive animation on TV hardware.

## Ethical stance

Preserve the household's explicit playback and privacy settings. Do not invent recommendations, activity, urgency or unavailable content. Explain destructive actions before committing them. Do not send copied test data back to production.

## Success

A household member can identify the selected item, start playback, return to the same position, and reach secondary tools without losing focus. Mobile navigation remains visible. Changing interface language preserves form values, playback and open dialogs.
