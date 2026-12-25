import { useEffect, useState } from 'react';
import { LEVEL_LABEL, SCHOOLS } from '../../lib/spells';
import { ABILITIES } from '../../lib/rules';
import type { Ability, Character, Spell } from '../../lib/types';
import { Toggle } from '../ItemForm';
import { useBack } from '../back';

const CAST = ['Action', 'Bonus Action', 'Reaction', '1 minute', '10 minutes', '1 hour', '8 hours', '12 hours', '24 hours'];
const RANGE = ['Self', 'Self (15-foot cone)', 'Self (30-foot radius)', 'Touch', '5 feet', '30 feet', '60 feet', '90 feet', '120 feet', '150 feet', '300 feet', '500 feet', '1 mile', 'Sight', 'Unlimited'];
const DURATION = ['Instantaneous', '1 round', '1 minute', '10 minutes', '1 hour', '8 hours', '24 hours', '7 days', '10 days', 'Until dispelled', 'Special'];

const OTHER = '__other__';

/** A real dropdown of common values, with "Other…" for typing your own. */
function Choice(props: { value: string; options: string[]; label: string; placeholder: string; onChange: (v: string) => void }) {
  const known = props.value === '' || props.options.includes(props.value);
  const [typing, setTyping] = useState(!known);
  /** Only picking "Other…" jumps to its box; opening the form must not raise the keyboard. */
  const [picked, setPicked] = useState(false);
  return (
    <>
      <select aria-label={props.label} value={typing ? OTHER : props.value} onChange={(e) => {
        if (e.target.value === OTHER) { setTyping(true); setPicked(true); props.onChange(''); } else { setTyping(false); props.onChange(e.target.value); }
      }}>
        <option value="">—</option>
        {props.options.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={OTHER}>Other…</option>
      </select>
      {typing && <input className="text other-input" autoFocus={picked} aria-label={`${props.label} (your own)`} placeholder={props.placeholder} value={props.value} onChange={(e) => props.onChange(e.target.value)} />}
    </>
  );
}

/** Sources a spell can be filed under: the character's classes and species, sources already used, and "Added". */
export function spellSources(c: Character): string[] {
  return [...new Set([...c.classes.map((k) => k.name), c.species, ...c.spells.map((s) => s.source ?? ''), 'Added'].filter(Boolean))];
}

/** Source and cast-with ability of a spell: where it sits in the list and which ability its DC and attack use. */
export function SpellSourceFields(props: { c: Character; spell: Spell; onChange: (patch: Partial<Spell>) => void }) {
  const { c, spell } = props;
  const sheet = c.spellcasting.ability ? c.spellcasting.ability.toUpperCase() : '';
  return (
    <div className="grid2">
      <Field label="Source"><Choice label="Source" options={spellSources(c)} value={spell.source ?? ''} placeholder="e.g. Ring of Spell Storing" onChange={(v) => props.onChange({ source: v || undefined })} /></Field>
      <Field label="Cast with">
        <select value={spell.ability ?? ''} onChange={(e) => props.onChange({ ability: (e.target.value || undefined) as Ability | undefined })}>
          <option value="">{sheet ? `Main (${sheet})` : 'Main ability'}</option>
          {ABILITIES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </Field>
    </div>
  );
}

function Field(props: { label: string; children: React.ReactNode }) {
  return <label className="field"><span>{props.label}</span>{props.children}</label>;
}

/** Full form for a custom spell, or for changing one. */
export function SpellForm(props: { c: Character; initial: Spell; isNew: boolean; onSave: (s: Spell) => void; onClose: () => void }) {
  const { onClose } = props;
  const [s, setS] = useState<Spell>(props.initial);
  const set = (patch: Partial<Spell>) => setS((x) => ({ ...x, ...patch }));
  const comps = (s.components ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const toggleComp = (k: string) => {
    const next = ['V', 'S', 'M'].filter((x) => (x === k ? !comps.includes(x) : comps.includes(x)));
    set({ components: next.join(', '), ...(next.includes('M') ? {} : { material: undefined }) });
  };

  useBack(onClose);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const name = s.name.trim();
  return (
    <div className="overlay form-overlay">
      <div className="item-form" role="dialog" aria-modal="true" aria-label={props.isNew ? 'New spell' : `Edit ${s.name}`}>
        <header className="form-top row">
          <button type="button" className="mini" onClick={onClose} aria-label="Back">‹</button>
          <h3 className="grow sheet-title">{props.isNew ? 'New spell' : 'Edit spell'}</h3>
          <span className="tag purple">Custom</span>
        </header>
        <div className="form-body">
          <Field label="Name"><input className="text" value={s.name} placeholder="Spell name" onChange={(e) => set({ name: e.target.value })} /></Field>
          <div className="grid2">
            <Field label="Level">
              <select value={s.level} onChange={(e) => { const level = Number(e.target.value); set({ level, prepared: level === 0 ? true : s.prepared }); }}>
                {LEVEL_LABEL.map((l, i) => <option key={l} value={i}>{i === 0 ? 'Cantrip' : `${l} level`}</option>)}
              </select>
            </Field>
            <Field label="School">
              <select value={s.school ?? ''} onChange={(e) => set({ school: e.target.value || undefined })}>
                <option value="">—</option>
                {SCHOOLS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </Field>
          </div>

          <SpellSourceFields c={props.c} spell={s} onChange={set} />

          <h4>Casting</h4>
          <div className="grid2">
            <Field label="Casting time"><Choice label="Casting time" options={CAST} value={s.castingTime ?? ''} placeholder="1 bonus action, which you take…" onChange={(v) => set({ castingTime: v })} /></Field>
            <Field label="Range"><Choice label="Range" options={RANGE} value={s.range ?? ''} placeholder="Self (15-foot cone)" onChange={(v) => set({ range: v })} /></Field>
          </div>
          <Field label="Duration"><Choice label="Duration" options={DURATION} value={s.duration ?? ''} placeholder="Up to 1 hour" onChange={(v) => set({ duration: v })} /></Field>
          <div className="row wrap filter-chips" role="group" aria-label="Components">
            {[['V', 'Verbal'], ['S', 'Somatic'], ['M', 'Material']].map(([k, label]) => (
              <button key={k} type="button" aria-pressed={comps.includes(k)} className={comps.includes(k) ? 'chip on' : 'chip'} onClick={() => toggleComp(k)}>{label} ({k})</button>
            ))}
          </div>
          {comps.includes('M') && <Field label="Materials"><input className="text" value={s.material ?? ''} placeholder="a pinch of sulfur" onChange={(e) => set({ material: e.target.value })} /></Field>}
          <div className="row wrap" style={{ gap: 18 }}>
            <Toggle checked={s.concentration} label="Concentration" onChange={(v) => set({ concentration: v })} />
            <Toggle checked={s.ritual} label="Ritual" onChange={(v) => set({ ritual: v })} />
          </div>

          <h4>Text</h4>
          <label className="area"><span>Description</span>
            <textarea rows={4} placeholder="What the spell does" value={s.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
          </label>
          <label className="area"><span>{s.level === 0 ? 'Cantrip upgrade' : 'At higher levels'}</span>
            <textarea rows={2} placeholder={s.level === 0 ? 'Damage increases at levels 5, 11 and 17' : 'Extra effect from a higher slot'} value={s.higher ?? ''} onChange={(e) => set({ higher: e.target.value })} />
          </label>
        </div>
        <footer className="form-foot">
          <button type="button" className="primary big-cta wide" disabled={!name} onClick={() => props.onSave({ ...s, name })}>
            {props.isNew ? 'Add spell' : 'Save'}
          </button>
        </footer>
      </div>
    </div>
  );
}
