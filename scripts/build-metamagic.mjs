// Builds src/data/metamagic.json: the Sorcerer's Metamagic options with their sorcery point costs.
// 2014 from our own SRD 5.1 data (src/data/srd-2014.json, sorcerer level 3 choice), 2024 from the SRD 5.2.1
// Markdown conversion (github.com/oldmanumby/dnd.srd.5.2.1, Sorcerer.md). Both CC-BY-4.0.
// Usage: node scripts/build-metamagic.mjs /tmp/srd521/03_Character_Classes/Character_Classes_Each/Sorcerer.md
import { readFileSync, writeFileSync } from 'node:fs';

const md = process.argv[2];
if (!md) throw new Error('Pass the path to Sorcerer.md');

// "spell level" = Twinned Spell in 2014 (points equal to the spell's level, 1 for a cantrip).
const out = { '2014': [], '2024': [] };

const s14 = JSON.parse(readFileSync(new URL('../src/data/srd-2014.json', import.meta.url), 'utf8')).classes.find((c) => c.id === 'sorcerer');
for (const o of s14.levels.find((r) => r.level === 3).choices[0].options) {
  const name = o.name.replace(/^Metamagic:\s*/, '');
  const m = o.desc.match(/spend (\d+) sorcery points?/i);
  const cost = name === 'Twinned Spell' ? 'level' : Number(m?.[1] ?? 1);
  out['2014'].push({ name, cost, desc: o.desc });
}

const text = readFileSync(md, 'utf8');
const part = text.slice(text.indexOf('## Metamagic Options'), text.indexOf('## Sorcerer Spell List'));
for (const block of part.split(/^### /m).slice(1)) {
  const [head, ...rest] = block.split('\n');
  const body = rest.join('\n');
  const cost = Number(body.match(/\*Cost: (\d+) Sorcery Point/)?.[1] ?? 1);
  let desc = body.replace(/\*Cost:[^*]*\*/, '').replace(/\s*\*\s*(\w[^*]*?)\s*\*\s*/g, ' $1 ').replace(/ ,/g, ',').trim().replace(/\n{2,}/g, '\n');
  // The Markdown conversion drops the end of Careful Spell's last sentence; this is the SRD 5.2.1 wording.
  if (head.trim() === 'Careful Spell' && /, and$/.test(desc)) desc += ' if it would normally take half damage on a successful save, it instead takes no damage.';
  out['2024'].push({ name: head.trim(), cost, desc });
}
writeFileSync(new URL('../src/data/metamagic.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(out['2014'].length, out['2024'].length);
