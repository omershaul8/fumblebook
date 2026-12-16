export type Edition = '2014' | '2024';
export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';
export type Recharge = 'short' | 'long' | 'dawn';
/** 0 = not proficient, 1 = proficient, 2 = expertise. */
export type ProfLevel = 0 | 1 | 2;

export interface ClassEntry {
  name: string;
  level: number;
  hitDie: number; // 6, 8, 10 or 12
  hitDiceUsed: number;
}

export interface Attack {
  id: string;
  name: string;
  ability: Ability;
  proficient: boolean;
  bonus: number; // magic or other flat bonus to hit and damage
  damage: string; // e.g. "1d8"
  damageType: string;
  range: string;
  properties: string;
  mastery: string; // 2024 rules only
}

export interface Spell {
  id: string;
  name: string;
  level: number; // 0 = cantrip
  concentration: boolean;
  ritual: boolean;
  prepared: boolean;
}

export interface ArmorInfo {
  category: 'Light' | 'Medium' | 'Heavy' | 'Shield';
  base: number;
  dex: boolean;
  maxDex: number | null;
}

export interface Item {
  id: string;
  name: string;
  qty: number;
  weight: number; // per item, lb
  equipped: boolean;
  attuned: boolean;
  /** Armor or shield: equipping it changes AC on created characters. */
  armor?: ArmorInfo;
  /** The rules item it came from, for the item card (looked up in the character's edition). */
  srdId?: string;
  /** Player's own notes on the item. */
  notes?: string;
}

/** Class rule for AC without armor, e.g. Barbarian 10 + DEX + CON. */
export interface UnarmoredDefense {
  name: string;
  base: number;
  abilities: Ability[];
  shieldAllowed: boolean;
}

export interface Feature {
  id: string;
  name: string;
  source: string;
  description: string;
  usesMax: number; // 0 = not limited
  usesUsed: number;
  recharge: Recharge;
}

export interface Slot {
  max: number;
  used: number;
}

export interface Character {
  id: string;
  edition: Edition;
  name: string;
  species: string;
  background: string;
  classes: ClassEntry[];
  abilities: Record<Ability, number>;
  saveProfs: Ability[];
  skills: Record<string, ProfLevel>;
  jackOfAllTrades: boolean;
  otherProfs: string;
  hp: { max: number; current: number; temp: number };
  ac: number;
  speed: number;
  initiativeBonus: number;
  conditions: string[];
  exhaustion: number;
  inspiration: boolean;
  deathSaves: { successes: number; failures: number };
  attacks: Attack[];
  masteries: string;
  defenses: { resistances: string; immunities: string; vulnerabilities: string; acNotes: string };
  turn: { action: boolean; bonus: boolean; reaction: boolean; movement: boolean };
  spellcasting: {
    ability: Ability | '';
    slots: Slot[]; // index 0 = 1st level … index 8 = 9th level
    pact: Slot & { level: number };
    concentration: string;
  };
  spells: Spell[];
  items: Item[];
  coins: { cp: number; sp: number; ep: number; gp: number; pp: number };
  features: Feature[];
  notes: { backstory: string; session: string; npcs: string; quests: string };
  updatedAt: number;
  /**
   * Made with the character creator: fields the rules set (AC, speed, max HP, features, scores, proficiencies…)
   * are read-only and AC is worked out from equipped armor.
   */
  locked?: boolean;
  unarmored?: UnarmoredDefense | null;
  /** Where the base speed comes from, e.g. "Hill Dwarf". */
  speedSource?: string;
  /**
   * Where each proficiency came from, keyed "save:str", "skill:athletics", "expertise:stealth", "armor:Light Armor",
   * "weapon:Martial Weapons", "tool:Thieves' Tools", "language:Elvish".
   */
  profSources?: Record<string, string[]>;
}
