// Corrections to the 5e-database data, checked against the SRD 5.2.1 text (CC-BY-4.0), and the class choices the
// source only describes in prose. Used by build-srd.mjs after the data is built.

const id = (name) => name.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-');

/** 2024 always-prepared subclass spells by class level. */
const SUBCLASS_SPELLS = {
  'life-domain': { 3: 'Aid, Bless, Cure Wounds, Lesser Restoration', 5: 'Mass Healing Word, Revivify', 7: 'Aura of Life, Death Ward', 9: 'Greater Restoration, Mass Cure Wounds' },
  'oath-of-devotion': { 3: 'Protection from Evil and Good, Shield of Faith', 5: 'Aid, Zone of Truth', 9: 'Beacon of Hope, Dispel Magic', 13: 'Freedom of Movement, Guardian of Faith', 17: 'Commune, Flame Strike' },
  'draconic-sorcery': { 3: "Alter Self, Chromatic Orb, Command, Dragon's Breath", 5: 'Fear, Fly', 7: 'Arcane Eye, Charm Monster', 9: 'Legend Lore, Summon Dragon' },
  'fiend-patron': { 3: 'Burning Hands, Command, Scorching Ray, Suggestion', 5: 'Fireball, Stinking Cloud', 7: 'Fire Shield, Wall of Fire', 9: 'Geas, Insect Plague' },
};
/** 2024 Circle of the Land: the list depends on the land, chosen again after each long rest. */
const LAND_SPELLS = {
  Arid: { 3: 'Blur, Burning Hands, Fire Bolt', 5: 'Fireball', 7: 'Blight', 9: 'Wall of Stone' },
  Polar: { 3: 'Fog Cloud, Hold Person, Ray of Frost', 5: 'Sleet Storm', 7: 'Ice Storm', 9: 'Cone of Cold' },
  Temperate: { 3: 'Misty Step, Shocking Grasp, Sleep', 5: 'Lightning Bolt', 7: 'Freedom of Movement', 9: 'Tree Stride' },
  Tropical: { 3: 'Acid Splash, Ray of Sickness, Web', 5: 'Stinking Cloud', 7: 'Polymorph', 9: 'Insect Plague' },
};

/** Weight in lb and cost where the 2024 source disagrees with the SRD tables (null = already right). */
const ITEM_FIXES = {
  dart: [null, '5 CP'], 'hand-crossbow': [3, '75 GP'], javelin: [null, '5 SP'], longbow: [null, '50 GP'], mace: [4, null], pike: [18, null],
  spear: [3, '1 GP'], 'chain-shirt': [20, null],
  "Alchemist's Fire": [null, '50 GP'], Basket: [null, '4 SP'], Bedroll: [7, '1 GP'], Blanket: [null, '5 SP'], "Burglar's Pack": [42, null],
  Caltrops: [null, '1 GP'], Chain: [10, null], Chest: [25, '5 GP'], "Climber's Kit": [12, null], 'Clothes, Fine': [6, null],
  "Clothes, Traveler's": [null, '2 GP'], 'Component Pouch': [2, '25 GP'], "Diplomat's Pack": [39, null], "Entertainer's Pack": [58.5, null],
  Antitoxin: [0, null], Bell: [0, null], "Poisoner's Kit": [null, '50 GP'], Viol: [1, null],
  Parchment: [null, '1 SP'], Robe: [4, null], Sack: [0.5, null], 'Spikes, Iron': [5, null],
};

const CONFUSION = `1d10 Behavior for the Turn
1: The target doesn't take an action, and it uses all its movement to move. Roll 1d4 for the direction: 1, north, 2, east, 3, south, or 4, west.
2-6: The target doesn't move or take actions.
7-8: The target doesn't move, and it takes the Attack action to make one melee attack against a random creature within reach. If none are within reach, the target takes no action.
9-10: The target chooses its behavior.`;
const WEATHER = `When you cast the spell, you change the current weather conditions, which are determined by the GM. You can change precipitation, temperature, and wind. It takes 1d4 × 10 minutes for the new conditions to take effect. Once they do so, you can change the conditions again. When the spell ends, the weather gradually returns to normal.
When you change the weather conditions, find a current condition on the following tables and change its stage by one, up or down. When changing the wind, you can change its direction.
Precipitation: 1 Clear; 2 Light clouds; 3 Overcast or ground fog; 4 Rain, hail, or snow; 5 Torrential rain, driving hail, or blizzard
Temperature: 1 Heat wave; 2 Hot; 3 Warm; 4 Cool; 5 Cold; 6 Freezing
Wind: 1 Calm; 2 Moderate wind; 3 Strong wind; 4 Gale; 5 Storm`;
const RAYS = `Prismatic Rays (1d8)
1 Red. Failed Save: 12d6 Fire damage. Successful Save: Half as much damage.
2 Orange. Failed Save: 12d6 Acid damage. Successful Save: Half as much damage.
3 Yellow. Failed Save: 12d6 Lightning damage. Successful Save: Half as much damage.
4 Green. Failed Save: 12d6 Poison damage. Successful Save: Half as much damage.
5 Blue. Failed Save: 12d6 Cold damage. Successful Save: Half as much damage.
6 Indigo. Failed Save: The target has the Restrained condition and makes a Constitution saving throw at the end of each of its turns. If it successfully saves three times, the condition ends. If it fails three times, it has the Petrified condition until it is freed by an effect like the Greater Restoration spell. The successes and failures needn't be consecutive; keep track of both until the target collects three of a kind.
7 Violet. Failed Save: The target has the Blinded condition and makes a Wisdom saving throw at the start of your next turn. On a successful save, the condition ends. On a failed save, the condition ends, and the creature teleports to another plane of existence (GM's choice).
8 Special. The target is struck by two rays. Roll twice, rerolling any 8.`;

