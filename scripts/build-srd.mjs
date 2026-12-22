// Turn the 5e-bits/5e-database SRD JSON (MIT; SRD content CC-BY-4.0) into the compact data the creation wizard uses.
// Usage: git clone --depth 1 https://github.com/5e-bits/5e-database.git /tmp/5e-database
//        node scripts/build-srd.mjs /tmp/5e-database/src
// Writes src/data/srd-2014.json and src/data/srd-2024.json. Only level-1 creation data is kept for now.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixSrd } from './srd-fixes.mjs';

const root = process.argv[2];
if (!root) throw new Error('Pass the path to 5e-database/src');

// Some 2024 strings were saved with Windows-1252 mojibake ("â€™"); turn them back into the real characters.
const FIX = { 'â€™': '’', 'â€˜': '‘', 'â€œ': '“', 'â€\u009d': '”', 'â€"': '—', 'â€“': '–', 'â€”': '—', 'Ã©': 'é', 'â€¦': '…' };
const fix = (s) => (typeof s === 'string' ? Object.entries(FIX).reduce((t, [a, b]) => t.split(a).join(b), s) : s);
const text = (d) => fix(Array.isArray(d) ? d.join('\n') : d ?? '');

const SKILL_ID = {
  acrobatics: 'acrobatics', 'animal-handling': 'animalHandling', arcana: 'arcana', athletics: 'athletics',
  deception: 'deception', history: 'history', insight: 'insight', intimidation: 'intimidation',
  investigation: 'investigation', medicine: 'medicine', nature: 'nature', perception: 'perception',
  performance: 'performance', persuasion: 'persuasion', religion: 'religion', 'sleight-of-hand': 'sleightOfHand',
  stealth: 'stealth', survival: 'survival',
};
const ALL_SKILLS = Object.values(SKILL_ID);
const skillOf = (index) => SKILL_ID[index.replace(/^skill-/, '')] ?? null;
const ABIL = (x) => x.index ?? x;

