export type Collection = { source: 'saved' | 'liked' | 'channels'; type: 'movie' | 'show' };
export function readCollection(profile: string, params = new URLSearchParams()): Collection {
  let saved: any = {}; try { saved = JSON.parse(localStorage.getItem('superstation.modern.collection.' + profile) || '{}'); } catch {}
  const source = params.get('collection') || saved?.source, type = params.get('type') || saved?.type;
  return { source: ['liked', 'channels'].includes(source) ? source : 'saved', type: type === 'show' ? 'show' : 'movie' };
}
export function writeCollection(profile: string, value: Collection) { try { localStorage.setItem('superstation.modern.collection.' + profile, JSON.stringify(value)); } catch {} }
export function collectionKeys(data: Record<string, any>, source: Collection['source']): string[] {
  return source === 'channels' ? data.favs || [] : source === 'liked' ? Object.entries(data.ratings || {}).filter(([, value]) => Number(value) > 0).map(([k]) => k) : data.list || [];
}
