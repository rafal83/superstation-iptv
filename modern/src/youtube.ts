// Identify the embedding site without sending its path, query or profile information.
// Override the document's no-referrer policy only for the YouTube player.
export function youtubeEmbed(id: string, origin: string, language: string, preview = false, muted = false) {
  const params = new URLSearchParams({ origin, autoplay: '1', playsinline: '1', rel: '0', hl: language });
  if (preview) for (const [name, value] of Object.entries({ enablejsapi: '1', mute: muted ? '1' : '0', controls: '0', disablekb: '1' })) params.set(name, value);
  return {
    src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${params}`,
    referrerpolicy: 'strict-origin-when-cross-origin',
    allow: preview ? 'autoplay; encrypted-media' : 'autoplay; encrypted-media; fullscreen; picture-in-picture',
    allowfullscreen: !preview,
  };
}