function build(ed) {
  const L = (name) => JSON.parse(readFileSync(join(root, ed, 'en', `5e-SRD-${name}.json`), 'utf8'));
  const classes = L('Classes');
  const levels = L('Levels');
  const features = Object.fromEntries(L('Features').map((f) => [f.index, f]));
  const equipment = L('Equipment');
  const eqById = Object.fromEntries(equipment.map((e) => [e.index, e]));
  const cats = Object.fromEntries(L('Equipment-Categories').map((c) => [c.index, c]));
  const spellsRaw = L('Spells');
  const feats = L('Feats');
  const traits = Object.fromEntries(L('Traits').map((t) => [t.index, t]));
  const spellLevel = Object.fromEntries(spellsRaw.map((s) => [s.index, s.level]));
  const usedCats = new Set();

  const name = (ref) => fix(eqById[ref.index]?.name ?? ref.name);
  const catItems = (idx) => {
    usedCats.add(idx);
    return (cats[idx]?.equipment ?? []).map((e) => e.index).filter((i) => eqById[i]);
  };

  // Item ids a choice can pick from; nested choices are flattened.
  const fromOf = (f) => f.option_set_type === 'equipment_category'
    ? catItems(f.equipment_category.index)
    : f.options.flatMap((y) => (y.option_type === 'choice' ? fromOf(y.choice.from) : [(y.of ?? y.item).index]));

  // Equipment options → { label, items: [{id,name,qty}], gold, picks: [{label, from, count}] }
  function option(o) {
    const out = { label: '', items: [], gold: 0, picks: [] };
    const add = (x) => {
      if (x.option_type === 'counted_reference') {
        const ref = x.of;
        if (!eqById[ref.index] && cats[ref.index]) out.picks.push({ label: fix(ref.name), from: catItems(ref.index), count: x.count });
        else out.items.push({ id: ref.index, name: name(ref), qty: x.count });
      } else if (x.option_type === 'reference') {
        out.items.push({ id: x.item.index, name: name(x.item), qty: 1 });
      } else if (x.option_type === 'money') {
        out.gold += x.unit === 'gp' ? x.count : x.unit === 'sp' ? x.count / 10 : x.count / 100;
      } else if (x.option_type === 'choice') {
        const ch = x.choice;
        const from = fromOf(ch.from);
        out.picks.push({ label: fix(ch.desc ?? ch.from.equipment_category?.name ?? 'Choose'), from, count: ch.choose });
      } else if (x.option_type === 'multiple') {
        x.items.forEach(add);
      } else {
        throw new Error(`Unknown option type ${x.option_type}`);
      }
    };
    add(o);
    const parts = [...out.items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)), ...out.picks.map((p) => p.label)];
    if (out.gold) parts.push(`${out.gold} GP`);
    out.label = parts.join(', ');
    return out;
  }
  function group(g) {
    if (g.from.option_set_type === 'equipment_category') {
      const o = { label: fix(g.from.equipment_category.name), items: [], gold: 0, picks: [{ label: fix(g.from.equipment_category.name), from: catItems(g.from.equipment_category.index), count: g.choose }] };
      return { desc: fix(g.desc ?? `Choose ${g.from.equipment_category.name}`), options: [o] };
    }
    return { desc: fix(g.desc ?? ''), options: g.from.options.map(option) };
  }
  const fixedGroup = (list, gold = 0) => ({
    desc: 'You also get',
    options: [{ label: '', items: list.map((e) => ({ id: e.equipment.index, name: name(e.equipment), qty: e.quantity })), gold, picks: [] }],
  });

  const profOptions = (f) => (f.options ?? []).flatMap((o) => (o.option_type === 'choice' ? profOptions(o.choice.from) : o.item ? [profName(o.item)] : []));
  const profName = (p) => fix(p.name.replace(/^(Skill|Tool|Saving Throw): /, ''));
  const featureOut = (f) => ({ name: fix(f.name), desc: text(f.desc ?? f.description) });

  // Structured level-1 choices
  function choicesFrom(f) {
    const out = [];
    const fs = f.feature_specific ?? {};
    if (fs.subfeature_options) {
      out.push({ id: f.index, label: fix(f.name), kind: 'option', count: fs.subfeature_options.choose,
        options: fs.subfeature_options.from.options.map((o) => featureOut(features[o.item.index] ?? o.item)).map((o) => ({ ...o, name: o.name.replace(/^Fighting Style: /, '') })) });
    }
    for (const key of ['enemy_type_options', 'terrain_type_options']) {
      if (fs[key]) out.push({ id: `${f.index}-${key}`, label: fix(f.name), kind: 'option', count: fs[key].choose, options: fs[key].from.options.map((s) => ({ name: s[0].toUpperCase() + s.slice(1), desc: '' })) });
    }
    if (fs.expertise_options) out.push({ id: f.index, label: 'Expertise', kind: 'expertise', count: 2 });
    return out;
  }

  const outClasses = classes.map((c) => {
    const lvl1 = levels.find((l) => l.level === 1 && l.class.index === c.index && !l.subclass);
    const profs = c.proficiencies.filter((p) => !p.index.startsWith('saving-throw'));
    const isArmor = (p) => /armor|shields/.test(p.index);
    const isTool = (p) => /tools|kit|supplies|instrument/.test(p.index);
    const skillChoice = c.proficiency_choices.find((p) => /skill/i.test(p.desc) || p.from.options?.some((o) => o.item?.index?.startsWith('skill-')));
    const toolChoice = c.proficiency_choices.find((p) => p !== skillChoice);
    const skillFrom = /any/i.test(skillChoice.desc) && !skillChoice.from.options?.length ? ALL_SKILLS
      : (skillChoice.from.options ?? []).map((o) => skillOf(o.item.index)).filter(Boolean);
    const sc = lvl1.spellcasting;
    const choices = [];
    const feats1 = lvl1.features.map((r) => features[r.index]).filter(Boolean);
    for (const f of feats1) choices.push(...choicesFrom(f));
    if (ed === '2024') {
      if (feats1.some((f) => /expertise/.test(f.index))) choices.push({ id: 'expertise', label: 'Expertise', kind: 'expertise', count: 2 });
      if (c.index === 'fighter') choices.push({ id: 'fighting-style', label: 'Fighting Style', kind: 'option', count: 1, options: feats.filter((x) => x.type === 'fighting-style').map((x) => ({ name: fix(x.name), desc: text(x.description) })) });
      if (c.index === 'cleric') choices.push({ id: 'divine-order', label: 'Divine Order', kind: 'option', count: 1, options: [
        { name: 'Protector', desc: 'Trained for battle: proficiency with Martial weapons and training with Heavy armor.', profs: ['Heavy Armor', 'Martial Weapons'] },
        { name: 'Thaumaturge', desc: 'One extra cantrip from the Cleric list, and add your Wisdom modifier (min +1) to Intelligence (Arcana or Religion) checks.', cantrips: 1 },
      ] });
      if (c.index === 'druid') choices.push({ id: 'primal-order', label: 'Primal Order', kind: 'option', count: 1, options: [
        { name: 'Magician', desc: 'One extra cantrip from the Druid list, and add your Wisdom modifier (min +1) to Intelligence (Arcana or Nature) checks.', cantrips: 1 },
        { name: 'Warden', desc: 'Trained for battle: proficiency with Martial weapons and training with Medium armor.', profs: ['Medium Armor', 'Martial Weapons'] },
      ] });
      if (c.index === 'warlock') choices.push({ id: 'invocation', label: 'Eldritch Invocation', kind: 'text', count: 1 });
    }
    let subclass;
    if (ed === '2014') {
      const sl = levels.find((l) => l.level === 1 && l.class.index === c.index && l.subclass);
      if (sl) {
        const sf = sl.features.map((r) => features[r.index]).filter(Boolean);
        subclass = { name: fix(sl.subclass.name), features: sf.map(featureOut), choices: sf.flatMap(choicesFrom),
          // Not in the structured data: Life Domain's Bonus Proficiency and Draconic Resilience.
          profs: sl.subclass.index === 'life' ? ['Heavy Armor'] : [], hpPerLevel: sl.subclass.index === 'draconic' ? 1 : 0, unarmoredBase: sl.subclass.index === 'draconic' ? 13 : 0 };
      }
    }
    const prepared = sc ? (sc.prepared_spells ?? sc.spells_known ?? null) : null;
    return {
      id: c.index,
      name: fix(c.name),
      hitDie: c.hit_die,
      saves: c.saving_throws.map(ABIL),
      armor: profs.filter(isArmor).map(profName),
      weapons: profs.filter((p) => !isArmor(p) && !isTool(p)).map(profName),
      weaponProfIds: profs.filter((p) => !isArmor(p) && !isTool(p)).map((p) => p.index),
      tools: profs.filter(isTool).map(profName),
      skillChoice: { choose: skillChoice.choose, from: skillFrom },
      toolChoice: toolChoice ? { choose: toolChoice.choose, desc: fix(toolChoice.desc), from: profOptions(toolChoice.from) } : null,
      equipment: [
        ...(c.starting_equipment?.length ? [fixedGroup(c.starting_equipment)] : []),
        ...(c.starting_equipment_options ?? []).map(group),
      ],
      // 2014 paladins and rangers start casting at level 2: kept here with no level 1 slots, so Level up knows their ability.
      spellcasting: sc && c.spellcasting ? {
        ability: c.spellcasting?.spellcasting_ability?.index ?? null,
        cantrips: sc.cantrips_known ?? 0,
        // null = "ability modifier + level" (2014 prepared casters)
        prepared,
        slots1: sc.spell_slots_level_1 ?? 0,
        pact: c.index === 'warlock',
        spellbook: c.index === 'wizard' ? 6 : 0,
      } : null,
      features: feats1.map(featureOut),
      choices,
      subclass: subclass ?? null,
      // Paladin, Ranger and Rogue know 2 masteries; the source table only lists the count for Barbarian and Fighter.
      masteries: lvl1.class_specific?.weapon_mastery ?? (ed === '2024' && ['paladin', 'ranger', 'rogue'].includes(c.index) ? 2 : 0),
      classSpecific: lvl1.class_specific ?? null,
    };
  });

  // Species / races
  const traitOut = (t) => ({ name: fix(t.name), desc: text(t.desc ?? t.description) });
  function speciesBits(traitRefs) {
    const out = { traits: [], skills: [], profs: [], skillChoice: null, toolChoice: null, languageChoice: 0, traitChoices: [], cantripChoice: null, spells: [], featChoice: null, speedOverride: null };
    for (const r of traitRefs) {
      const t = traits[r.index];
      if (!t) continue;
      out.traits.push(traitOut(t));
      for (const p of t.proficiencies ?? []) {
        const s = skillOf(p.index);
        if (s && p.index.startsWith('skill-')) out.skills.push(s); else out.profs.push(profName(p));
      }
      const pc = t.proficiency_choices;
      if (pc) {
        const ids = pc.from.options.map((o) => o.item.index);
        const skills = ids.map((i) => (i.startsWith('skill-') || SKILL_ID[i] ? skillOf(i) : null)).filter(Boolean);
        if (skills.length) out.skillChoice = { choose: pc.choose, from: skills };
        else out.toolChoice = { choose: pc.choose, desc: fix(pc.desc ?? t.name), from: pc.from.options.map((o) => fix(o.item.name)) };
      }
      if (t.language_options) out.languageChoice += t.language_options.choose;
      const ts = t.trait_specific ?? {};
      if (ts.subtrait_options) out.traitChoices.push({ id: t.index, label: fix(t.name), kind: 'option', count: ts.subtrait_options.choose,
        options: ts.subtrait_options.from.options.map((o) => { const st = traits[o.item.index]; return { name: fix(o.item.name), desc: st?.trait_specific?.damage_type ? `${st.trait_specific.damage_type.name} damage; ${text(st.trait_specific.breath_weapon?.desc ?? '')}` : '' }; }) });
      if (ts.spell_options) out.cantripChoice = { from: ts.spell_options.from.options.map((o) => o.item.index), label: fix(t.name) };
      for (const s of t.spells ?? []) if (spellLevel[s.spell.index] === 0 || t.index === 'gnomish-lineage-forest-gnome') out.spells.push(s.spell.index);
      if (t.speed) out.speedOverride = t.speed;
      if (t.index === 'versatile' && ed === '2024') out.featChoice = 'origin';
    }
    return out;
  }
  let species;
  if (ed === '2014') {
    const subs = Object.fromEntries(L('Subraces').map((s) => [s.index, s]));
    species = L('Races').map((r) => ({
      id: r.index, name: fix(r.name), size: r.size, speed: r.speed,
      bonuses: Object.fromEntries(r.ability_bonuses.map((b) => [b.ability_score.index, b.bonus])),
      bonusChoice: r.ability_bonus_options ? { choose: r.ability_bonus_options.choose, amount: 1, from: r.ability_bonus_options.from.options.map((o) => o.ability_score.index) } : null,
      languages: r.languages.map((l) => fix(l.name)),
      ...(() => { const b = speciesBits(r.traits); b.languageChoice += r.language_options?.choose ?? 0; return b; })(),
      subraces: r.subraces.map((ref) => { const s = subs[ref.index]; return {
        id: s.index, name: fix(s.name),
        bonuses: Object.fromEntries(s.ability_bonuses.map((b) => [b.ability_score.index, b.bonus])),
        hpPerLevel: s.index === 'hill-dwarf' ? 1 : 0,
        ...speciesBits(s.racial_traits),
      }; }),
    }));
  } else {
    const subs = Object.fromEntries(L('Subspecies').map((s) => [s.index, s]));
    species = L('Species').map((r) => ({
      id: r.index, name: fix(r.name), size: r.size ?? (r.size_options ? 'Medium or Small' : 'Medium'), speed: r.speed,
      bonuses: {}, bonusChoice: null, languages: [], hpPerLevel: r.index === 'dwarf' ? 1 : 0,
      ...speciesBits(r.traits),
      subraces: (r.subspecies ?? []).map((ref) => { const s = subs[ref.index]; return {
        id: s.index, name: fix(s.name), bonuses: {}, hpPerLevel: 0, damageType: s.damage_type?.name ?? null,
        ...speciesBits(s.traits),
      }; }),
    }));
  }

  // Backgrounds
  const backgrounds = L('Backgrounds').map((b) => {
    const profs = b.starting_proficiencies ?? b.proficiencies ?? [];
    return {
      id: b.index, name: fix(b.name),
      skills: profs.map((p) => (p.index.startsWith('skill-') ? skillOf(p.index) : null)).filter(Boolean),
      tools: profs.filter((p) => !p.index.startsWith('skill-')).map(profName),
      languageChoice: b.language_options?.choose ?? 0,
      abilityOptions: (b.ability_scores ?? []).map(ABIL),
      // Data fix: the Sage's Magic Initiate is the Wizard list (missing in the data).
      feat: b.feat ? { id: b.feat.index, name: fix(b.feat.name), note: b.feat.note || (b.index === 'sage' ? 'Wizard' : '') } : null,
      equipment: ed === '2014'
        ? [fixedGroup(b.starting_equipment ?? [], b.starting_gold?.quantity ?? 0), ...(b.starting_equipment_options ?? []).map(group)]
        : (b.equipment_options ?? []).map(group),
      feature: b.feature ? { name: fix(b.feature.name), desc: text(b.feature.desc) } : null,
    };
  });

  const spells = spellsRaw.map((s) => ({
    id: s.index, name: fix(s.name), level: s.level, school: s.school.name,
    classes: s.classes.map((c) => c.index), concentration: !!s.concentration, ritual: !!s.ritual,
    castingTime: fix(s.casting_time), range: fix(s.range), duration: fix(s.duration), components: s.components.join(', '),
    desc: text(s.desc ?? s.description), higher: text(s.higher_level), material: fix(s.material ?? ''),
  }));

  const weapons = equipment.filter((e) => e.damage && (e.weapon_category || e.equipment_categories?.some((c) => c.index === 'weapons'))).map((e) => {
    const catIds = (e.equipment_categories ?? []).map((c) => c.index);
    return {
      id: e.index, name: fix(e.name),
      category: e.weapon_category ?? (catIds.includes('martial-weapons') ? 'Martial' : 'Simple'),
      ranged: (e.weapon_range ?? (catIds.includes('ranged-weapons') ? 'Ranged' : 'Melee')) === 'Ranged',
      damage: e.damage.damage_dice, damageType: e.damage.damage_type.name,
      versatile: e.two_handed_damage?.damage_dice ?? '',
      properties: (e.properties ?? []).map((p) => p.name).filter((p) => p !== 'Monk'),
      range: e.range?.long ? `${e.range.normal}/${e.range.long} ft`
        : `${e.range?.normal ?? 5} ft${e.throw_range?.long ? ` (thrown ${e.throw_range.normal}/${e.throw_range.long} ft)` : ''}`,
      weight: e.weight ?? 0,
      mastery: e.mastery?.name ?? '',
    };
  });
  const armor = equipment.filter((e) => e.armor_class).map((e) => {
    const catIds = (e.equipment_categories ?? []).map((c) => c.index);
    // Data fix: the 2024 data files Hide Armor under light armor; it is medium armor in both editions.
    const category = e.index === 'hide-armor' ? 'Medium' : e.armor_category ?? (catIds.includes('shields') ? 'Shield' : catIds.includes('heavy-armor') ? 'Heavy' : catIds.includes('medium-armor') ? 'Medium' : 'Light');
    return {
      id: e.index, name: fix(e.name), category,
      base: e.armor_class.base, dex: !!e.armor_class.dex_bonus, maxDex: e.armor_class.max_bonus ?? null,
      weight: e.weight ?? 0, strMin: e.str_minimum ?? 0, stealthDis: !!e.stealth_disadvantage,
    };
  });
  const GENERIC = new Set(['weapons', 'weapon', 'armor', 'melee-weapons', 'ranged-weapons', 'simple-weapons', 'martial-weapons', 'tools']);
  const categoryOf = (e) => {
    if (e.gear_category) return fix(e.gear_category.name);
    if (e.category_range) return `${e.category_range} Weapon`;
    if (e.armor_category) return e.armor_category === 'Shield' ? 'Shield' : `${e.armor_category} Armor`;
    if (e.tool_category) return fix(e.tool_category);
    const cs = e.equipment_categories ?? (e.equipment_category ? [e.equipment_category] : []);
    const specific = cs.find((c) => !GENERIC.has(c.index)) ?? cs[0];
    return specific ? fix(specific.name).replace(/s$/, '') : 'Gear';
  };
  const gear = equipment.map((e) => ({ id: e.index, name: fix(e.name), weight: e.weight ?? 0,
    category: categoryOf(e),
    cost: e.cost ? `${e.cost.quantity} ${e.cost.unit.toUpperCase()}` : '',
    desc: text(e.desc ?? e.description ?? ''),
    contents: (e.contents ?? []).map((c) => ({ id: c.item.index, qty: c.quantity })) }));
  const weaponProperties = Object.fromEntries(L('Weapon-Properties').map((p) => [fix(p.name), text(p.desc ?? p.description)]));
  const masteryRules = ed === '2024' ? Object.fromEntries(L('Weapon-Mastery-Properties').map((p) => [fix(p.name), text(p.desc ?? p.description)])) : {};

  const categories = Object.fromEntries([...usedCats, 'simple-weapons', 'martial-weapons'].map((i) => [i, catItems(i)]));
  const languages = L('Languages').map((l) => fix(l.name));
  // ---------- Level up: level tables 1-20, subclasses, multiclassing, feats ----------
  const subclassesRaw = L('Subclasses');
  const ABIL_IDS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const placeholder = (name, cls) => {
    const flavors = subclassesRaw.filter((x) => x.class.index === cls.index).map((x) => fix(x.subclass_flavor ?? '')).filter(Boolean);
    return flavors.includes(name) || / feature$/i.test(name) || /^.* Subclass$/.test(name) || /^Ability Score Improvement$/.test(name) || /^Epic Boon$/.test(name);
  };
  const usesFrom = (cs) => {
    if (!cs) return {};
    // 9999 stands for unlimited (2014 Rage at level 20): no count, src/lib/featureUses.ts knows about it.
    const pick = (k) => (typeof cs[k] === 'number' && cs[k] < 9999 ? cs[k] : undefined);
    return Object.fromEntries(Object.entries({
      Rage: pick('rage_count'), Ki: pick('ki_points'), "Monk's Focus": pick('focus_points'), 'Font of Magic': pick('sorcery_points'),
      'Channel Divinity': pick('channel_divinity_charges'), 'Action Surge': pick('action_surges'), Indomitable: pick('indomitable_uses'),
      'Second Wind': pick('second_wind_uses'), 'Wild Shape': pick('wild_shape_uses'),
    }).filter(([, v]) => v !== undefined));
  };
  for (const oc of outClasses) {
    const raw = classes.find((x) => x.index === oc.id);
    const subs = subclassesRaw.filter((x) => x.class.index === oc.id);
    const subLevels = levels.filter((l) => l.subclass && l.class?.index === oc.id);
    const subStart = ed === '2024' ? 3
      : Math.min(...subLevels.map((l) => l.level), ...subs.flatMap((x) => (x.subclass_levels ? [] : [])), 20);
    oc.subclassLevel = subStart;
    oc.levels = Array.from({ length: 20 }, (_, i) => i + 1).map((lv) => {
      const l = levels.find((x) => x.level === lv && x.class.index === oc.id && !x.subclass);
      const fs = (l?.features ?? []).map((r) => features[r.index]).filter(Boolean);
      const sc = l?.spellcasting;
      return {
        level: lv,
        features: fs.filter((f) => !placeholder(fix(f.name), raw)).map(featureOut),
        choices: lv === 1 ? [] : fs.flatMap(choicesFrom),
        expertise: lv > 1 && fs.some((f) => /^expertise/i.test(f.name)) ? 2 : 0,
        asi: fs.some((f) => /^Ability Score Improvement$/.test(f.name)),
        epicBoon: fs.some((f) => /^Epic Boon$/.test(f.name)),
        slots: sc ? Array.from({ length: 9 }, (_, k) => sc[`spell_slots_level_${k + 1}`] ?? 0) : [],
        cantrips: sc?.cantrips_known ?? 0,
        prepared: sc ? (sc.prepared_spells ?? sc.spells_known ?? null) : null,
        uses: usesFrom(l?.class_specific),
        masteries: l?.class_specific?.weapon_mastery ?? (ed === '2024' && ['paladin', 'ranger', 'rogue'].includes(oc.id) ? 2 : 0),
        invocations: l?.class_specific?.invocations_known ?? l?.class_specific?.eldritch_invocations ?? 0,
      };
    });
    oc.subclasses = subs.map((x) => {
      const feats2 = ed === '2024'
        ? (x.features ?? []).map((f) => ({ level: f.level, name: fix(f.name), desc: text(f.description ?? f.desc) }))
        : subLevels.filter((l) => l.subclass.index === x.index).flatMap((l) => l.features.map((r) => features[r.index]).filter(Boolean).map((f) => ({ level: l.level, ...featureOut(f) })));
      return {
        id: x.index, name: fix(x.name), desc: text(x.summary ?? x.desc ?? x.description).split('\n')[0],
        features: feats2,
        // Options picked with a subclass feature after level 1 (Hunter's Prey, Defensive Tactics…).
        choices: ed === '2024' ? [] : subLevels.filter((l) => l.level > 1 && l.subclass.index === x.index).flatMap((l) => l.features.map((r) => features[r.index]).filter(Boolean)
          .flatMap((f) => choicesFrom(f).map((ch) => ({ ...ch, level: l.level, late: true, options: ch.options?.map((o) => ({ ...o, name: o.name.replace(`${ch.label}: `, '') })) })))),
        spells: (x.spells ?? []).map((sp) => ({ level: Number((sp.prerequisites?.[0]?.index ?? '-1').split('-').pop()), id: sp.spell.index })),
      };
    });
    const mc = raw.multi_classing ?? {};
    oc.multiclass = {
      all: (mc.prerequisites ?? []).map((p) => p.ability_score.index),
      any: (mc.prerequisite_options?.from?.options ?? []).map((p) => p.ability_score.index),
      profs: (mc.proficiencies ?? []).map((p) => fix(p.name)),
      skillChoice: mc.proficiency_choices?.[0] ? { choose: mc.proficiency_choices[0].choose, from: (mc.proficiency_choices[0].from.options ?? []).map((o) => skillOf(o.item.index)).filter(Boolean) } : null,
    };
    if (oc.multiclass.skillChoice && !oc.multiclass.skillChoice.from.length) oc.multiclass.skillChoice.from = ALL_SKILLS;
    void ABIL_IDS;
  }
  const levelFeats = feats.filter((f) => ed === '2014' || f.type === 'general' || f.type === 'epic-boon').filter((f) => f.index !== 'ability-score-improvement').map((f) => {
    const opts = f.prerequisite_options?.from?.options ?? (Array.isArray(f.prerequisites) ? f.prerequisites : []);
    const desc = text(f.desc ?? f.description);
    const inc = /Increase your ([A-Za-z, ]+?) score by 1/.exec(desc);
    const incAbilities = /one ability score of your choice/i.test(desc) ? ABIL_IDS
      : inc ? ABIL_IDS.filter((a) => new RegExp({ str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' }[a]).test(inc[1])) : [];
    return {
      id: f.index, name: fix(f.name), type: f.type ?? 'general', desc,
      minLevel: f.prerequisites?.minimum_level ?? 0,
      scoreAny: opts.filter((o) => o.ability_score).map((o) => ({ ability: o.ability_score.index, min: o.minimum_score })),
      increase: incAbilities, maxScore: /maximum of 30/.test(desc) ? 30 : 20,
    };
  });

  const originFeats = feats.filter((f) => f.type === 'origin' || ed === '2014').map((f) => ({ id: f.index, name: fix(f.name), type: f.type ?? 'general', desc: text(f.desc ?? f.description) }));

  const skillNames = Object.fromEntries(L('Skills').map((s) => [skillOf(s.index), fix(s.name)]));
  return fixSrd({ edition: ed, classes: outClasses, species, backgrounds, feats: originFeats, levelFeats, spells, weapons, armor, gear, categories, languages, weaponProperties, masteryRules }, { skillNames });
}

for (const ed of ['2014', '2024']) {
  const data = build(ed);
  const out = join('src', 'data', `srd-${ed}.json`);
  writeFileSync(out, JSON.stringify(data));
  console.log(out, Math.round(JSON.stringify(data).length / 1024), 'KB', data.classes.length, 'classes', data.species.length, 'species', data.backgrounds.length, 'backgrounds', data.spells.length, 'spells');
}
