// How subtitles look (Settings → Playback → Subtitle style): size, colour, background, edge and font, the same choice
// as Legacy's (prefs.subStyle), applied to the video's own subtitles through ::cue.
import { el, field, modal, select, button } from './dom';
import { t } from './i18n';
import type { RecordData } from './types';
export type SubStyle = { size: number; color: string; bg: string; edge: string; font: string };
export const DEFAULT_STYLE: SubStyle = { size: 100, color: '#ffffff', bg: 'rgba(0,0,0,0.6)', edge: 'shadow', font: 'sans' };
const EDGES: Record<string, string> = { shadow: '0 2px 4px rgba(0,0,0,.9)', outline: '-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000,1px 1px 0 #000', raised: '1px 1px 0 #000,2px 2px 0 #000', none: 'none' };
const FONTS: Record<string, string> = { sans: 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif', serif: 'Georgia,"Times New Roman",serif', mono: '"Courier New",monospace', casual: '"Comic Sans MS","Comic Neue",cursive' };
/** Only what is known, so a value written by hand can't reach the page's CSS. */
export function subStyleOf(prefs: RecordData = {}): SubStyle {
  const s = { ...DEFAULT_STYLE, ...(prefs.subStyle || {}) };
  const size = Math.max(50, Math.min(250, Number(s.size) || 100));
  const color = /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : DEFAULT_STYLE.color;
  const bg = /^rgba\(0,0,0,(0|0?\.\d+|1)\)$/.test(String(s.bg).replace(/\s/g, '')) ? String(s.bg).replace(/\s/g, '') : DEFAULT_STYLE.bg;
  return { size, color, bg, edge: s.edge in EDGES ? s.edge : 'shadow', font: s.font in FONTS ? s.font : 'sans' };
}
export function subStyleCss(style: SubStyle, selector = 'video::cue') {
  return `${selector}{font-size:${style.size}%;color:${style.color};background-color:${style.bg};text-shadow:${EDGES[style.edge]};font-family:${FONTS[style.font]}}`;
}
/** Puts the profile's subtitle style on every video of the page. */
export function applySubStyle(prefs: RecordData = {}) {
  let sheet = document.getElementById('subtitle-style') as HTMLStyleElement | null;
  if (!sheet) { sheet = el('style', { id: 'subtitle-style' }); document.head.append(sheet); }
  sheet.textContent = subStyleCss(subStyleOf(prefs));
}
/** The dialog: each change shows in the preview and is saved at once (save gets the whole style). */
export function subtitleStyleDialog(prefs: RecordData, save: (style: SubStyle) => Promise<unknown>) {
  const style = subStyleOf(prefs);
  return modal('subStyle.title', body => {
    const sample = el('span', { content: t('subStyle.sample') }), preview = el('div', { class: 'sub-preview' }, sample);
    const paint = () => { sample.style.cssText = `font-size:${1.25 * style.size / 100}rem;color:${style.color};background:${style.bg};text-shadow:${EDGES[style.edge]};font-family:${FONTS[style.font]}`; };
    const choice = <K extends keyof SubStyle>(key: K, label: string, options: [string, string][]) => field(label, select(label, options.map(([value, text]) => ({ value, label: text })), String(style[key]), v => { (style as any)[key] = key === 'size' ? Number(v) : v; paint(); return save({ ...style }); }));
    body.append(preview, el('div', { class: 'sub-style-fields' },
      choice('size', 'subStyle.size', [['75', 'subStyle.small'], ['100', 'subStyle.normal'], ['130', 'subStyle.large'], ['165', 'subStyle.xlarge'], ['200', 'subStyle.huge']]),
      choice('color', 'subStyle.color', [['#ffffff', 'subStyle.white'], ['#ffeb3b', 'subStyle.yellow'], ['#00e5ff', 'subStyle.cyan'], ['#69f0ae', 'subStyle.green']]),
      choice('bg', 'subStyle.background', [['rgba(0,0,0,0)', 'subStyle.none'], ['rgba(0,0,0,0.4)', 'subStyle.light'], ['rgba(0,0,0,0.6)', 'subStyle.medium'], ['rgba(0,0,0,0.9)', 'subStyle.solid']]),
      choice('edge', 'subStyle.edge', [['shadow', 'subStyle.shadow'], ['outline', 'subStyle.outline'], ['raised', 'subStyle.raised'], ['none', 'subStyle.none']]),
      choice('font', 'subStyle.font', [['sans', 'subStyle.sans'], ['serif', 'subStyle.serif'], ['mono', 'subStyle.mono'], ['casual', 'subStyle.casual']])),
      button('subStyle.reset', async () => { Object.assign(style, DEFAULT_STYLE); paint(); for (const s of Array.from(body.querySelectorAll('select'))) { const key = s.closest('[data-field]')?.getAttribute('data-field') || ''; const k = ({ 'subStyle.size': 'size', 'subStyle.color': 'color', 'subStyle.background': 'bg', 'subStyle.edge': 'edge', 'subStyle.font': 'font' } as Record<string, keyof SubStyle>)[key]; if (k) s.value = String(style[k]); } await save({ ...style }); }, 'refresh'));
    paint();
  });
}
