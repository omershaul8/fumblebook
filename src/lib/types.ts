import type { Note } from './notes';
import type { LogEntry } from './dice';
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
  /** Rules class id ("wizard"), set by the creator and level up. */
  classId?: string;
  subclass?: string;
  subclassId?: string;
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
  /** The inventory item this attack comes from; it changes and goes with the item. */
  itemId?: string;
}

export interface Spell {
  id: string;
  name: string;
  level: number; // 0 = cantrip
  concentration: boolean;
  ritual: boolean;
  prepared: boolean;
  /** The rules spell it came from; its stats are read-only. */
  srdId?: string;
  school?: string;
  castingTime?: string;
  range?: string;
  /** "V, S, M" */
  components?: string;
  material?: string;
  duration?: string;
  description?: string;
  /** "At higher levels" / "Using a higher-level spell slot". */
  higher?: string;
  notes?: string;
  /** Cast with this ability instead of the sheet's spellcasting ability (2024 lineage spells, Magic Initiate, another class). */
  ability?: Ability;
  /** Where the spell comes from: class, species, feat, subclass… ("Added" for spells added by hand). */
  source?: string;
}

export interface ArmorInfo {
  category: 'Light' | 'Medium' | 'Heavy' | 'Shield';
  /** Base AC, or the bonus for a shield. */
  base: number;
  dex: boolean;
  maxDex: number | null;
  strMin?: number;
  stealthDis?: boolean;
}