const need = (x, what) => { if (!x) throw new Error(`srd-fixes: ${what} not found`); return x; };
const byId = (list, key) => need(list.find((x) => x.id === key), key);

/** "  Name. Text" paragraphs of a feature → options. */
function optionsIn(desc, names) {
  return names.map((name, i) => {
    const start = desc.indexOf(`${name}. `);
    if (start < 0) throw new Error(`srd-fixes: option ${name} not found`);
    const next = names[i + 1] ? desc.indexOf(`${names[i + 1]}. `) : -1;
    return { name, desc: desc.slice(start + name.length + 2, next > 0 ? next : undefined).trim() };
  });
}
const feature = (list, name) => need(list.find((f) => f.name === name), name);

/** 2014 Circle of the Land: the spells arrive two per level for each land, in this order in the source. */
const LANDS_2014 = ['Arctic', 'Coast', 'Desert', 'Forest', 'Grassland', 'Mountain', 'Swamp'];

function fix2014(data, sub) {
  const name = (key) => byId(data.spells, key).name;
  const land = sub('druid', 'land');
  // The source gives the warlock's third and fourth invocation at levels 4 and 6; the book gives them at 5 and 7.
  const lock = byId(data.classes, 'warlock').levels;
  lock[3].invocations = lock[2].invocations;
  lock[5].invocations = lock[4].invocations;
  if (land.spells.length !== LANDS_2014.length * 8) throw new Error('srd-fixes: 2014 land spells changed');
  land.spells = land.spells.map((s, i) => ({ ...s, land: LANDS_2014[Math.floor(i / 8)] }));
  if (!land.features.some((f) => f.name === 'Circle Spells')) land.features.push({ name: 'Circle Spells', level: 3,
    desc: "Your mystical connection to the land infuses you with the ability to cast certain spells. At 3rd, 5th, 7th, and 9th level you gain access to circle spells connected to the land where you became a druid.\nOnce you gain access to a circle spell, you always have it prepared, and it doesn't count against the number of spells you can prepare each day. If you gain access to a spell that doesn't appear on the druid spell list, the spell is nonetheless a druid spell for you." });
  land.features.sort((a, b) => a.level - b.level);
  land.choices = [{ id: 'land', label: 'Circle Land', kind: 'option', count: 1, level: 3, late: true,
    options: LANDS_2014.map((l) => ({ name: l, desc: [3, 5, 7, 9].map((n) => `Druid level ${n}: ${land.spells.filter((s) => s.land === l && s.level === n).map((s) => name(s.id)).join(', ')}`).join('\n') })) }];
  sub('warlock', 'fiend').expandedList = true;
  Object.assign(byId(data.species, 'tiefling'), { spells: ['thaumaturgy'], spellAbility: ['cha'], laterSpells: [{ level: 3, id: 'hellish-rebuke', castLevel: 2 }, { level: 5, id: 'darkness' }] });
}

/** 2024 lineage spells: known from level 1, and those that arrive at character levels 3 and 5. */
const LINEAGE_SPELLS = {
  'elven-lineage-drow': ['Dancing Lights', 'Faerie Fire', 'Darkness'], 'elven-lineage-high-elf': ['Prestidigitation', 'Detect Magic', 'Misty Step'],
  'elven-lineage-wood-elf': ['Druidcraft', 'Longstrider', 'Pass without Trace'],
  'fiendish-legacy-abyssal': ['Poison Spray', 'Ray of Sickness', 'Hold Person'], 'fiendish-legacy-chthonic': ['Chill Touch', 'False Life', 'Ray of Enfeeblement'],
  'fiendish-legacy-infernal': ['Fire Bolt', 'Hellish Rebuke', 'Darkness'],
};

