// Builds src/data/magic-items-2014.json and -2024.json: every magic item of the free rules, ready for the item list.
// 2014 from 5e-bits/5e-database (SRD 5.1), 2024 from the SRD 5.2.1 Markdown conversion
// (github.com/oldmanumby/dnd.srd.5.2.1). Both CC-BY-4.0. Items that come in kinds ("Belt of Giant Strength",
// "Weapon, +1, +2, or +3") get one entry per kind.
// Usage: node scripts/build-magic-items.mjs <5e-SRD-Magic-Items.json (2014)> <Magic_Items_Each folder>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { joinWords } from './srd-fixes.mjs';

const [json14, dir24] = process.argv.slice(2);
if (!json14 || !dir24) throw new Error('Pass the 2014 magic items JSON and the Magic_Items_Each folder');
const read = (p) => readFileSync(p, 'utf8');
const data = (f) => new URL(`../src/data/${f}`, import.meta.url);
const SRD = { 2014: JSON.parse(read(data('srd-2014.json'))), 2024: JSON.parse(read(data('srd-2024.json'))) };
const slug = (s) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- text ----------

/** A Markdown table as lines: "Head: head", then "first cell: the other cells". Tables printed side by side are stacked. */
function table(rows) {
  const cells = rows.map((r) => r.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim())).filter((r) => !r.every((x) => /^:?-*:?$/.test(x)));
  const head = cells[0];
  const n = head.length;
  // The ability scores of a creature.
  if (head.includes('MOD')) return [cells.slice(1).flatMap((r) => [0, 3, 6].map((i) => `${r[i]} (${r[i + 1]})`)).join(', ')];
  if (head.join() === 'STR,DEX,CON,INT,WIS,CHA') return [cells[1].map((x, i) => `${head[i]} ${x}`).join(', ')];
  const twice = [n / 2, (n - 1) / 2].find((h) => Number.isInteger(h) && head.slice(0, h).join() === head.slice(n - h).join());
  const line = (r) => (r.length > 1 ? `${r[0]}: ${r.slice(1).filter(Boolean).join(' · ')}` : r[0]);
  if (twice) return [head.slice(0, twice), ...cells.slice(1).map((r) => r.slice(0, twice)), ...cells.slice(1).map((r) => r.slice(n - twice))].filter((r) => r.some(Boolean)).map(line);
  return cells.filter((r) => r.some(Boolean)).map(line);
}