export const ITEM_KINDS = ['weapon', 'armor', 'shield', 'gear', 'tool', 'ammunition', 'potion', 'scroll', 'ring', 'rod', 'staff', 'wand', 'wondrous', 'other'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
export const RARITIES = ['mundane', 'common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'] as const;
export type Rarity = (typeof RARITIES)[number];
export const WEAPON_PROPERTIES = ['Ammunition', 'Finesse', 'Heavy', 'Light', 'Loading', 'Range', 'Reach', 'Special', 'Thrown', 'Two-Handed', 'Versatile'] as const;
export const DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'] as const;
export type CoinUnit = 'cp' | 'sp' | 'ep' | 'gp' | 'pp';

export const RECHARGE_AMOUNTS = ['all', '1', '2', '1d3', '1d4', '1d4+1', '1d4+3', '1d6', '1d6+1', '1d6+2', '1d6+4', '1d8', '1d8+1', '1d8+2', '1d10', '1d12', '1d20', '2d4', '2d6', '2d6+3', '2d8', '2d8+4', '3d6', '4d6+2'] as const;
export const RECHARGE_TIMES = ['dawn', 'dusk', 'midnight', 'short rest', 'long rest', 'short or long rest', 'never'] as const;
export type RechargeTime = (typeof RECHARGE_TIMES)[number];

export interface ItemCharges {
  max: number;
  used: number;
  /** How many come back: "all" or dice like "1d6+1". */
  regain: string;
  when: RechargeTime;
}

/**
 * What an item changes on the character. Targets: "ac", "initiative", "speed", "saves", "save:dex", "checks",
 * "skill:stealth", "score:str", "attack", "damage", "spell-attack", "spell-dc", "prof" (proficiency bonus), "hp-level" (max HP for every level).
 * `set` makes a score at least the amount, like Gauntlets of Ogre Power (STR 19). For "speed" it is the least walking speed,
 * for "ac" the base AC without armor (before DEX).
 * "adv:" and "dis:" before "attack", "saves", "save:dex", "checks", "check:str", "skill:stealth" or "initiative" give advantage or
 * disadvantage; "dis:attacked" is disadvantage for those who attack you.
 */
export interface ItemModifier {
  target: string; amount: number; set?: boolean;
  /** Scores only: the bonus can't take the score above this. */
  max?: number;
  /** Counts only without armor or a shield, or while an item that gives a giant's strength is worn. */
  if?: 'unarmored' | 'giant-strength';
  /** Attack and damage only: counts for these weapons, which the item also makes you proficient with. */
  weapons?: string[];
  /** Counts only in this situation ("against spells"): never added to the numbers on the sheet, ticked on the roll card instead. */
  when?: string;
  /** Attack rolls: only with this item, or only with other weapons. */
  with?: 'this' | 'other';
}

/** Extra damage when an attack hits, like a Flame Tongue's fire. */
export interface OnHit {
  /** "2d6", or a plain number. */
  dice?: string;
  /** Added to the attack roll and the damage. */
  bonus?: number;
  /** Damage type; none = the weapon's own. */
  type?: string;
  /** When it counts, in words: "against a dragon". */
  when?: string;
  /** Counts by itself: on every hit, or on a natural 20. Without it the player ticks it on the roll card. */
  auto?: 'always' | 'nat20';
  /** Natural 20 only: offered, not ticked for the player. */
  ask?: boolean;
  /** A switch that stays on between rolls, like a burning blade. */
  lasting?: boolean;
  /** Charges of the item it costs. */
  charges?: number;
  /** Only one of the same group at a time. */
  group?: string;
}

export interface WeaponInfo {
  category: 'Simple' | 'Martial';
  ranged: boolean;
  damage: string; // "1d8"
  damageType: string;
  /** Two-handed damage of a versatile weapon, e.g. "1d10". */
  versatile: string;
  range: string; // "5 ft" or "80/320 ft"
  properties: string[];
  mastery: string; // 2024 rules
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
  /** Magic items that can be one of several weapons or armors: the ordinary item it is. */
  baseId?: string;
  /** Player's own notes on the item. */
  notes?: string;
  kind?: ItemKind;
  rarity?: Rarity;
  cost?: { amount: number; unit: CoinUnit } | null;
  description?: string;
  requiresAttunement?: boolean;
  /** Who can attune, e.g. "by a spellcaster". */
  attunementNote?: string;
  /** +1 to +3: added to attack and damage rolls of a weapon, or to the AC of armor or a shield. */
  magicBonus?: number;
  weapon?: WeaponInfo;
  charges?: ItemCharges | null;
  /** Bonuses the item gives the character while equipped (and attuned, if it needs it). */
  modifiers?: ItemModifier[];
  /** Extra damage: with this weapon or ammunition, or (worn items) with any weapon. */
  onHit?: OnHit[];
  /** Its lasting extra damage is switched on. */
  lit?: boolean;
  /** Advantage, situations and extra damage of the rules item were added to an item from before they existed. */
  situated?: boolean;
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
  /** Uses regained on a short rest when only a long rest gives all of them back (2024 Rage, Channel Divinity…). */
  shortRegain?: number;
  /** No limit any more (2014 Rage at level 20). */
  unlimited?: boolean;
  /** A pool of points spent in any amount (Lay on Hands): shown as a number instead of pips. */
  pool?: boolean;
  /** A free casting of this rules spell (species spells), at `spellLevel` when it is cast above its own level. */
  spellId?: string;
  spellLevel?: number;
  /** From a book in the Library, kept on the sheet so it still works when the book is switched off: */
  uses?: UsesRule;
  /** Bonuses, resistances and immunities it gives (same targets as items). */
  modifiers?: ItemModifier[];
  /** The modifiers only count sometimes, e.g. "while raging": added to numbers only while `on`. */
  when?: string;
  on?: boolean;
  hpPerLevel?: number;
  /** Rules spells it teaches, by character level. */
  spells?: { level: number; id: string }[];
  /** Ability those spells are cast with, when the feat picks one. */
  spellAbility?: Ability;
  /** Scores a feat from Lessons of the First Ones raised, to take back when it goes. */
  raised?: Partial<Record<Ability, number>>;
  /** The feature (id) this one came with, such as a feat's chosen option. */
  from?: string;
}

/** How often a feature can be used: a number, the proficiency bonus, an ability modifier, or numbers by level. */
export interface UsesRule { max: number | 'proficiency' | 'unlimited' | Ability | Record<string, number | 'unlimited'>; recharge: Recharge }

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
  turn: { action: boolean; bonus: boolean; reaction: boolean; movement: boolean;
    /** Arcane Apotheosis (2024 sorcerer 20): this turn's free Metamagic option is used. */
    freeMeta?: boolean };
  spellcasting: {
    ability: Ability | '';
    slots: Slot[]; // index 0 = 1st level … index 8 = 9th level
    pact: Slot & { level: number };
    concentration: string;
    /** Sorcerer Font of Magic: extra slots made from sorcery points per level (index 0 = 1st); they vanish on a long rest. */
    made?: number[];
    /** 2024 Sorcerous Restoration used since the last long rest. */
    restoreUsed?: boolean;
    /** 2024 Innate Sorcery is active: +1 save DC and advantage on attacks with sorcerer spells. */
    innate?: boolean;
    /** What the last spell's Metamagic does and to whom, until you clear it. */
    metaNote?: { spell: string; lines: string[] } | null;
  };
  spells: Spell[];
  items: Item[];
  coins: { cp: number; sp: number; ep: number; gp: number; pp: number };
  features: Feature[];
  notes: { backstory: string; session: string; npcs: string; quests: string };
  updatedAt: number;
  /** When the sheet was last opened (the table's "Last opened" and ribbon); older saves have none. */
  openedAt?: number;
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
  /** Rules ids of the species and lineage (created characters since v1.104). */
  speciesId?: string;
  subraceId?: string;
  /** The sheet as it was before the last level up, so it can be undone. */
  levelUndo?: { label: string; before: Character } | null;
  /** Last 50 dice rolls, newest first. */
  rollLog?: LogEntry[];
  /** Familiars, companions, mounts, summons, sidekicks and hirelings. */
  followers?: Follower[];
  /** Notes with titles and categories (replaces the old four text boxes in `notes`). */
  journal?: Note[];
  /** Headshot shown in the HP ring and on the Characters list. */
  portrait?: Portrait | null;
}

