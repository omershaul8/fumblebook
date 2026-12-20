import { useState } from 'react';
import { newId } from '../../lib/character';
import { SRD } from '../../lib/srd';
import { RollButton, useDice } from '../dice/Dice';
import { ABILITIES, attackDamage, attackToHit, longRest, MASTERIES_2024, shortRest, signed } from '../../lib/rules';
import type { Ability, Attack, Character, Item } from '../../lib/types';
import { Check, NumInput, Section, TextInput } from '../fields';
import type { TabProps } from '../types';

const DEFENSES = [
  ['resistances', 'Resistances', 'e.g. fire, poison'],
  ['immunities', 'Immunities', 'e.g. charmed'],
  ['vulnerabilities', 'Vulnerabilities', 'None'],
  ['acNotes', 'AC notes', 'e.g. +2 shield, half cover'],
] as const;

export function CombatTab({ c, edit, replace }: TabProps) {
  const is2024 = c.edition === '2024';
  return (
    <>
      <Section title="Attacks" actions={
        <button type="button" className="add" onClick={() => edit((d) => {
          d.attacks.push({ id: newId(), name: 'New attack', ability: 'str', proficient: true, bonus: 0, damage: '1d6', damageType: '', range: '', properties: '', mastery: '' });
        })}>+ Attack</button>
      }>
        {c.attacks.length === 0 && <p className="hint">No attacks yet.</p>}
        {c.attacks.map((a, i) => {
          const item = a.itemId ? c.items.find((x) => x.id === a.itemId) : undefined;
          return item?.weapon ? <WeaponAttack key={a.id} c={c} a={a} item={item} i={i} edit={edit} /> : (
          <div key={a.id} className="attack">
            <div className="attack-top">
              <TextInput className="grow" value={a.name} label="Attack name" onChange={(v) => edit((d) => { d.attacks[i].name = v; })} />
              <AttackRolls c={c} a={a} />
              <button type="button" className="mini" aria-label="Remove attack" onClick={() => edit((d) => { d.attacks.splice(i, 1); })}>×</button>
            </div>
            <div className="row wrap small">
              <select value={a.ability} aria-label="Ability" onChange={(e) => edit((d) => { d.attacks[i].ability = e.target.value as Ability; })}>
                {ABILITIES.map((x) => <option key={x.id} value={x.id}>{x.id.toUpperCase()}</option>)}
              </select>
              <Check label="Proficient" checked={a.proficient} onChange={(v) => edit((d) => { d.attacks[i].proficient = v; })} />
              <label>Bonus <NumInput value={a.bonus} width={36} label="Bonus" onChange={(v) => edit((d) => { d.attacks[i].bonus = v; })} /></label>
              <TextInput value={a.damage} label="Damage dice" placeholder="1d8" onChange={(v) => edit((d) => { d.attacks[i].damage = v; })} />
              <TextInput value={a.damageType} label="Damage type" placeholder="slashing" onChange={(v) => edit((d) => { d.attacks[i].damageType = v; })} />
              <TextInput value={a.range} label="Range" placeholder="Range" onChange={(v) => edit((d) => { d.attacks[i].range = v; })} />
              <TextInput value={a.properties} label="Properties" placeholder="Properties" onChange={(v) => edit((d) => { d.attacks[i].properties = v; })} />
              {is2024 && (
                <select value={a.mastery} aria-label="Weapon mastery" onChange={(e) => edit((d) => { d.attacks[i].mastery = e.target.value; })}>
                  <option value="">No mastery</option>
                  {MASTERIES_2024.map((m) => <option key={m}>{m}</option>)}
                </select>
              )}
            </div>
          </div>
          );
        })}
        {is2024 && c.locked && c.masteries && <p className="hint">Weapon masteries: {c.masteries}</p>}
        {is2024 && !c.locked && (
          <label className="field"><span>Weapon masteries unlocked</span>
            <TextInput value={c.masteries} label="Weapon masteries" placeholder="e.g. Longsword (Sap), Shortbow (Vex)" onChange={(v) => edit((d) => { d.masteries = v; })} />
          </label>
        )}
      </Section>

      <Section title="Defenses">
        <div className="grid2">
          {DEFENSES.filter(([k]) => !(c.locked && k === 'acNotes')).map(([k, name, hint]) => (
            <label key={k} className="field"><span>{name}</span>
              <TextInput value={c.defenses[k]} label={name} placeholder={hint} onChange={(v) => edit((d) => { d.defenses[k] = v; })} />
            </label>
          ))}
        </div>
      </Section>

      <Section title="Hit dice and rests">
        <ul className="plain">
          {c.classes.map((k, i) => (
            <li key={i} className="row">
              <span className="grow">{k.name || 'Class'}: <b>{k.level - k.hitDiceUsed}/{k.level}</b> d{k.hitDie}</span>
              <button type="button" disabled={k.hitDiceUsed >= k.level} onClick={() => edit((d) => { d.classes[i].hitDiceUsed += 1; })}>Spend 1</button>
              <button type="button" className="ghost" disabled={k.hitDiceUsed === 0} onClick={() => edit((d) => { d.classes[i].hitDiceUsed -= 1; })}>Undo</button>
            </li>
          ))}
        </ul>
        <p className="hint">Roll the hit die plus your CON modifier, then use Heal in the header.</p>
        <div className="row">
          <button type="button" onClick={() => replace(shortRest(c))}>Short rest</button>
          <button type="button" onClick={() => replace(longRest(c))}>Long rest</button>
        </div>
        <p className="hint">
          Long rest: full HP, spell slots and features reset, exhaustion −1, and {is2024 ? 'all' : 'half your'} hit dice back.
        </p>
      </Section>

      <Section title="This turn" actions={<button type="button" className="ghost" onClick={() => edit((d) => { d.turn = { action: false, bonus: false, reaction: false, movement: false }; })}>New turn</button>}>
        <div className="row wrap">
          <Check label="Action" checked={c.turn.action} onChange={(v) => edit((d) => { d.turn.action = v; })} />
          <Check label="Bonus action" checked={c.turn.bonus} onChange={(v) => edit((d) => { d.turn.bonus = v; })} />
          <Check label="Reaction" checked={c.turn.reaction} onChange={(v) => edit((d) => { d.turn.reaction = v; })} />
          <Check label="Movement" checked={c.turn.movement} onChange={(v) => edit((d) => { d.turn.movement = v; })} />
        </div>
      </Section>
    </>
  );
}

