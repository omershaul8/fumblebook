import type { Character } from '../lib/types';

/** Mutate a copy of the character; the sheet saves the result. */
export type Edit = (fn: (draft: Character) => void) => void;
/** Replace the character with a new value (for the pure rule helpers like longRest). */
export type Replace = (next: Character) => void;

export interface TabProps {
  c: Character;
  edit: Edit;
  replace: Replace;
}