/** Words cut at a line end of the printed rules ("ex- pended"), put back together in every text, and no Markdown stars. */
export const joinWords = (x) => {
  if (typeof x === 'string') return x.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\btime- the\b/g, 'time—the').replace(/\b(two|\d(?:st|nd|rd|th))- (?=[a-z])/g, '$1-').replace(/([A-Za-z])- (?=[a-z])/g, '$1');
  if (Array.isArray(x)) return x.map(joinWords);
  return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, joinWords(v)])) : x;
};

export function fixSrd(data, { skillNames }) {
  const cls = (key) => byId(data.classes, key);
  const sub = (c, key) => byId(cls(c).subclasses, key);
  const skillChoice = (key, label, count, from) => ({ id: key, label, kind: 'skill', count, options: from.map((s) => ({ name: skillNames[s], desc: '', skill: s })), late: true });
  const allSkills = Object.keys(skillNames);

  // Champion's second Fighting Style comes from the fighter's list.
  const champion = sub('fighter', 'champion');
  const style = cls('fighter').choices.find((x) => x.label === 'Fighting Style');
  champion.choices = [{ ...style, id: 'additional-fighting-style', level: feature(champion.features, 'Additional Fighting Style').level, late: true }];
  const lore = cls('bard').subclasses[0];
  lore.choices = [{ ...skillChoice('lore-skills', 'Bonus Proficiencies', 3, allSkills), level: 3 }];

  if (data.edition !== '2024') { fix2014(data, sub); return data; }

  // ---------- classes ----------
  cls('druid').levels.forEach((l) => { l.cantrips = l.level >= 10 ? 4 : l.level >= 4 ? 3 : 2; });
  [17, 18, 19, 21, 22, 23, 24, 25].forEach((n, i) => { cls('wizard').levels[12 + i].prepared = n; });
  const rogue = cls('rogue');
  rogue.weapons = rogue.weapons.filter((w) => w !== 'Longswords');
  rogue.weaponProfIds = rogue.weaponProfIds.filter((w) => w !== 'longswords');

  const spellId = (name) => byId(data.spells, id(name)).id;
  const spellList = (byLevel, land) => Object.entries(byLevel).flatMap(([level, names]) => names.split(', ').map((n) => ({ level: Number(level), id: spellId(n), ...(land ? { land } : {}) })));
  for (const c of data.classes) for (const s of c.subclasses) if (SUBCLASS_SPELLS[s.id]) s.spells = spellList(SUBCLASS_SPELLS[s.id]);
  const land = sub('druid', 'circle-of-the-land');
  land.spells = Object.entries(LAND_SPELLS).flatMap(([name, list]) => spellList(list, name));
  const circle = need(land.features.find((f) => f.name.startsWith('Circle of the Land Spells ')), 'Circle of the Land Spells');
  circle.desc = `${circle.name.slice('Circle of the Land Spells '.length)}\n${circle.desc}`;
  circle.name = 'Circle of the Land Spells';
  land.choices = [{ id: 'land', label: 'Circle Land', kind: 'option', count: 1, level: 3, late: true,
    options: Object.entries(LAND_SPELLS).map(([name, l]) => ({ name, desc: Object.entries(l).map(([n, s]) => `Druid level ${n}: ${s}`).join('\n') })) }];

  // Choices the class text asks for.
  const addChoice = (c, level, choice) => {
    const row = cls(c).levels[level - 1];
    row.choices.push({ late: true, ...choice });
    return row;
  };
  const warrior = (c, name, list) => {
    const text = feature(cls(c).levels[1].features, 'Fighting Style').desc;
    const [o] = optionsIn(text, [name]);
    addChoice(c, 2, { ...style, id: 'fighting-style', options: [...style.options, { ...o, cantrips: 2, cantripsFrom: list }] });
  };
  warrior('paladin', 'Blessed Warrior', 'cleric');
  warrior('ranger', 'Druidic Warrior', 'druid');
  cls('ranger').levels[1].expertise = 1;
  addChoice('ranger', 2, { id: 'explorer-languages', label: 'Deft Explorer languages', kind: 'language', count: 2,
    options: data.languages.filter((l) => !['Common', 'Druidic', "Thieves' Cant"].includes(l)).map((name) => ({ name, desc: '' })) });
  const pick = (c, level, name, names) => addChoice(c, level, { id: id(name), label: name, kind: 'option', count: 1, options: optionsIn(feature(cls(c).levels[level - 1].features, name).desc, names) });
  pick('cleric', 7, 'Blessed Strikes', ['Divine Strike', 'Potent Spellcasting']);
  pick('druid', 7, 'Elemental Fury', ['Potent Spellcasting', 'Primal Strike']);
  addChoice('barbarian', 3, skillChoice('primal-knowledge', 'Primal Knowledge', 1, cls('barbarian').skillChoice.from));
  const hunter = sub('ranger', 'hunter');
  const subPick = (s, name, names) => { const f = feature(s.features, name); return { id: id(name), label: name, kind: 'option', count: 1, level: f.level, late: true, options: optionsIn(f.desc, names) }; };
  hunter.choices = [subPick(hunter, "Hunter's Prey", ['Colossus Slayer', 'Horde Breaker']), subPick(hunter, 'Defensive Tactics', ['Escape the Horde', 'Multiattack Defense'])];
  sub('sorcerer', 'draconic-sorcery').choices = [{ id: 'elemental-affinity', label: 'Elemental Affinity', kind: 'option', count: 1, level: 6, late: true,
    options: ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison'].map((name) => ({ name, desc: `You have Resistance to ${name} damage, and add your Charisma modifier to one damage roll of a spell that deals ${name} damage.` })) }];

  // ---------- species ----------
  for (const s of data.species) {
    if (s.id === 'human') s.size = 'Medium or Small';
    if (s.size === 'Medium or Small') s.traitChoices.push({ id: 'size', label: 'Size', kind: 'option', count: 1, options: [{ name: 'Size: Medium', desc: 'You are Medium.' }, { name: 'Size: Small', desc: 'You are Small.' }] });
  }

  for (const s of data.species) {
    if (['elf', 'gnome', 'tiefling'].includes(s.id)) s.spellAbility = ['int', 'wis', 'cha'];
    if (s.id === 'tiefling') s.spells = ['thaumaturgy'];
    for (const r of s.subraces) {
      if (r.id === 'gnomish-lineage-forest-gnome') r.profCasts = ['speak-with-animals'];
      const list = LINEAGE_SPELLS[r.id];
      if (!list) continue;
      r.spells = [spellId(list[0])];
      r.laterSpells = [{ level: 3, id: spellId(list[1]) }, { level: 5, id: spellId(list[2]) }];
      // The spells themselves are on the Spells page from the level they arrive, so no "You know the spell…" traits for them.
      const before = r.traits.length;
      r.traits = r.traits.filter((t) => !list.slice(1).includes(t.name));
      if (before - r.traits.length !== 2) throw new Error(`srd-fixes: ${r.id} traits changed`);
    }
  }

  // ---------- spells ----------
  for (const s of data.spells) {
    const m = /^(.*?) Components?: ([VSM, ]+)$/.exec(s.range);
    if (m) { s.range = m[1]; s.components = m[2].trim(); }
    if (/^Concentration,? /.test(s.duration)) { s.concentration = true; s.duration = s.duration.replace(/^Concentration,? /, ''); }
  }
  const cut = (s, from, to, text) => {
    const a = s.desc.indexOf(from);
    const b = to ? s.desc.indexOf(to, a) : s.desc.length;
    if (a < 0 || b < 0) throw new Error(`srd-fixes: ${s.id} text changed`);
    s.desc = `${s.desc.slice(0, a).trimEnd()}\n${text}${to ? `\n${s.desc.slice(b).trimStart()}` : ''}`;
  };
  cut(byId(data.spells, 'confusion'), '1d10 Behavior for the Turn', 'At the end of each', CONFUSION);
  cut(byId(data.spells, 'control-weather'), 'When you cast the spell', null, WEATHER);
  cut(byId(data.spells, 'prismatic-spray'), 'Prismatic Rays 1d8 Ray', null, RAYS);

  // The Soldier's tool proficiency is a gaming set of the player's choice.
  byId(data.backgrounds, 'soldier').toolChoice = { choose: 1, desc: 'Choose one kind of gaming set', from: data.categories['gaming-sets'].map((x) => byId(data.gear, x).name) };

  // ---------- items ----------
  Object.assign(byId(data.weapons, 'trident'), { damage: '1d8', versatile: '1d10' });
  byId(data.weapons, 'sling').damageType = 'Bludgeoning';
  for (const [key, [weight, cost]] of Object.entries(ITEM_FIXES)) {
    const g = need(data.gear.find((x) => x.id === key || x.name === key), key);
    // The wrong values stay in `was`, so sheets that still have them can be corrected without touching a player's own.
    g.was = { ...(weight !== null ? { weight: g.weight } : {}), ...(cost ? { cost: g.cost } : {}) };
    if (weight !== null) for (const x of [g, ...data.weapons, ...data.armor]) if (x.id === g.id) x.weight = weight;
    if (cost) g.cost = cost;
  }
  return joinWords(data);
}
