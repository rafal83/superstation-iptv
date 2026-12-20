import type { Catalog } from './catalog';
import type { Player } from './player';
import type { PersonalState } from './personal-state';
import type { Item, Profile, RecordData } from './types';
export interface Context {
  boot: RecordData; me: Profile; data: RecordData; settings: RecordData;
  catalog: Catalog; player: Player; personal: PersonalState; signal: AbortSignal;
  mount: (fn: () => void) => void;
  go: (path: string) => void; refresh: () => void; reloadMe: () => Promise<void>;
  reloadApp: () => Promise<void>;
  /** Connects this device's live updates again (after its name changed). */
  reconnect: () => void;
  open: (item: Item) => void; selectProfile: () => void;
}
