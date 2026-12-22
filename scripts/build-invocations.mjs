// Eldritch Invocation options for both editions (SRD 5.1 / 5.2.1, CC-BY-4.0).
// 2014 comes from 5e-bits/5e-database; the 2024 list is not in that database, so it is read from the SRD 5.2.1
// Markdown conversion (github.com/oldmanumby/dnd.srd.5.2.1, Warlock.md).
// Usage: node scripts/build-invocations.mjs /tmp/5e-database/src /tmp/srd521/03_Character_Classes/Character_Classes_Each/Warlock.md
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [root, md] = process.argv.slice(2);
if (!root || !md) throw new Error('Pass the path to 5e-database/src and to Warlock.md');

const PACT14 = { 'pact-of-the-blade': 'Pact of the Blade', 'pact-of-the-chain': 'Pact of the Chain', 'pact-of-the-tome': 'Pact of the Tome' };
const f14 = JSON.parse(readFileSync(join(root, '2014', 'en', '5e-SRD-Features.json'), 'utf8'))
  .filter((f) => f.index.startsWith('eldritch-invocation-'))
  .map((f) => {
    const pre = f.prerequisites ?? [];
    const lv = pre.find((p) => p.type === 'level')?.level ?? 0;
    const feat = pre.find((p) => p.type === 'feature')?.feature.split('/').pop();
    const spell = pre.find((p) => p.type === 'spell')?.spell.split('/').pop();
    const out = { name: f.name.replace(/^Eldritch Invocation: /, ''), level: lv, desc: f.desc.join('\n') };
    if (feat) out.pact = PACT14[feat];
    if (spell) out.spell = spell;
    out.prereq = [lv ? `${ordinal(lv)} level` : '', out.pact ?? '', spell ? 'Eldritch blast cantrip' : ''].filter(Boolean).join(', ');
    return out;
  })
  .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));

function ordinal(n) { return `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`; }

// 2024: "### Name" blocks between "## Eldritch Invocation Options" and the spell list.
const src = readFileSync(md, 'utf8');
const body = src.split('## Eldritch Invocation Options')[1].split('\n## ')[0];
const f24 = body.split('\n### ').slice(1).map((block) => {
  let [head, ...rest] = block.split('\n');
  let text = rest.join('\n').trim();
  let prereq = '';
  const inHead = head.match(/^(.*?) Prerequisite: (.*)$/); // one heading in the conversion has the prerequisite on it
  if (inHead) { head = inHead[1]; prereq = inHead[2]; }
  const m = text.match(/^\*Prerequisite: ([^*]+)\*\s*/);
  if (m) { prereq = m[1]; text = text.slice(m[0].length); }
  const out = { name: head.trim(), level: Number(prereq.match(/Level (\d+)\+/)?.[1] ?? 0), desc: '' };
  const needs = prereq.match(/(Pact of the \w+|Thirsting Blade) Invocation/);
  if (needs) out.pact = needs[1];
  if (/Cantrip/.test(prereq)) out.cantrip = prereq.replace(/^.*?(a Warlock Cantrip[^,]*)$/, '$1');
  out.repeatable = /\*\*\*Repeatable\.\*\*\*/.test(text) || undefined;
  out.desc = text.replace(/\*\*\*(.+?)\*\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/ ,/g, ',').replace(/--/g, '—').replace(/\n{2,}/g, '\n').trim();
  out.prereq = prereq;
  return out;
});

writeFileSync('src/data/invocations.json', JSON.stringify({ 2014: f14, 2024: f24 }));
console.log('2014', f14.length, '2024', f24.length);