export const HEALTH_STAGES = ['healthy', 'hurt', 'bloodied', 'critical', 'down'] as const;
export type HealthStage = (typeof HEALTH_STAGES)[number];

/** Images are small square JPEG data URLs (cropped when saved). */
export interface Portrait {
  main: string;
  /** Your own picture for a health stage; stages without one use the main photo with effects. */
  stages?: Partial<Record<HealthStage, string>>;
  /** The moving version of a picture above (which is then its still frame); the file itself is kept by lib/clips.ts. */
  clips?: Partial<Record<'main' | HealthStage, Clip>>;
  /** Show the automatic health effects (default on). */
  effects: boolean;
}

/** The kept square, as shares of the clip's width and height. */
export interface ClipCrop { x: number; y: number; w: number; h: number }
/** An animated portrait: a looping video, or a moving GIF, WebP or PNG. `at`: second of a video that its still frame shows, if not the start. */
export interface Clip { id: string; video: boolean; crop: ClipCrop; at?: number }

export const FOLLOWER_KINDS = ['familiar', 'companion', 'mount', 'summon', 'sidekick', 'hireling', 'other'] as const;
export type FollowerKind = (typeof FOLLOWER_KINDS)[number];

export interface BlockEntry { n: string; d: string }
/** A stat block action; attacks have a bonus and damage dice, saves a DC. */
export interface BlockAction extends BlockEntry { atk?: number; dmg?: string; type?: string; dc?: number }

/** A creature stat block (SRD monster, spell summon or hand-made). */
export interface StatBlock {
  name: string; size: string; type: string; align: string;
  ac: number; acNote: string; hp: number; hd: string; speed: string;
  /** STR, DEX, CON, INT, WIS, CHA. */
  scores: number[];
  saves?: Partial<Record<Ability, number>>;
  skills?: Record<string, number>;
  senses: string; languages: string; cr: string; pb: number;
  vul?: string; res?: string; imm?: string; condImm?: string;
  traits: BlockEntry[]; actions: BlockAction[]; bonus?: BlockAction[]; reactions?: BlockEntry[]; legendary?: BlockEntry[];
}

export interface Follower {
  id: string;
  name: string;
  kind: FollowerKind;
  /** The SRD creature it came from, if any. */
  srdId?: string;
  /** Hirelings may have no stat block. */
  block: StatBlock | null;
  hp: { max: number; current: number; temp: number };
  conditions: string[];
  notes: string;
  /** Summoned by a spell: shown on the card; a concentration summon is flagged when your concentration ends. */
  spell?: { name: string; level: number; concentration: boolean } | null;
  /** Hirelings: job and pay, e.g. "Guard", "2 sp/day". */
  role?: string;
  pay?: string;
  /** Your own picture (square JPEG data URL), shown instead of the type emoji. */
  photo?: string;
}
