import { useEffect, useState } from 'react';
import { LEVEL_LABEL, SCHOOLS } from '../../lib/spells';
import type { Spell } from '../../lib/types';
import { Toggle } from '../ItemForm';

const CAST = ['Action', 'Bonus Action', 'Reaction', '1 minute', '10 minutes', '1 hour', '8 hours', '12 hours', '24 hours'];
const RANGE = ['Self', 'Touch', '5 feet', '30 feet', '60 feet', '90 feet', '120 feet', '150 feet', '300 feet', '500 feet', '1 mile', 'Sight', 'Unlimited'];
const DURATION = ['Instantaneous', '1 round', '1 minute', '10 minutes', '1 hour', '8 hours', '24 hours', '7 days', '10 days', 'Until dispelled', 'Special'];

function Field(props: { label: string; children: React.ReactNode }) {
  return <label className="field"><span>{props.label}</span>{props.children}</label>;
}

/** Full form for a custom spell, or for changing one. */
export function SpellForm(props: { initial: Spell; isNew: boolean; onSave: (s: Spell) => void; onClose: () => void }) {
  const { onClose } = props;
  const [s, setS] = useState<Spell>(props.initial);
  const set = (patch: Partial<Spell>) => setS((x) => ({ ...x, ...patch }));
  const comps = (s.components ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const toggleComp = (k: string) => {
    const next = ['V', 'S', 'M'].filter((x) => (x === k ? !comps.includes(x) : comps.includes(x)));
    set({ components: next.join(', '), ...(next.includes('M') ? {} : { material: undefined }) });
  };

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

          <h4>Casting</h4>
          <div className="grid2">
            <Field label="Casting time"><input className="text" list="spell-cast" value={s.castingTime ?? ''} placeholder="Action" onChange={(e) => set({ castingTime: e.target.value })} /></Field>
            <Field label="Range"><input className="text" list="spell-range" value={s.range ?? ''} placeholder="60 feet" onChange={(e) => set({ range: e.target.value })} /></Field>
          </div>
          <Field label="Duration"><input className="text" list="spell-duration" value={s.duration ?? ''} placeholder="Instantaneous" onChange={(e) => set({ duration: e.target.value })} /></Field>
          <datalist id="spell-cast">{CAST.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="spell-range">{RANGE.map((x) => <option key={x} value={x} />)}</datalist>
          <datalist id="spell-duration">{DURATION.map((x) => <option key={x} value={x} />)}</datalist>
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
