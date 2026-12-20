// Builds src/data/monsters-2014.json and monsters-2024.json: every SRD creature stat block (SRD 5.1 / 5.2,
// CC-BY-4.0, from the 5e-bits/5e-database project), trimmed to what a follower card shows.
// Usage: node scripts/build-monsters.mjs /path/to/5e-database/src
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2];
if (!src) throw new Error('Pass the 5e-database src folder');
const ABS = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];

const cr = (n) => (n === 0.125 ? '1/8' : n === 0.25 ? '1/4' : n === 0.5 ? '1/2' : String(n));
const camel = (s) => s.replace(/-([a-z])/g, (_m, c) => c.toUpperCase());
const list = (a) => (a ?? []).map((x) => (typeof x === 'string' ? x : x.name ?? x.index)).join(', ');
const speedText = (s) => Object.entries(s ?? {}).map(([k, v]) => (k === 'walk' ? v : k === 'hover' ? (v ? 'hover' : '') : `${k} ${v}`)).filter(Boolean).join(', ');
const sensesText = (s) => Object.entries(s ?? {}).map(([k, v]) => (k === 'passive_perception' ? `Passive Perception ${v}` : `${k.replace(/_/g, ' ')} ${v}`)).join(', ');

/** Attack bonus, damage dice and type from the action data, or read from its text. */
function action(a) {
  const out = { n: a.name, d: a.desc ?? '' };
  if (typeof a.attack_bonus === 'number') out.atk = a.attack_bonus;
  else {
    const m = out.d.match(/(?:Attack(?: Roll)?:)\s*\+(\d+)/);
    if (m) out.atk = Number(m[1]);
  }
  const dmg = (a.damage ?? []).find((x) => x.damage_dice);
  if (dmg) { out.dmg = String(dmg.damage_dice).replace(/\s+/g, ''); out.type = (dmg.damage_type?.name ?? '').toLowerCase(); }
  else {
    const m = out.d.match(/Hit:\s*(?:\d+\s*\(([^)]+)\)|(\d+))\s+([A-Za-z]+)\s+damage/);
    if (m) { out.dmg = (m[1] ?? m[2]).replace(/\s+/g, ''); out.type = m[3].toLowerCase(); }
  }
  const dc = (a.dc && a.dc.dc_value) || Number(out.d.match(/DC (\d+)/)?.[1] ?? 0);
  if (dc) out.dc = dc;
  return out;
}

function build(ed) {
  const raw = JSON.parse(readFileSync(join(src, ed, 'en', '5e-SRD-Monsters.json'), 'utf8'));
  return raw.map((m) => {
    const ac = m.armor_class?.[0] ?? { value: 10 };
    const saves = {}; const skills = {};
    for (const p of m.proficiencies ?? []) {
      const id = p.proficiency.index;
      if (id.startsWith('saving-throw-')) saves[id.slice(13)] = p.value;
      if (id.startsWith('skill-')) skills[camel(id.slice(6))] = p.value;
    }
    const o = {
      id: m.index, name: m.name, size: m.size, type: m.subtype ? `${m.type} (${m.subtype})` : m.type, align: m.alignment ?? '',
      ac: ac.value, acNote: ac.armor?.map((x) => x.name).join(', ') || (ac.type && !['dex', 'natural'].includes(ac.type) ? ac.type : ac.type === 'natural' ? 'natural armor' : ''),
      hp: m.hit_points, hd: m.hit_points_roll || m.hit_dice, speed: speedText(m.speed),
      scores: ABS.map((a) => m[a]), cr: cr(m.challenge_rating), xp: m.xp ?? 0, pb: m.proficiency_bonus ?? 2,
      senses: sensesText(m.senses), languages: m.languages || '',
      traits: (m.special_abilities ?? []).map((a) => ({ n: a.name, d: a.desc })),
      actions: (m.actions ?? []).map(action),
    };
    if (Object.keys(saves).length) o.saves = saves;
    if (Object.keys(skills).length) o.skills = skills;
    for (const [k, key] of [['vul', 'damage_vulnerabilities'], ['res', 'damage_resistances'], ['imm', 'damage_immunities'], ['condImm', 'condition_immunities']]) {
      const t = list(m[key]); if (t) o[k] = t;
    }
    if (m.bonus_actions?.length) o.bonus = m.bonus_actions.map(action);
    if (m.reactions?.length) o.reactions = m.reactions.map((a) => ({ n: a.name, d: a.desc }));
    if (m.legendary_actions?.length) o.legendary = m.legendary_actions.map((a) => ({ n: a.name, d: a.desc }));
    return o;
  }).sort((a, b) => a.name.localeCompare(b.name));
}

for (const ed of ['2014', '2024']) {
  const out = build(ed);
  const file = join('src', 'data', `monsters-${ed}.json`);
  writeFileSync(file, JSON.stringify(out));
  console.log(file, out.length, 'creatures', Math.round(JSON.stringify(out).length / 1024), 'KB');
}
