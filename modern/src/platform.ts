// Samsung's remote keeps its number keys unless the app asks for them.
export function claimDigitKeys(host: Record<string, any> = window) { for (let n = 0; n <= 9; n++) try { host.tizen?.tvinputdevice?.registerKey(String(n)); } catch { /* A remote without number keys. */ } }
/** Samsung TVs keep the channel buttons to themselves until a page asks for them. */
export function claimChannelKeys(host: Record<string, any> = window) { for (const name of ['ChannelUp', 'ChannelDown', 'PreviousChannel']) try { host.tizen?.tvinputdevice?.registerKey(name); } catch { /* A remote without this button. */ } }
/** TV bridges also identify Android WebViews whose user agent looks like a desktop browser. */
export function isTelevision(userAgent = navigator.userAgent, host: Record<string, any> = window) {
  return !!(host.TvApp || host.tizen?.application || host.PalmSystem || host.webOS)
    || /Tizen|SMART-TV|SmartTV|Web0S|webOS|BRAVIA|AFT[A-Z]|GoogleTV|Google TV|Android TV|AndroidTV|SHIELD|HbbTV|MIBOX/i.test(userAgent);
}
/** A phone or tablet: a touch screen with no mouse. */
export function isTouch() { try { return matchMedia('(hover: none) and (pointer: coarse)').matches; } catch { return false; } }
/** iPhone and iPad: no install prompt, but Share → Add to Home Screen. */
export function isApple(userAgent = navigator.userAgent) { return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1); }
