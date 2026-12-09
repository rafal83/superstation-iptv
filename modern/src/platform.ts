/** TV bridges also identify Android WebViews whose user agent looks like a desktop browser. */
export function isTelevision(userAgent = navigator.userAgent, host: Record<string, any> = window) {
  return !!(host.TvApp || host.tizen?.application || host.PalmSystem || host.webOS)
    || /Tizen|SMART-TV|SmartTV|Web0S|webOS|BRAVIA|AFT[A-Z]|GoogleTV|Google TV|Android TV|AndroidTV|SHIELD|HbbTV|MIBOX/i.test(userAgent);
}
