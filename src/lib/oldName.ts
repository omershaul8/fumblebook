/** The app was first called Fumblebook. What it saved under that name moves to the new one, once, when the app opens. */
export const OLD_NAME = 'fumblebook';
const NAME = 'palimpsest';
const KEYS = ['characters', 'draft', 'prefs', 'look', 'dice', 'crit'];

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function moveOldData(store: Store): void {
  for (const k of KEYS) {
    const from = `${OLD_NAME}.${k}.v1`;
    const to = `${NAME}.${k}.v1`;
    const old = store.getItem(from);
    // Anything already saved under the new name is newer, so it wins and the old copy is left alone.
    if (old === null || store.getItem(to) !== null) continue;
    try {
      store.setItem(to, old);
      store.removeItem(from);
    } catch {
      // Too full to hold both copies: make room first. The names are equally long, so it fits where the old one was.
      store.removeItem(from);
      try { store.setItem(to, old); } catch (e) { store.setItem(from, old); throw e; }
    }
  }
}

try {
  if (globalThis.localStorage) moveOldData(globalThis.localStorage);
} catch { /* storage blocked in previews */ }
