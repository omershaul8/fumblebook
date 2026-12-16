import { newId } from '../../lib/character';
import { ABILITIES, signed, spellAttack, spellSaveDC } from '../../lib/rules';
import type { Ability } from '../../lib/types';
import { Check, NumInput, Pips, Section, TextInput } from '../fields';
import type { TabProps } from '../types';

const LEVEL_NAME = ['Cantrips', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

export function SpellsTab({ c, edit }: TabProps) {
  const dc = spellSaveDC(c);
  const atk = spellAttack(c);
  const sc = c.spellcasting;
  const levels = [...new Set(c.spells.map((s) => s.level))].sort((a, b) => a - b);
  return (
    <>
      <Section title="Spellcasting">
        <div className="row wrap">
          <label className="field"><span>Ability</span>
            <select value={sc.ability} onChange={(e) => edit((d) => { d.spellcasting.ability = e.target.value as Ability | ''; })}>
              <option value="">None</option>
              {ABILITIES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <div className="stat"><span>Save DC</span><b>{dc ?? '–'}</b></div>
          <div className="stat"><span>Attack</span><b>{atk === null ? '–' : signed(atk)}</b></div>
        </div>
        <label className="field"><span>Concentrating on</span>
          <TextInput value={sc.concentration} label="Concentrating on" placeholder="Nothing" onChange={(v) => edit((d) => { d.spellcasting.concentration = v; })} />
        </label>
      </Section>

      <Section title="Spell slots">
        <p className="hint">Set how many slots you have; tap a pip to mark it used.</p>
        <ul className="plain slots">
          {sc.slots.map((s, i) => (
            <li key={i} className="row">
              <span className="lvl">{LEVEL_NAME[i + 1]}</span>
              <NumInput value={s.max} min={0} max={9} width={36} label={`${LEVEL_NAME[i + 1]} level slots`} onChange={(v) => edit((d) => { d.spellcasting.slots[i] = { max: v, used: Math.min(d.spellcasting.slots[i].used, v) }; })} />
              <Pips count={s.max} filled={s.used} label={`${LEVEL_NAME[i + 1]} slot`} onChange={(v) => edit((d) => { d.spellcasting.slots[i].used = v; })} />
            </li>
          ))}
          <li className="row">
            <span className="lvl">Pact</span>
            <NumInput value={sc.pact.max} min={0} max={4} width={36} label="Pact slots" onChange={(v) => edit((d) => { d.spellcasting.pact.max = v; d.spellcasting.pact.used = Math.min(d.spellcasting.pact.used, v); })} />
            <small>level</small>
            <NumInput value={sc.pact.level} min={1} max={5} width={36} label="Pact slot level" onChange={(v) => edit((d) => { d.spellcasting.pact.level = v; })} />
            <Pips count={sc.pact.max} filled={sc.pact.used} label="Pact slot" onChange={(v) => edit((d) => { d.spellcasting.pact.used = v; })} />
          </li>
        </ul>
        <p className="hint">Pact slots (Warlock) come back on a short rest.</p>
      </Section>

      <Section title="Spells" actions={<button type="button" className="add" onClick={() => edit((d) => { d.spells.push({ id: newId(), name: 'New spell', level: 0, concentration: false, ritual: false, prepared: true }); })}>+ Spell</button>}>
        {c.spells.length === 0 && <p className="hint">No spells yet.</p>}
        {levels.map((lvl) => (
          <div key={lvl}>
            <h4>{lvl === 0 ? 'Cantrips' : `${LEVEL_NAME[lvl]} level`}</h4>
            {c.spells.map((s, i) => s.level !== lvl ? null : (
              <div key={s.id} className="row wrap spell">
                {lvl > 0 && <Check label="Prepared" hideLabel checked={s.prepared} onChange={(v) => edit((d) => { d.spells[i].prepared = v; })} />}
                <TextInput className="grow" value={s.name} label="Spell name" onChange={(v) => edit((d) => { d.spells[i].name = v; })} />
                <label className="small">Lvl <NumInput value={s.level} min={0} max={9} width={32} label="Spell level" onChange={(v) => edit((d) => { d.spells[i].level = v; })} /></label>
                <Check label="C" checked={s.concentration} onChange={(v) => edit((d) => { d.spells[i].concentration = v; })} />
                <Check label="R" checked={s.ritual} onChange={(v) => edit((d) => { d.spells[i].ritual = v; })} />
                {s.concentration && <button type="button" className="ghost small" onClick={() => edit((d) => { d.spellcasting.concentration = s.name; })}>Concentrate</button>}
                <button type="button" className="mini" aria-label="Remove spell" onClick={() => edit((d) => { d.spells.splice(i, 1); })}>×</button>
              </div>
            ))}
          </div>
        ))}
        <p className="hint">C = concentration, R = ritual. Prepared vs known follows your class and {c.edition} rules.</p>
      </Section>
    </>
  );
}