/** Drop the stars around bold and italic words, putting back the spaces the conversion lost ("an**Elephant**"). */
function unstar(l) {
  let inside = false;
  return l.replace(/\*+/g, (m, at) => {
    inside = !inside;
    const before = l[at - 1] ?? '', after = l[at + m.length] ?? '';
    return (inside ? /[A-Za-z,;:.]/.test(before) : /[A-Za-z0-9(]/.test(after) && !/\s/.test(before)) ? ' ' : '';
  });
}

/** Markdown paragraphs to plain text, one paragraph per line. */
function plain(md) {
  const out = [];
  let rows = [];
  let open = false; // the last paragraph has no full stop yet: the page layout cut it in two
  const flush = () => { if (rows.length) { out.push(...table(rows)); open = false; } rows = []; };
  for (const raw of md.split('\n')) {
    const l = raw.replace(/^>\s?/, '').trim();
    if (l.startsWith('|')) { rows.push(l.replace(/\*/g, '')); continue; }
    flush();
    if (!l || /^(\*\*)?Table:/.test(l)) continue;
    const text = unstar(l.replace(/^#+\s*/, ''));
    const starts = /^(#|>|- |\*\*[^*]+\*\*$|\*\*\*?[A-Z][^*]*\.\*\*)/.test(raw.trim());
    if (open && !starts) out[out.length - 1] += ` ${text}`;
    else out.push(text.replace(/^- /, '• '));
    open = !/^(#|>|- |\*\*[^*]+\*\*$)/.test(raw.trim()) && text.split(' ').length > 5 && !/[.!?:)”"]$/.test(text);
  }
  flush();
  return joinWords(out.join('\n').replace(/[ \t]{2,}/g, ' ').replace(/ +([.,;:)])/g, '$1').replace(/\bthe DM\b/g, 'the GM').replace(/\bThe DM\b/g, 'The GM')
    .replace(/the Monster Manual/g, '“Monsters”').replace(/50-footlong/g, '50-foot-long').replace(/(\d)foot\b/g, '$1-foot').replace(/\b(\d(?:st|nd|rd|th))level/g, '$1-level').replace('weaponsthat', 'weapons that').trim());
}

// ---------- weapons and armor an item can be ----------

const NAMES = { plate: 'plate-armor', 'half-plate': 'half-plate-armor', 'studded-leather': 'studded-leather-armor' };
const SWORDS = ['greatsword', 'longsword', 'rapier', 'scimitar', 'shortsword'];
/** "(any sword)", "(Glaive, Greatsword, or Longsword)" → ids of the ordinary items. */
function basesOf(ed, kind, text, noHide = /hide/i.test(text)) {
  const srd = SRD[ed];
  const t = text.toLowerCase();
  if (/any ammunition/.test(t)) return srd.gear.filter((g) => g.category === 'Ammunition').map((g) => g.id);
  if (kind === 'armor') {
    const weights = ['light', 'medium', 'heavy'].filter((w) => t.includes(w)).map(cap);
    if (weights.length) return srd.armor.filter((a) => weights.includes(a.category) && !(noHide && a.id === 'hide-armor')).map((a) => a.id);
  }
  if (/any melee/.test(t)) return srd.weapons.filter((w) => !w.ranged).map((w) => w.id);
  if (/^any( simple or martial)?$/.test(t)) return srd.weapons.map((w) => w.id);
  if (/any sword that deals slashing/.test(t)) return SWORDS.filter((id) => srd.weapons.find((w) => w.id === id).damageType === 'Slashing');
  if (/any/.test(t)) return [...(/axe/.test(t) ? ['battleaxe', 'greataxe', 'handaxe'] : []), ...(/sword/.test(t) ? SWORDS : [])];
  return t.split(/,\s*(?:or\s+)?|\s+or\s+/).map((n) => {
    const id = slug(n), all = [...srd.weapons, ...srd.armor, ...srd.gear];
    const hit = [id, NAMES[id], `${id}s`].find((x) => x && all.some((w) => w.id === x));
    if (!hit) throw new Error(`${ed}: no weapon or armor “${n}”`);
    return hit;
  });
}

// ---------- numbers the rules give ----------

const TYPES = ['Acid', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Poison', 'Psychic', 'Radiant', 'Thunder'];
const add = (target, amount, more) => ({ target, amount, ...more });
const has = (...targets) => targets.map((target) => ({ target, amount: 0 }));
const score = (a, n) => [add(`score:${a}`, n, { set: true })];
const upTo20 = (a) => [add(`score:${a}`, 2, { max: 20 })];
const GIANTS = { hill: 21, stone: 23, frost: 23, fire: 25, cloud: 27, storm: 29 };
const DRAGONS = { Black: 'acid', Blue: 'lightning', Brass: 'fire', Bronze: 'lightning', Copper: 'acid', Gold: 'fire', Green: 'poison', Red: 'fire', Silver: 'cold', White: 'cold' };

/** Lasting bonuses while the item is worn or held, by item id. */
const BONUSES = {
  'amulet-of-health': score('con', 19), 'headband-of-intellect': score('int', 19), 'gauntlets-of-ogre-power': score('str', 19), 'thunderous-greatclub': score('str', 20),
  ...Object.fromEntries(Object.entries(GIANTS).map(([g, n]) => [`belt-of-giant-strength-${g}`, score('str', n)])),
  'berserker-axe': [add('hp-level', 1)],
  'belt-of-dwarvenkind': [...upTo20('con'), ...has('resist:poison')],
  'boots-of-striding-and-springing': [add('speed', 30, { set: true })],
  'boots-of-the-winterlands': has('resist:cold'), 
  'bracers-of-archery': [add('damage', 2, { weapons: ['longbow', 'shortbow'] })],
  'bracers-of-defense': [add('ac', 2, { if: 'unarmored' })],
  'brooch-of-shielding': has('resist:force'), 'cloak-of-arachnida': has('resist:poison'),
  'cloak-of-protection': [add('ac', 1), add('saves', 1)], 'ring-of-protection': [add('ac', 1), add('saves', 1)],
  'frost-brand': has('resist:fire'), 'helm-of-brilliance': has('resist:fire'), 'staff-of-fire': has('resist:fire'), 'staff-of-frost': has('resist:cold'),
  'gloves-of-thievery': [add('skill:sleightOfHand', 5)],
  'hammer-of-thunderbolts': [add('score:str', 4, { if: 'giant-strength' })],
  'ioun-stone-of-agility': upTo20('dex'), 'ioun-stone-of-fortitude': upTo20('con'), 'ioun-stone-of-insight': upTo20('wis'), 'ioun-stone-of-intellect': upTo20('int'),
  'ioun-stone-of-leadership': upTo20('cha'), 'ioun-stone-of-strength': upTo20('str'), 'ioun-stone-of-mastery': [add('prof', 1)], 'ioun-stone-of-protection': [add('ac', 1)],
  'luck-blade': [add('saves', 1)], 'robe-of-stars': [add('saves', 1)],
  'periapt-of-proof-against-poison': has('immune:poison', 'immune:Poisoned'),
  'robe-of-the-archmagi': [add('ac', 15, { set: true }), add('spell-dc', 2), add('spell-attack', 2)],
  'staff-of-power': [add('ac', 2), add('saves', 2), add('spell-attack', 2)], 'staff-of-the-magi': [add('spell-attack', 2)], 'staff-of-the-woodlands': [add('spell-attack', 2)],
  'stone-of-good-luck': [add('checks', 1), add('saves', 1)],
  'talisman-of-pure-good': [add('spell-attack', 2)], 'talisman-of-ultimate-evil': [add('spell-attack', 2)],
  ...Object.fromEntries([1, 2, 3].map((n) => [`wand-of-the-war-mage-${n}`, [add('spell-attack', n)]])),
};
const BONUSES_ED = {
  2014: { 'ring-of-warmth': has('resist:cold') },
  2024: {
    'armor-of-invulnerability': has('resist:bludgeoning', 'resist:piercing', 'resist:slashing'), 'scarab-of-protection': [add('ac', 1)],
    'ring-of-elemental-command-air': has('resist:lightning'), 'ring-of-elemental-command-earth': has('resist:acid'), 'ring-of-elemental-command-fire': has('immune:fire'),
  },
};
/** Advantage and disadvantage. With `when` the player ticks it on the roll card; without, it always counts. */
const adv = (what, when, more) => ({ target: `adv:${what}`, amount: 0, ...(when ? { when } : {}), ...more });
const dis = (what, when, more) => ({ target: `dis:${what}`, amount: 0, ...(when ? { when } : {}), ...more });
const SPELLS = 'against spells', MAGIC = 'against spells and other magical effects', SIGHT = 'when you rely on sight';
const elemental = (who14) => ({ 2014: [adv('attack', `against ${who14} elementals`), dis('attacked', `by ${who14} elementals`)], 2024: [adv('attack', 'against Elementals'), dis('attacked', 'by Elementals')] });
/** Bonuses that depend on the situation, and advantage: one list for both editions, or one for each. */
const SITUATIONS = {
  'arrow-catching-shield': [add('ac', 2, { when: 'against ranged attacks' })],
  'belt-of-dwarvenkind': { 2014: [adv('skill:persuasion', 'with dwarves'), adv('saves', 'against poison')], 2024: [adv('skill:persuasion', 'with dwarves and duergar'), adv('saves', 'against being Poisoned')] },
  'berserker-axe': { 2014: [dis('attack', 'while a foe is within 60 feet', { with: 'other' })], 2024: [dis('attack', '', { with: 'other' })] },
  'boots-of-elvenkind': { 2014: [adv('skill:stealth', 'when you rely on moving silently')], 2024: [adv('skill:stealth')] },
  'boots-of-speed': [dis('attacked', 'by opportunity attacks, while the boots are switched on')],
  'candle-of-invocation': { 2014: ['attack', 'saves', 'checks'].map((x) => adv(x, 'in the candle’s light, if your alignment matches')), 2024: ['attack', 'saves', 'checks'].map((x) => adv(x, 'in the candle’s light')) },
  'cloak-of-displacement': [dis('attacked', 'until you take damage')],
  'cloak-of-elvenkind': { 2014: [adv('skill:stealth', 'to hide, with the hood up')], 2024: [adv('skill:stealth')] },
  'cloak-of-the-bat': [adv('skill:stealth')],
  'demon-armor': [dis('attack', 'against demons'), dis('saves', 'against demons’ spells and special abilities')],
  'dragon-scale-mail': { 2014: [adv('saves', 'against Frightful Presence and breath weapons of dragons')], 2024: [adv('saves', 'against breath weapons of Dragons')] },
  'eyes-of-minute-seeing': [adv('skill:investigation', 'for something within 1 foot')],
  'eyes-of-the-eagle': [adv('skill:perception', SIGHT)], 'robe-of-eyes': [adv('skill:perception', SIGHT)],
  'gloves-of-swimming-and-climbing': [add('skill:athletics', 5, { when: 'to climb or swim' })],
  'holy-avenger': [adv('saves', MAGIC)], 'mantle-of-spell-resistance': [adv('saves', SPELLS)], 'robe-of-the-archmagi': [adv('saves', MAGIC)], 'scarab-of-protection': [adv('saves', SPELLS)],
  'spellguard-shield': [adv('saves', MAGIC), dis('attacked', 'by spell attacks')], 'staff-of-the-magi': [adv('saves', SPELLS)],
  'ring-of-spell-turning': { 2014: [adv('saves', 'against a spell that targets only you')], 2024: [adv('saves', SPELLS)] },
  'necklace-of-adaptation': { 2014: [adv('saves', 'against harmful gases and vapors')], 2024: [adv('saves', 'against being Poisoned')] },
  oathbow: [adv('attack', 'against your sworn enemy', { with: 'this' }), dis('attack', 'while your sworn enemy lives', { with: 'other' })],
  ...Object.fromEntries(['air', 'earth', 'fire', 'water'].map((x) => [`ring-of-elemental-command-${x}`, elemental(x)])),
  'robe-of-scintillating-colors': [dis('attacked', 'by creatures that see the robe while it is active')],
  'rod-of-alertness': [adv('skill:perception'), adv('initiative'), add('ac', 1, { when: 'in the light of the planted rod' }), add('saves', 1, { when: 'in the light of the planted rod' })],
  'rod-of-lordly-might': { 2014: [add('check:str', 10, { when: 'to break through a door or barrier (button 5)' })], 2024: [add('skill:athletics', 10, { when: 'to break through a door or barrier (button 5)' })] },
  'rope-of-climbing': [adv('skill:athletics', 'to climb the knotted rope')],
};
const SITUATIONS_ED = {
  2014: { 'wand-of-binding': ['saves', 'checks'].map((x) => adv(x, x === 'saves' ? 'against being paralyzed or restrained (1 charge)' : 'to escape a grapple (1 charge)')) },
  2024: {
    'ioun-stone-of-awareness': [adv('initiative'), adv('skill:perception')], 'sentinel-shield': [adv('initiative'), adv('skill:perception')], 'periapt-of-health': [adv('saves', 'against being Poisoned')],
    'quarterstaff-of-the-acrobat': [adv('skill:acrobatics'), add('ac', 5, { when: 'against one attack (Reaction)' })],
    'talisman-of-the-sphere': [adv('skill:arcana', 'to control a Sphere of Annihilation')], 'weapon-of-warning': [adv('initiative')],
  },
};
/**
 * Extra damage on a hit. No `type` = the weapon's own. `auto`: always, or on a natural 20; the rest is ticked on the roll card.
 * `lasting`: a switch that stays on, like a burning blade. `group`: only one of them at a time.
 */
const hit = (dice, type, when, more) => ({ ...(dice ? { dice } : {}), ...(type ? { type } : {}), ...(when ? { when } : {}), ...more });
const nat20 = { auto: 'nat20' };
const ON_HIT = {
  'dagger-of-venom': [hit('2d10', 'poison', 'if the blade is poisoned and the target fails a DC 15 CON save')],
  'dragon-slayer': [hit('3d6', '', 'against a dragon')],
  'dwarven-thrower': { 2014: [hit('1d8', '', 'thrown', { group: 'throw' }), hit('2d8', '', 'thrown at a giant', { group: 'throw' })], 2024: [hit('1d8', 'force', 'thrown', { group: 'throw' }), hit('2d8', 'force', 'thrown at a Giant', { group: 'throw' })] },
  'flame-tongue': [hit('2d6', 'fire', 'while the blade is ablaze', { lasting: true })],
  'frost-brand': [hit('1d6', 'cold', '', { auto: 'always' })],
  'giant-slayer': [hit('2d6', '', 'against a giant')],
  'helm-of-brilliance': [hit('1d6', 'fire', 'with the weapon set ablaze')],
  'holy-avenger': [hit('2d10', 'radiant', 'against a fiend or an undead')],
  'mace-of-disruption': [hit('2d6', 'radiant', 'against a fiend or an undead')],
  'mace-of-smiting': {
    2014: [hit('', '', 'against a construct', { bonus: 2 }), hit('2d6', 'bludgeoning', '', { ...nat20, group: 'smite' }), hit('4d6', 'bludgeoning', 'against a construct', { ...nat20, group: 'smite', ask: true })],
    2024: [hit('', '', 'against a Construct', { bonus: 2 }), hit('7', 'bludgeoning', '', { ...nat20, group: 'smite' }), hit('14', 'bludgeoning', 'against a Construct', { ...nat20, group: 'smite', ask: true })],
  },
  oathbow: [hit('3d6', 'piercing', 'against your sworn enemy')],
  'rod-of-lordly-might': [hit('2d6', 'fire', 'as a flaming blade (button 1)', { lasting: true }), hit('4d6', 'necrotic', 'Drain Life, if the target fails a DC 17 CON save (once a day)')],
  'staff-of-striking': [1, 2, 3].map((n) => hit(`${n}d6`, 'force', '', { charges: n, group: 'charges' })),
  'staff-of-thunder-and-lightning': [hit('2d6', 'lightning', 'Lightning (once a day)')],
  'staff-of-withering': [hit('2d10', 'necrotic', '', { charges: 1 })],
  'sun-blade': [hit('1d8', 'radiant', 'against an undead')],
  'sword-of-life-stealing': { 2014: [hit('3d6', 'necrotic', 'not against constructs or undead', nat20)], 2024: [hit('15', 'necrotic', 'not against Constructs or Undead', nat20)] },
  'sword-of-sharpness': { 2014: [hit('4d6', 'slashing', '', nat20)], 2024: [hit('14', 'slashing', '', nat20)] },
  'vicious-weapon': { 2014: [hit('2d6', '', '', nat20)], 2024: [hit('2d6', '', '', { auto: 'always' })] },
  'vorpal-sword': { 2014: [hit('6d8', 'slashing', 'if it can’t lose its head', { ...nat20, ask: true })], 2024: [hit('30', 'slashing', 'if it can’t lose its head', { ...nat20, ask: true })] },
};
const SLAY = 'against the right kind of creature that fails a DC 17 CON save (half if it succeeds)';
const ON_HIT_ED = {
  2014: { 'arrow-of-slaying': [hit('6d10', 'piercing', SLAY)], 'javelin-of-lightning': [hit('4d6', 'lightning', 'thrown as a bolt of lightning (once a day)')], 'staff-of-power': [hit('1d6', 'force', '', { charges: 1 })] },
  2024: {
    'ammunition-of-slaying': [hit('6d10', 'force', SLAY)], 'sword-of-wounding': [hit('2d6', 'necrotic', '', { auto: 'always' })],
    'thunderous-greatclub': [hit('1d8', 'thunder', '', { auto: 'always', group: 'thunder' }), hit('3d8', 'thunder', 'against a loose object', { group: 'thunder' })],
  },
};
const byEdition = (list, more, ed, id) => [...(list[id] ? (Array.isArray(list[id]) ? list[id] : list[id][ed]) : []), ...(more[ed][id] ?? [])];

/** Books that raise a score for good once read. */
const STUDY = { 'manual-of-bodily-health': 'con', 'manual-of-gainful-exercise': 'str', 'manual-of-quickness-of-action': 'dex', 'tome-of-clear-thought': 'int', 'tome-of-leadership-and-influence': 'cha', 'tome-of-understanding': 'wis' };
/** The weapon or armor differs from the ordinary one. */
const WEAPON = {
  'sun-blade': { damageType: 'Radiant', addProperties: ['Finesse'] }, 'dwarven-thrower': { addProperties: ['Thrown'], range: '5 ft (thrown 20/60 ft)' }, 'energy-bow': { damageType: 'Force' },
};
/** The 2014 text keeps hide out of its medium armor for adamantine; mithral hide makes no sense either (it isn't metal). */
const ARMOR = { 'mithral-armor': { strMin: 0, stealthDis: false } };
const PICKS = {
  'potion-of-resistance': { label: 'Damage type', options: TYPES.map((name) => ({ name })) },
  'ring-of-resistance': { label: 'Damage type', options: TYPES.map((name) => ({ name, modifiers: has(`resist:${name.toLowerCase()}`) })) },
  'armor-of-resistance': { label: 'Damage type', options: TYPES.map((name) => ({ name, modifiers: has(`resist:${name.toLowerCase()}`) })) },
  'armor-of-vulnerability': { label: 'Resistance to', options: ['bludgeoning', 'piercing', 'slashing'].map((t, _, l) => ({ name: cap(t), modifiers: has(`resist:${t}`, ...l.filter((x) => x !== t).map((x) => `vuln:${x}`)) })) },
  'dragon-scale-mail': { label: 'Dragon', options: Object.entries(DRAGONS).map(([name, t]) => ({ name, note: cap(t), modifiers: has(`resist:${t}`) })) },
};

/** Several things each usable once a day, or charges held by parts of the item: left to the text. */
const NO_COUNTER = ['necklace-of-prayer-beads', 'oathbow', 'rod-of-lordly-might', 'staff-of-thunder-and-lightning', 'luck-blade', 'helm-of-telepathy', 'figurine-of-wondrous-power-ivory-goats'];

function chargesOf(id, text) {
  const t = text.replace(/\s+/g, ' ');
  const when = /regains? [^.]*?daily at (dawn|dusk|midnight)/.exec(t)?.[1];
  const regain = /regains? (all|\d+(?:d\d+)?(?: ?\+ ?\d+)?) (?:of (?:its|their) )?expended charges?/.exec(t)?.[1]?.replace(/ /g, '');
  const roll = /has (\d+d\d+(?: ?[+-] ?\d+)?) charges/.exec(t)?.[1]?.replace(/ /g, '');
  if (roll) return { rollCharges: roll };
  if (NO_COUNTER.includes(id)) return {};
  const max = Number(/(?:has|have|starts with|of (?:its|the \w+'s)) (\d+) charges/.exec(t)?.[1] ?? 0);
  const make = (m, r, w) => ({ charges: { max: m, used: 0, regain: r, when: w } });
  if (max) return make(max, regain ?? 'all', regain ? when ?? 'dawn' : 'never');
  if (id.startsWith('bag-of-tricks')) return make(3, 'all', 'dawn');
  if (/can't (?:be used|use|cast)[^.]*again until (?:the )?next dawn/.test(t)) return make(1, 'all', 'dawn');
  if (/can't (?:be used|use)[^.]*again until you finish a Short or Long Rest/.test(t)) return make(1, 'all', 'short or long rest');
  if (/can't be used again until (?:\d+|ten) days/.test(t)) return make(1, 'all', 'never');
  return {};
}

const KINDS = { weapon: 'weapon', armor: 'armor', shield: 'shield', ammunition: 'ammunition', potion: 'potion', scroll: 'scroll', ring: 'ring', rod: 'rod', staff: 'staff', wand: 'wand', 'wondrous item': 'wondrous' };
const AMMO_WEIGHT = 0.05; // twenty pieces weigh a pound

/** One item from its name, its line ("Weapon (any sword), rare (requires attunement)") and its text. */
function entry(ed, id, name, line, desc, over = {}) {
  const m = /^(Wondrous Item|Weapon|Armor|Potion|Scroll|Ring|Rod|Staff|Wand)s?(?: \(([^)]*)\))?,\s*(.*)$/i.exec(line);
  if (!m) throw new Error(`${ed} ${id}: can't read “${line}”`);
  let kind = m[1].toLowerCase();
  const att = /\(requires attunement(?: ((?:by|outdoors) [^)]*))?\)/i.exec(m[3]);
  const rarity = (over.rarity ?? m[3].replace(/\(.*$/, '')).trim().toLowerCase();
  if (!['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'].includes(rarity)) throw new Error(`${ed} ${id}: rarity “${rarity}”`);
  let bases = m[2] ? basesOf(ed, kind, m[2], /hide/i.test(m[2]) || id === 'mithral-armor') : [];
  const ammo = bases.length && SRD[ed].gear.find((g) => g.id === bases[0])?.category === 'Ammunition';
  if (ammo) kind = 'ammunition';
  if (bases.length === 1 && bases[0] === 'shield') kind = 'shield';
  // 2024: any staff works as a quarterstaff. 2014: those whose text says so.
  if (kind === 'staff' && (ed === '2024' || /wielded as a magic quarterstaff/i.test(desc))) bases = ['quarterstaff'];
  if (id === 'rod-of-lordly-might') bases = ['mace'];
  const fight = !ammo && /^(?!.*For 1 hour).*?\+(\d) bonus to attack (?:rolls )?and damage rolls/im.exec(desc.split('\n').slice(0, 4).join(' '));
  const armorBonus = (kind === 'armor' || kind === 'shield') && id !== 'arrow-catching-shield' && /\+(\d) bonus to (?:AC|Armor Class)/.exec(desc);
  const magicBonus = over.magicBonus ?? (bases.length && fight ? Number(fight[1]) : armorBonus ? Number(armorBonus[1]) : 0);
  const modifiers = [...(BONUSES[id] ?? []), ...(BONUSES_ED[ed][id] ?? []), ...byEdition(SITUATIONS, SITUATIONS_ED, ed, id)];
  const onHit = byEdition(ON_HIT, ON_HIT_ED, ed, id);
  const { charges, rollCharges } = chargesOf(id, desc);
  const pounds = kind === 'wondrous item' || kind === 'rod' ? /\b(?:weighs|weighing) (?:approximately )?([\d,]+) pounds?/.exec(desc) : null;
  used.add(id);
  return {
    id, name, weight: ammo ? AMMO_WEIGHT : pounds ? Number(pounds[1].replace(',', '')) : 0, category: kind === 'wondrous item' ? 'Wondrous Item' : cap(kind), cost: '', desc, contents: [],
    extra: { kind: KINDS[kind], rarity, ...(att ? { requiresAttunement: true, ...(att[1] ? { attunementNote: att[1].replace(/\b(Bard|Cleric|Druid|Sorcerer|Warlock|Wizard|Paladin|Dwarf|Creature|Spellcaster|Attuned)\b/g, (x) => x.toLowerCase()) } : {}) } : {}),
      ...(magicBonus ? { magicBonus } : {}), ...(charges ? { charges } : {}), ...(modifiers.length ? { modifiers } : {}), ...(onHit.length ? { onHit } : {}) },
    magic: { ...(bases.length ? { bases } : {}), ...(over.plainName ? { plainName: true } : {}), ...(PICKS[id] ? { pick: PICKS[id] } : {}), ...(rollCharges ? { rollCharges } : {}), ...(STUDY[id] ? { study: STUDY[id] } : {}),
      ...(WEAPON[id] ? { weapon: WEAPON[id] } : {}), ...(ARMOR[id] ? { armor: ARMOR[id] } : {}) },
  };
}
const used = new Set();

// ---------- 2014 ----------

/** Names where the database's id or name differs from the 2024 one. */
const ID14 = { 'stone-of-good-luck-luckstone': 'stone-of-good-luck', 'glamoured-studded-leather-armor': 'glamoured-studded-leather', 'spell-scroll-1st': 'spell-scroll-level-1', 'potion-of-healing-common': 'potion-of-healing' };
for (const [n, x] of ['2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'].entries()) ID14[`spell-scroll-${x}`] = `spell-scroll-level-${n + 2}`;
const list14 = JSON.parse(read(json14));
const by14 = new Map(list14.map((x) => [x.index, x]));
const out14 = [];
for (const x of list14) {
  if (x.variant) continue;
  const kinds = PICKS[x.index] ? [x] : x.variants.length ? x.variants.map((v) => by14.get(v.index)) : [x];
  // The plain crystal ball is an item of its own beside its three legendary kinds.
  if (x.index === 'crystal-ball') kinds.unshift(x);
  for (const v of kinds) {
    const id = ID14[v.index] ?? v.index;
    const bonus = /^(ammunition|armor|weapon)-(\d)$/.exec(id);
    const name = id.startsWith('spell-scroll-') ? `Spell Scroll, ${id === 'spell-scroll-cantrip' ? 'Cantrip' : `Level ${id.slice(-1)}`}` : v.name.replace(/, \+/, ' +');
    let desc = plain(v.desc.slice(1).join('\n')).replace(/ (16-20) You cast gust/, '\n$1: You cast gust');
    if (id === 'crystal-ball') desc = desc.split('\n').slice(0, 2).join('\n');
    const line = id === 'crystal-ball' ? 'Wondrous item, very rare (requires attunement)' : v.desc[0].replace('Wondous', 'Wondrous');
    out14.push(entry('2014', id, name, line, desc, { rarity: v.rarity.name, ...(bonus ? { magicBonus: Number(bonus[2]), plainName: true } : {}) }));
  }
}

// ---------- 2024 ----------

const files = new Map(readdirSync(dir24).filter((f) => f.endsWith('.md')).sort().map((f) => {
  const [head, ...rest] = read(join(dir24, f)).split('\n');
  return [slug(f.slice(0, -3)), { name: head.replace(/^# /, '').trim(), md: rest.join('\n').trim() }];
}));
const setMd = (id, fn) => { const f = files.get(id); const next = fn(f.md); if (next === f.md) throw new Error(`2024 ${id}: nothing to correct any more`); f.md = next; };
// Corrections where the conversion mixed up two columns of the printed page.
setMd('cubic-gate', (t) => `*Wondrous Item, Legendary*\n\n${t}`);
setMd('potion-of-poison', (t) => `*Potion, Uncommon*\n\n${t}`);
setMd('dragon-slayer', (t) => t.split('\n').slice(2).join('\n'));
setMd('staff-of-the-python', (t) => t.replace(/^(\*[^*]*\*) magic Quarterstaff.*$/m, '$1'));
setMd('mirror-of-life-trapping', (t) => t.replace(/^(\*[^*]*\*) armor normally.*$/m, '$1').replace(/\n\| Mithral[\s\S]*$/, ''));
setMd('sun-blade', (t) => t.replace('proficient with the .', 'proficient with the *Sun Blade*.'));
setMd('amulet-of-the-planes', (t) => `${t.slice(0, t.indexOf('|')).trim()}

| 1d100 | Destination |
| --- | --- |
| 01-60 | Random location on the plane you named |
| 61-70 | Random location on an Inner Plane determined by rolling 1d6: on a 1, the Plane of Air; on a 2, the Plane of Earth; on a 3, the Plane of Fire; on a 4, the Plane of Water; on a 5, the Feywild; on a 6, the Shadowfell |
| 71-80 | (This row is missing in the copy of the rules this list was made from: the GM picks the destination.) |
| 81-90 | Random location on an Outer Plane determined by rolling 1d8: on a 1, the Abyss; on a 2, Acheron; on a 3, Carceri; on a 4, Gehenna; on a 5, Hades; on a 6, Limbo; on a 7, the Nine Hells; on an 8, Pandemonium |
| 91-00 | Random location on the Astral Plane |`);
setMd('potion-of-clairvoyance', (t) => `${t.split('\n').filter((l) => !l.startsWith('|') && !/Giant Strength/.test(l)).join('\n').trim()}\n\nAn eyeball bobs in this potion's yellowish liquid but vanishes when the potion is opened.`);
setMd('pipes-of-the-sewers', (t) => t.replace(/calling forth one.*$/m, 'calling forth one **Swarm of Rats** with each expended charge if enough rats are within half a mile of you to be called in this fashion (as determined by the GM). If there aren\'t enough rats to form a swarm, the charge is wasted. Called swarms move toward the music by the shortest available route but aren\'t under your control otherwise.'));
setMd('vorpal-sword', (t) => t.replace(/bonus to attack rolls and damage$/, `bonus to attack rolls and damage rolls made with this magic weapon. In addition, the weapon ignores Resistance to Slashing damage.

When you use this weapon to attack a creature that has at least one head and roll a 20 on the d20 for the attack roll, you cut off one of the creature's heads. The creature dies if it can't survive without the lost head. A creature is immune to this effect if it has Immunity to Slashing damage, if it doesn't have or need a head, or if the GM decides that the creature is too big for its head to be cut off with this weapon. Such a creature instead takes an extra 30 Slashing damage from the hit. If the creature has Legendary Resistance, it can expend one daily use of that trait to avoid losing its head, taking the extra damage instead.`));
files.set('mithral-armor', { name: 'Mithral Armor', md: '*Armor (Any Medium or Heavy, Except Hide Armor), Uncommon*\n\nMithral is a light, flexible metal. Armor made of this substance can be worn under normal clothes. If the armor normally imposes Disadvantage on Dexterity (Stealth) checks or has a Strength requirement, the mithral version of the armor doesn\'t.' });

const out24 = [];
const push = (...args) => out24.push(entry('2024', ...args));
const LINE = /^\*([^*]+)\*\s*$/m;
const RARITY = '(Common|Uncommon|Rare|Very Rare|Legendary)';
/** "***Anchor (Uncommon).*** text…" sections: the shared start, then each kind. */
function sections(body) {
  const parts = body.split(new RegExp(`^\\*\\*\\*([^*]+) \\(${RARITY}\\)\\.\\*\\*\\* `, 'm'));
  const kinds = [];
  for (let i = 1; i < parts.length; i += 3) kinds.push({ name: parts[i], rarity: parts[i + 1], text: parts[i + 2] });
  return { shared: parts[0], kinds };
}
const rowsOf = (body) => body.split('\n').filter((l) => l.startsWith('|')).map((l) => l.replace(/\*/g, '').replace(/^\||\|\s*$/g, '').split('|').map((x) => x.trim())).slice(2);
const noTable = (body) => body.split('\n').filter((l) => !l.startsWith('|')).join('\n');
const PLUS = { armor: ['Rare', 'Very Rare', 'Legendary'] };

for (const [id, f] of files) {
  const line = LINE.exec(f.md)?.[1];
  if (!line) throw new Error(`2024 ${id}: no line with its kind and rarity`);
  const body = f.md.slice(f.md.indexOf('\n', f.md.indexOf(line))).trim();
  const text = plain(body);
  const varies = (r) => line.replace(/Rarity Varies/, r);

  if (/\+1, \+2, or \+3/.test(f.name)) {
    const wand = id === 'wand-of-the-war-mage';
    [1, 2, 3].forEach((n) => {
      const r = (PLUS[id] ?? ['Uncommon', 'Rare', 'Very Rare'])[n - 1];
      if (!line.includes(`${r} (+${n})`)) throw new Error(`2024 ${id} +${n}: rarity`);
      const l = line.replace(/Uncommon \(\+1\).*\(\+3\)|Rare \(\+1\).*\(\+3\)/, r);
      const d = text.replace(/ The bonus is determined by [^.]*\./, '').replace(/ determined by the (?:wand|Shield)'s rarity/, '').replace(/a bonus/, `a +${n} bonus`);
      push(`${id}-${n}`, `${f.name.replace(/,.*/, '')} +${n}`, l, d, wand ? {} : { magicBonus: n, plainName: true });
    });
  } else if (id === 'bag-of-tricks') {
    const shared = body.slice(0, body.indexOf('**Gray Bag')).replace('gray, rust, or tan cloth', '#');
    for (const c of ['Gray', 'Rust', 'Tan']) {
      const at = body.indexOf(`**${c} Bag of Tricks**`);
      const rest = body.slice(at + 4), next = rest.indexOf('**' + ({ Gray: 'Rust', Rust: 'Tan' }[c] ?? '§'));
      push(`${id}-${c.toLowerCase()}`, `${c} Bag of Tricks`, line, plain(`${shared.replace('#', `${c.toLowerCase()} cloth`).replace(" that corresponds to the bag's color", ' below')}\n\n${rest.slice(rest.indexOf('\n'), next < 0 ? undefined : next)}`));
    }
  } else if (id === 'belt-of-giant-strength' || id === 'potion-of-giant-strength') {
    for (const [giants, n, r] of rowsOf(body)) for (const g of /\(([^)]+)\)/.exec(giants)[1].split(' or ')) {
      if (GIANTS[g] !== Number(n)) throw new Error(`2024 ${id} ${g}: ${n}`);
      const d = plain(noTable(body)).replace(/ The type of giant determines the score \(see the table below\)\./, '').replace('changes to a score granted by the belt', `is ${n}`).replace('score changes for 1 hour', `score is ${n} for 1 hour`);
      push(`${id}-${g}`, `${id.startsWith('belt') ? 'Belt' : 'Potion'} of ${cap(g)} Giant Strength`, varies(r), d);
    }
  } else if (id === 'potions-of-healing') {
    for (const [n, hp, r] of rowsOf(body)) {
      const k = /\((\w+)\)/.exec(n)?.[1];
      push(k ? `potion-of-healing-${k}` : 'potion-of-healing', k ? `Potion of ${cap(k)} Healing` : 'Potion of Healing', varies(r),
        plain(noTable(body)).replace("Whatever its potency, the potion's", "The potion's").replace(/^You regain Hit Points(.*?)\..*$/m, `You regain ${hp} Hit Points$1.`));
    }
  } else if (id === 'spell-scroll') {
    for (const [lv, r, dc, atk] of rowsOf(body)) {
      const c = lv === 'Cantrip';
      push(c ? 'spell-scroll-cantrip' : `spell-scroll-level-${lv}`, c ? 'Spell Scroll, Cantrip' : `Spell Scroll, Level ${lv}`, varies(r),
        plain(noTable(body)).replace(/^The level of the spell on the scroll determines.*$/m, `This scroll holds a ${c ? 'cantrip' : `level ${lv} spell`}. Its saving throw DC is ${dc} and its attack bonus is ${atk}.`));
    }
  } else if (id === 'carpet-of-flying') {
    for (const [, size, load, speed] of rowsOf(body)) {
      push(`${id}-${size.replace(/\D+/g, 'x').replace(/^x|x$/g, '')}`, `Carpet of Flying (${size.replace(' x ', ' × ')})`, line,
        plain(noTable(body)).replace(/^Four sizes.*$/m, `This carpet is ${size.replace(' x ', ' × ')}, carries ${load.replace('lb.', 'pounds')} and has a Fly Speed of ${speed}. It can carry up to twice that weight, but its Fly Speed is halved if it carries more than its normal capacity.`));
    }
  } else if (id === 'elemental-gem') {
    for (const [gem, el] of rowsOf(body)) {
      const e = el.split(' ')[0];
      push(`${id}-${e.toLowerCase()}`, `${e} Elemental Gem`, line, plain(noTable(body)).replace('This gem', `This ${gem.toLowerCase()}`).replace('an elemental is summoned', `${/^[AE]/.test(e) ? 'an' : 'a'} ${el} is summoned`).replace(/ The type of gem determines.*$/m, ''));
    }
  } else if (id === 'manual-of-golems') {
    for (const [, golem, time, cost] of rowsOf(body)) {
      const g = golem.split(' ')[0];
      push(`${id}-${g.toLowerCase()}`, `Manual of ${golem}s`, line, plain(noTable(body)).replace('a particular type of golem', `${g === 'Iron' ? 'an' : 'a'} ${golem}`).replace(/ The GM chooses the type.*?table\./, '')
        .replace('spend the time shown on the table', `spend ${time}`).replace('pay the specified cost', `pay ${cost}`));
    }
  } else if (id === 'horn-of-valhalla') {
    for (const [, metal, n, need] of rowsOf(body)) {
      const r = { Silver: 'Rare', Brass: 'Rare', Bronze: 'Very Rare', Iron: 'Legendary' }[metal];
      push(`${id}-${metal.toLowerCase()}`, `${metal} Horn of Valhalla`, `Wondrous Item, ${r}`, plain(noTable(body)).replace('warrior spirits', `${n} warrior spirits`)
        .replace(/^Four types.*$/m, need === 'None' ? 'This horn has no requirement for its use.' : `Requirement: ${need[0].toLowerCase()}${need.slice(1)}.`));
    }
  } else if (['feather-token', 'figurine-of-wondrous-power', 'ioun-stone'].includes(id)) {
    const { shared, kinds } = sections(body.replace(/\*\*Feather Tokens\*\*[\s\S]*$/, ''));
    const start = plain(shared).split('\n').filter((l) => !/^The type of stone determines|^This object looks/.test(l)).join('\n');
    const own = id === 'feather-token' ? 'This object looks like a feather. Its effect can be used once.' : start;
    if (kinds.length !== { 'feather-token': 6, 'figurine-of-wondrous-power': 9, 'ioun-stone': 14 }[id]) throw new Error(`2024 ${id}: ${kinds.length} kinds`);
    for (const k of kinds) push(id === 'ioun-stone' ? `ioun-stone-of-${slug(k.name)}` : `${id}-${slug(k.name)}`, id === 'ioun-stone' ? `Ioun Stone of ${k.name}` : id === 'feather-token' ? `${k.name} Feather Token` : `${k.name} Figurine of Wondrous Power`,
      line.replace('Rarity Varies', k.rarity), `${own}\n${plain(k.text)}`);
  } else if (id === 'ring-of-elemental-command') {
    for (const p of ['Air', 'Earth', 'Fire', 'Water']) {
      const drop = ['Air', 'Earth', 'Fire', 'Water'].filter((x) => x !== p);
      const d = body.split('\n').filter((l) => !drop.some((x) => l.startsWith(`**${x}.**`) || l.startsWith(`| ${x}`))).join('\n')
        .replace(/^Each \*Ring[\s\S]*?properties:$/m, `This ring is linked to the Elemental Plane of ${p}.`).replace(/^\*\*\*Elemental Focus\.\*\*\*.*\n\n\*\*\w+\.\*\*/m, '**Elemental Focus.** While wearing the ring:')
        .replace(/ Choose the spell from the list[\s\S]*?The table indicates/, ' The table indicates');
      push(`${id}-${p.toLowerCase()}`, `Ring of ${p} Elemental Command`, line, plain(d));
    }
  } else push(id, f.name.replace(' (Luckstone)', ''), line, text);
}

// ---------- checks and output ----------

for (const id of [...Object.keys(BONUSES), ...Object.keys(STUDY), ...Object.keys(WEAPON), ...Object.keys(ARMOR), ...Object.keys(PICKS), ...Object.keys(SITUATIONS), ...Object.keys(ON_HIT), ...[SITUATIONS_ED, ON_HIT_ED].flatMap((x) => Object.values(x).flatMap(Object.keys)), ...NO_COUNTER]) if (!used.has(id)) throw new Error(`No item “${id}”`);
for (const [ed, list] of [['2014', out14], ['2024', out24]]) {
  const ids = list.map((x) => x.id);
  const twice = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (twice.length) throw new Error(`${ed}: ${twice} twice`);
  for (const x of list) if (!Object.keys(x.magic).length) delete x.magic;
  list.sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(data(`magic-items-${ed}.json`), `[\n${list.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
  console.log(ed, list.length, 'items');
}