/** An attack that comes from a weapon in the bag: its stats come from the weapon, so they are shown, not edited. */
function WeaponAttack({ c, a, item, i, edit }: { c: Character; a: Attack; item: Item; i: number; edit: TabProps['edit'] }) {
  const w = item.weapon!;
  const srd = SRD[c.edition];
  const finesse = w.properties.includes('Finesse') && !w.ranged;
  const [rule, setRule] = useState<string | null>(null);
  const ruleText = (name: string) => srd.weaponProperties[name] ?? srd.masteryRules[name] ?? '';
  const flat = attackDamage(c, a.id).replace(/^[^+-]*/, '');
  return (
    <div className="attack weapon-attack">
      <div className="attack-top">
        <span className="grow atk-name">{a.name}</span>
        <AttackRolls c={c} a={a} />
      </div>
      {w.versatile && <p className="small muted atk-line">Two-handed: {w.versatile}{flat} {a.damageType}</p>}
      <div className="row wrap atk-chips">
        {finesse ? (
          <span className="seg small-seg" role="radiogroup" aria-label="Attack with">
            {(['str', 'dex'] as const).map((ab) => (
              <button key={ab} type="button" role="radio" aria-checked={a.ability === ab} className={a.ability === ab ? 'on' : ''} onClick={() => edit((d) => { d.attacks[i].ability = ab; })}>{ab.toUpperCase()}</button>
            ))}
          </span>
        ) : <span className="tag">{a.ability.toUpperCase()}</span>}
        {c.locked
          ? <span className={a.proficient ? 'tag teal' : 'tag'}>{a.proficient ? 'Proficient' : 'Not proficient'}</span>
          : <Check label="Proficient" checked={a.proficient} onChange={(v) => edit((d) => { d.attacks[i].proficient = v; })} />}
        {a.bonus !== 0 && <span className="tag gold">{signed(a.bonus)} magic</span>}
        <span className="tag">{w.range}</span>
        {w.properties.map((p) => (
          <button key={p} type="button" className={rule === p ? 'chip on' : 'chip'} onClick={() => setRule(rule === p ? null : p)}>{p}</button>
        ))}
        {c.edition === '2024' && a.mastery && (
          <button type="button" className={rule === a.mastery ? 'chip on mastery' : 'chip mastery'} onClick={() => setRule(rule === a.mastery ? null : a.mastery)}>Mastery: {a.mastery}</button>
        )}
      </div>
      {rule && <div className="detail"><b>{rule}.</b> {ruleText(rule) || 'No rules text.'}</div>}
    </div>
  );
}

/** To-hit and damage: tap to roll (the attack roll rolls damage too). */
function AttackRolls({ c, a }: { c: Character; a: Attack }) {
  const { roll } = useDice();
  const toHit = attackToHit(c, a.id);
  const dmg = attackDamage(c, a.id);
  return (
    <>
      <RollButton className="tohit" label={`Roll ${a.name} attack`} onTap={() => roll({ kind: 'attack', label: a.name, bonus: toHit, ability: a.ability, damage: dmg, damageType: a.damageType })}>{signed(toHit)}</RollButton>
      <RollButton className="dmg" label={`Roll ${a.name} damage`} onTap={() => roll({ kind: 'damage', label: `${a.name} damage`, damage: dmg, damageType: a.damageType })}>{dmg} {a.damageType}</RollButton>
    </>
  );
}
