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
let youtube: Promise<any> | undefined;
/** One API loader shared by background previews and the full-screen trailer player. */
export function youtubeAPI() {
  const global = window as any;
  if (global.YT?.Player) return Promise.resolve(global.YT);
  if (!youtube) youtube = new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = 'https://www.youtube.com/iframe_api'; script.async = true;
    const previous = global.onYouTubeIframeAPIReady;
    const fail = () => { clearTimeout(timeout); script.remove(); global.onYouTubeIframeAPIReady = previous; youtube = undefined; reject(new Error('trailer')); };
    const timeout = setTimeout(fail, 12000);
    global.onYouTubeIframeAPIReady = () => { clearTimeout(timeout); previous?.(); resolve(global.YT); };
    script.onerror = fail; document.head.append(script);
  });
  return youtube;
}
