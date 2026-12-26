import { useEffect, useRef, useState } from 'react';
import { newId } from '../../lib/character';
import { SRD } from '../../lib/srd';
import { RollButton, useDice } from '../dice/Dice';
import { ABILITIES, attackDamage, attackToHit, MASTERIES_2024, signed } from '../../lib/rules';
import type { Ability, Attack, Character, Feature, Item } from '../../lib/types';
import { Check, NumInput, Section, TextInput } from '../fields';
import type { TabProps } from '../types';
import { sometimes } from '../../lib/effects';
import { modText, onHitText } from '../../lib/items';
import { steadyExtra } from '../../lib/situations';
import { Popover } from '../Popover';
import { addHandDefense, DEFENSE_KINDS, defenseList, defenseNotes, removeHandDefense, type DefenseEntry, type DefenseKind } from '../../lib/defenses';


export function CombatTab({ c, edit }: TabProps) {
  const is2024 = c.edition === '2024';
  // A new attack lands at the end of the list, which can be below the screen: bring it into view.
  const list = useRef<HTMLDivElement>(null);
  const count = useRef(c.attacks.length);
  useEffect(() => {
    if (c.attacks.length > count.current) list.current?.lastElementChild?.scrollIntoView?.({ block: 'center' });
    count.current = c.attacks.length;
  }, [c.attacks.length]);
  return (
    <>
      <Section title="Attacks" actions={
        <button type="button" className="add" onClick={() => edit((d) => {
          d.attacks.push({ id: newId(), name: 'New attack', ability: 'str', proficient: true, bonus: 0, damage: '1d6', damageType: '', range: '', properties: '', mastery: '' });
        })}>+ Attack</button>
      }>
        {c.attacks.length === 0 && <p className="hint">No attacks yet.</p>}
        <div className="attack-list" ref={list}>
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
        </div>
        {is2024 && c.locked && c.masteries && <p className="hint">Weapon masteries: {c.masteries}</p>}
        {is2024 && !c.locked && (
          <label className="field"><span>Weapon masteries unlocked</span>
            <TextInput value={c.masteries} label="Weapon masteries" placeholder="e.g. Longsword (Sap), Shortbow (Vex)" onChange={(v) => edit((d) => { d.masteries = v; })} />
          </label>
        )}
      </Section>

      {sometimes(c).length > 0 && (
        <Section title="Only sometimes">
          {sometimes(c).map((f) => <Sometimes key={f.id} f={f} edit={edit} />)}
          <p className="hint">Tick one while it applies: its bonuses then count in your numbers.</p>
        </Section>
      )}

      <Section title="Defenses">
        <Defenses c={c} edit={edit} />
        {!c.locked && (
          <label className="field"><span>AC notes</span>
            <TextInput value={c.defenses.acNotes} label="AC notes" placeholder="e.g. +2 shield, half cover" onChange={(v) => edit((d) => { d.defenses.acNotes = v; })} />
          </label>
        )}
      </Section>

      <Section title="This turn" actions={<button type="button" className="ghost" onClick={() => edit((d) => { d.turn = { action: false, bonus: false, reaction: false, movement: false }; })}>New turn</button>}>
        <div className="row wrap turn-econ">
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
      {(item.onHit?.length ?? 0) > 0 && (item.requiresAttunement && !item.attuned
        ? <p className="small muted atk-line">Its extra damage counts once you are attuned to it.</p>
        : item.onHit!.map((o, k) => (o.lasting
          ? <Check key={k} label={onHitText(o)} checked={!!item.lit} onChange={(v) => edit((d) => { const x = d.items.find((y) => y.id === item.id); if (x) x.lit = v; })} />
          : !o.auto || o.auto === 'nat20' ? <p key={k} className="small muted atk-line">{onHitText(o)}</p> : null)))}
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

/** Switch for bonuses that only count sometimes, such as "while raging". */
export function Sometimes({ f, edit }: { f: Feature; edit: TabProps['edit'] }) {
  const mods = (f.modifiers ?? []).filter((m) => !/^(resist|immune|vuln):/.test(m.target)).map(modText).join(', ');
  return <Check label={`${f.name}, ${f.when} (${mods})`} checked={!!f.on} onChange={(v) => edit((d) => { const x = d.features.find((y) => y.id === f.id); if (x) x.on = v; })} />;
}

/** To-hit and damage: tap to roll (the attack roll rolls damage too). */
function AttackRolls({ c, a }: { c: Character; a: Attack }) {
  const { roll } = useDice();
  const toHit = attackToHit(c, a.id);
  const dmg = attackDamage(c, a.id);
  const extra = steadyExtra(c, a.id);
  return (
    <>
      <RollButton className="tohit" label={`Roll ${a.name} attack`} onTap={() => roll({ kind: 'attack', label: a.name, bonus: toHit, ability: a.ability, damage: dmg, damageType: a.damageType, attackId: a.id })}>{signed(toHit)}</RollButton>
      <RollButton className="dmg" label={`Roll ${a.name} damage`} onTap={() => roll({ kind: 'damage', label: `${a.name} damage`, damage: dmg, damageType: a.damageType, attackId: a.id })}>{dmg} {a.damageType}{extra && <small> + {extra}</small>}</RollButton>
    </>
  );
}

/** Resistances, immunities and vulnerabilities as ink chips with footnotes; tap a chip for its source. */
function Defenses({ c, edit }: Pick<TabProps, 'c' | 'edit'>) {
  const list = defenseList(c);
  const notes = defenseNotes(list);
  const noteNo = (e: DefenseEntry) => notes.findIndex((n) => n.key === `${e.source}|${e.when ?? ''}`) + 1;
  const [open, setOpen] = useState<{ e: DefenseEntry; el: HTMLElement } | null>(null);
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<DefenseKind>('resist');
  const [name, setName] = useState('');
  const add = () => { if (name.trim()) edit((d) => addHandDefense(d, kind, name)); setName(''); setAdding(false); };
  return (
    <div className="defenses">
      {list.length === 0 && <p className="def-none">No resistances, immunities or vulnerabilities.</p>}
      {DEFENSE_KINDS.map((k) => {
        const mine = list.filter((e) => e.kind === k.id);
        if (!mine.length) return null;
        return (
          <div key={k.id} className="def-group">
            <h4>{k.title}</h4>
            <div className="def-chips">
              {mine.map((e, i) => (
                <button key={i} type="button" className={`def-chip${e.when ? ' sometimes' : ''}`} aria-label={`${e.name} ${k.one}: ${e.source}${e.when ? `, ${e.when}` : ''}`}
                  onClick={(ev) => setOpen({ e, el: ev.currentTarget })}>
                  {e.name}<sup>{noteNo(e)}</sup>
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {notes.length > 0 && <ol className="def-notes">{notes.map((n) => <li key={n.key}>{n.text}</li>)}</ol>}
      {adding ? (
        <div className="row wrap def-add">
          <select aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as DefenseKind)}>
            {DEFENSE_KINDS.map((k) => <option key={k.id} value={k.id}>{k.one.charAt(0).toUpperCase() + k.one.slice(1)}</option>)}
          </select>
          <input aria-label="Damage type or condition" value={name} placeholder="e.g. cold, charmed" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
          <button type="button" className="primary" onClick={add}>Add</button>
          <button type="button" className="ghost" onClick={() => { setAdding(false); setName(''); }}>Cancel</button>
        </div>
      ) : (
        <button type="button" className="add def-add-btn" onClick={() => setAdding(true)}>+ Add one by hand (a spell, a blessing…)</button>
      )}
      {open && (
        <Popover anchor={open.el} onClose={() => setOpen(null)}>
          <div className="def-pop">
            <div><b>{open.e.name}</b> {DEFENSE_KINDS.find((k) => k.id === open.e.kind)!.one}</div>
            <div><span className="muted">from</span> {open.e.source}</div>
            {open.e.when && <div className="muted small">{open.e.when}</div>}
            {open.e.hand && <button type="button" className="link danger" onClick={() => { edit((d) => removeHandDefense(d, open.e.kind, open.e.name)); setOpen(null); }}>Remove</button>}
          </div>
        </Popover>
      )}
    </div>
  );
}
