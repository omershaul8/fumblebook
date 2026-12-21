import { newId } from '../../lib/character';
import type { Recharge } from '../../lib/types';
import { NumInput, Pips, Section, TextInput } from '../fields';
import type { TabProps } from '../types';
import { CharacterSection } from './Abilities';

const RECHARGE: Record<Recharge, string> = { short: 'Short rest', long: 'Long rest', dawn: 'Dawn' };

export function FeaturesTab({ c, edit }: TabProps) {
  if (c.locked) return <><CharacterSection c={c} edit={edit} /><LockedFeatures c={c} edit={edit} /></>;
  return (
    <>
    <CharacterSection c={c} edit={edit} />
    <Section title="Features and traits" actions={<button type="button" className="add" onClick={() => edit((d) => { d.features.push({ id: newId(), name: 'New feature', source: '', description: '', usesMax: 0, usesUsed: 0, recharge: 'long' }); })}>+ Feature</button>}>
      {c.features.length === 0 && <p className="hint">Add class, species and background features and feats. Give limited ones a number of uses.</p>}
      {c.features.map((f, i) => (
        <div key={f.id} className="feature">
          <div className="row wrap">
            <TextInput className="grow" value={f.name} label="Feature name" onChange={(v) => edit((d) => { d.features[i].name = v; })} />
            <TextInput value={f.source} label="Source" placeholder="Source (class, feat…)" onChange={(v) => edit((d) => { d.features[i].source = v; })} />
            <button type="button" className="mini" aria-label="Remove feature" onClick={() => edit((d) => { d.features.splice(i, 1); })}>×</button>
          </div>
          <div className="row wrap small">
            <label>Uses <NumInput value={f.usesMax} min={0} max={20} width={36} label="Uses" onChange={(v) => edit((d) => { d.features[i].usesMax = v; d.features[i].usesUsed = Math.min(d.features[i].usesUsed, v); })} /></label>
            {f.usesMax > 0 && (
              <>
                <Pips count={f.usesMax} filled={f.usesUsed} label="Use" onChange={(v) => edit((d) => { d.features[i].usesUsed = v; })} />
                <select value={f.recharge} aria-label="Recharge" onChange={(e) => edit((d) => { d.features[i].recharge = e.target.value as Recharge; })}>
                  {(Object.keys(RECHARGE) as Recharge[]).map((r) => <option key={r} value={r}>{RECHARGE[r]}</option>)}
                </select>
              </>
            )}
          </div>
          <textarea rows={2} aria-label="Description" placeholder="Description" value={f.description} onChange={(e) => edit((d) => { d.features[i].description = e.target.value; })} />
        </div>
      ))}
    </Section>
    </>
  );
}

/** Created characters: features come from the rules, so only their uses can be marked. */
function LockedFeatures({ c, edit }: Pick<TabProps, 'c' | 'edit'>) {
  return (
    <Section title="Features and traits">
      <p className="hint">Set by your class, species, background and feats. Tap a use to mark it spent; rests refill them.</p>
      {c.features.map((f, i) => (
        <div key={f.id} className="feature">
          <div className="row wrap">
            <b className="grow">{f.name}</b>
            <small className="muted">{f.source}</small>
          </div>
          {f.usesMax > 0 && (
            <div className="row small">
              <Pips count={f.usesMax} filled={f.usesUsed} label="Use" onChange={(v) => edit((d) => { d.features[i].usesUsed = v; })} />
              <span className="muted">{f.usesMax - f.usesUsed} left · {RECHARGE[f.recharge]}</span>
            </div>
          )}
          {f.description && (
            <details>
              <summary className="small">Details</summary>
              <p className="rule-text">{f.description}</p>
            </details>
          )}
        </div>
      ))}
    </Section>
  );
}
