import { normalizeCharacter } from './character';
import { repairLevels } from './levelup';
import type { Character } from './types';

const KEY = 'fumblebook.characters.v1';

/** localStorage when the page may use it (it can be blocked inside previews); otherwise memory only. */
function getStore(): Storage | null {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    s.setItem(`${KEY}.probe`, '1');
    s.removeItem(`${KEY}.probe`);
    return s;
  } catch {
    return null;
  }
}

const store = getStore();
let memory: Character[] = [];

export const storageAvailable = store !== null;

export function loadCharacters(): Character[] {
  if (!store) return memory;
  try {
    const raw = store.getItem(KEY);
    return raw ? (JSON.parse(raw) as unknown[]).map(normalizeCharacter).map(repairLevels) : [];
  } catch {
    return [];
  }
}

export function saveCharacters(list: Character[]): void {
  memory = list;
  if (!store) return;
  try {
    store.setItem(KEY, JSON.stringify(list));
  } catch {
    /* quota or blocked: keep the in-memory copy */
  }
}
