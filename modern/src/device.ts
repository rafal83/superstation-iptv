// What belongs to this device rather than the profile: its name, and how much of the catalogue it keeps.
import { isTelevision } from './platform';
const NAME = 'superstation.modern.deviceName', LITE = 'superstation.modern.liteCatalog';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const local = (): Store | undefined => { try { return localStorage; } catch { return undefined; } };
const read = (k: string, store = local()) => { try { return store?.getItem(k) ?? null; } catch { return null; } };
const write = (k: string, v: string | null, store = local()) => { try { if (v === null) store?.removeItem(k); else store?.setItem(k, v); } catch { /* Private mode: not kept. */ } };
export function defaultDeviceName(tv = isTelevision()) { return tv ? 'Superstation Modern TV' : 'Superstation Modern'; }
/** The name other devices see in "Play on…" and the remote. */
export function deviceName(store = local()) { return (read(NAME, store) || '').trim().slice(0, 40) || defaultDeviceName(); }
export function setDeviceName(name: string, store = local()) { write(NAME, name.trim().slice(0, 40) || null, store); }
/**
 * The light catalogue: about half the size, no backdrops, films' addresses fetched when played. On by itself on a TV,
 * where memory is short; a choice anywhere.
 */
export function liteCatalog(store = local(), tv = isTelevision()) { const v = read(LITE, store); return v === null ? tv : v === '1'; }
export function setLiteCatalog(on: boolean, store = local()) { write(LITE, on ? '1' : '0', store); }
