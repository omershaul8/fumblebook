import { describe, expect, it } from 'vitest';
import { newCharacter } from './character';
import { checkNeeds } from './prereq';
import type { Character } from './types';

const hero = (over: Partial<Character> = {}): Character => ({
  ...newCharacter('2014'), locked: true, species: 'High Elf', background: 'Soldier', abilities: { str: 16, dex: 13, con: 12, int: 8, wis: 10, cha: 10 }, skills: { athletics: 1 },
  classes: [{ name: 'Fighter', classId: 'fighter', subclass: 'Champion', subclassId: 'champion', level: 7, hitDie: 10, hitDiceUsed: 0 }],
  profSources: { 'armor:Medium Armor': ['x'], 'weapon:Martial Weapons': ['x'], 'tool:Smith’s Tools': ['x'] },
  features: [{ id: 'a', name: 'Fighting Style: Archery', source: 'Fighter', description: '', usesMax: 0, usesUsed: 0, recharge: 'long' }], ...over,
});
const verdict = (text: string, c = hero()) => { const v = checkNeeds(c, [text]); return v.no.length ? 'no' : v.ask.length ? 'ask' : 'yes'; };

describe('requirements in words', () => {
  it.each([
    ['Elf', 'yes'], ['Elf (High)', 'yes'], ['Elf or Half-Elf', 'yes'], ['Half-Elf', 'no'], ['Half-Orc, Human', 'no'], ['Dwarf, Gnome, or Elf', 'yes'], ['Elf (Drow)', 'ask'],
    ['Str 13', 'yes'], ['Cha 13+', 'no'], ['Strength or Charisma 13 or higher', 'yes'], ['Intelligence or Wisdom 13 or higher', 'no'], ['4th level', 'yes'], ['Level 8', 'no'], ['7th Level or Higher.', 'yes'],
    ['5th-level Fighter', 'yes'], ['9th-level fighter', 'no'], ['Fighter level 7', 'yes'], ['Warlock level 2', 'no'], ['5th level Fighter (Champion)', 'yes'], ['5th-level Harpooner', 'ask'],
    ['Fighter or Paladin Class', 'yes'], ['Paladin', 'no'], ['Sorcerer, Warlock, or Wizard Class', 'no'],
    ['Medium Armor Training', 'yes'], ['Proficiency with heavy armor', 'no'], ['Shield Training', 'no'], ['Proficiency with a martial weapon', 'yes'], ['Proficiency in the Athletics skill', 'yes'], ['Proficiency in Stealth or Athletics', 'yes'], ['Proficiency with smith’s tools', 'yes'], ['proficiency with tetherhooks', 'ask'],
    ['The ability to cast at least one spell', 'no'], ['Spellcasting or Pact Magic Feature', 'no'], ['Archery feature', 'yes'], ['Grappler feat', 'no'], ['Soldier Background', 'yes'], ['Proficiency Bonus is higher than +2', 'yes'],
    ['Tidewrack Campaign', 'ask'], ['Elf, Tidewrack Campaign', 'ask'], ['Dwarf, Tidewrack Campaign', 'no'], ['Can’t have another dragonmark feat', 'ask'], ['', 'yes'],
  ])('%s: %s', (text, want) => expect(verdict(text)).toBe(want));
  it('a caster and a known spell', () => {
    const c = hero({ classes: [{ name: 'Wizard', classId: 'wizard', level: 1, hitDie: 6, hitDiceUsed: 0 }], spells: [{ id: 's', name: 'Light', level: 0, concentration: false, ritual: false, prepared: true }] });
    expect(['Spellcasting feature', 'the ability to cast a spell', 'Light cantrip', 'Fireball spell'].map((t) => verdict(t, c))).toEqual(['yes', 'yes', 'yes', 'no']);
  });
});
