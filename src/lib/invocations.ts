// Eldritch Invocation options (SRD 5.1 for 2014, SRD 5.2.1 for 2024; CC-BY-4.0). Data from scripts/build-invocations.mjs.
import data from '../data/invocations.json';
import type { Character, Edition } from './types';

export interface Invocation {
  name: string;
  /** Warlock level needed (0 = none). */
  level: number;
  desc: string;
  /** Prerequisite as the book writes it. */
  prereq: string;
  /** Requirements in words, from books. */
  needs?: string[];
  /** Pact boon or invocation it needs (2014 "Pact of the Blade" feature, 2024 "Pact of the Blade"/"Thirsting Blade" invocation). */
  pact?: string;
  /** 2014: spell it needs (Eldritch Blast). */
  spell?: string;
  /** 2024: kind of Warlock cantrip it needs; shown, not checked. */
  cantrip?: string;
  repeatable?: boolean;
  book?: string;
}

const LISTS = data as unknown as Record<Edition, Invocation[]>;
export const PREFIX = 'Eldritch Invocation: ';

let extra: Record<Edition, Invocation[]> = { '2014': [], '2024': [] };
/** Invocations from switched-on Library books. */
export const setBookInvocations = (lists: Record<Edition, Invocation[]>): void => { extra = lists; };
/** The free rules' invocations, without Library books. */
export const freeInvocations = (ed: Edition): Invocation[] => LISTS[ed];
export const invocationList = (ed: Edition): Invocation[] => (extra[ed].length ? [...LISTS[ed], ...extra[ed]] : LISTS[ed]);
export const findInvocation = (ed: Edition, name: string): Invocation | undefined => invocationList(ed).find((x) => x.name === name);

/** Invocation names the character has, from features named "Eldritch Invocation: X". */
export function knownInvocations(c: Pick<Character, 'features'>): string[] {
  return c.features.filter((f) => f.name.startsWith(PREFIX)).map((f) => f.name.slice(PREFIX.length).trim());
}

/** 2014 pact boon from the "Pact Boon: Pact of the X" feature. */
export function pactBoon(c: Pick<Character, 'features'>): string | null {
  return c.features.find((f) => f.name.startsWith('Pact Boon: '))?.name.slice(11).trim() ?? null;
}

export interface InvocationContext {
  edition: Edition;
  warlockLevel: number;
  /** Invocations already known plus ones picked in the same step. */
  have: string[];
  /** Pact boon (2014), if any. */
  pact?: string | null;
  /** Checks requirements in words; returns what is missing. */
  lacks?: (needs: string[]) => string[];
  /** SRD ids of known spells. */
  spells: string[];
}

/** Does the warlock meet the prerequisite? Returns null when yes, else what is missing. */
export function invocationNeeds(inv: Invocation, x: InvocationContext): string | null {
  if (inv.level > x.warlockLevel) return `Warlock level ${inv.level}`;
  if (inv.pact && !x.have.includes(inv.pact) && x.pact !== inv.pact) return inv.pact;
  if (inv.spell && !x.spells.includes(inv.spell)) return inv.spell === 'eldritch-blast' ? 'the Eldritch Blast cantrip' : inv.spell;
  if (inv.needs && x.lacks) return x.lacks(inv.needs).join(', ') || null;
  return null;
}

/**
 * Invocations that can be picked now: qualifying, and not already known (unless repeatable).
 * `picks` are this step's own picks; they stay listed so they can be unticked.
 */
export function invocationOptions(x: InvocationContext, known: string[], picks: string[]): Invocation[] {
  return invocationList(x.edition).filter((inv) => picks.includes(inv.name)
    || ((inv.repeatable || !known.includes(inv.name)) && !invocationNeeds(inv, x)));
}

/** Text for the info pop-up: prerequisite line plus rules text. */
export function invocationText(inv: Invocation): string {
  return (inv.prereq ? `Prerequisite: ${inv.prereq}.\n` : '') + inv.desc;
}
