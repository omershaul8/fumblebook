import { useState } from 'react';
import { newId } from '../../lib/character';
import type { Recharge } from '../../lib/types';
import { NumInput, Pips, Section, TextInput } from '../fields';
import { MissedChoices } from '../MissedChoices';
import type { TabProps } from '../types';
import { sometimes } from '../../lib/effects';
import { CharacterSection } from './Abilities';
import { Sometimes } from './Combat';

const RECHARGE: Record<Recharge, string> = { short: 'Short rest', long: 'Long rest', dawn: 'Dawn' };

export function FeaturesTab({ c, edit, replace }: TabProps) {
  if (c.locked) return <><CharacterSection c={c} edit={edit} /><MissedChoices c={c} replace={replace} /><LockedFeatures c={c} edit={edit} /></>;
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

/** Features in groups by where they come from (class, species, background…), in their first-seen order. */
export function groupBySource<T extends { source: string }>(list: T[]): { source: string; items: { f: T; i: number }[] }[] {
  const groups: { source: string; items: { f: T; i: number }[] }[] = [];
  list.forEach((f, i) => {
    const key = f.source.trim() || 'Other';
    let g = groups.find((x) => x.source === key);
    if (!g) groups.push((g = { source: key, items: [] }));
    g.items.push({ f, i });
  });
  return groups;
}

/** Created characters: features come from the rules, so only their uses can be marked. Tap a name to read it. */
function LockedFeatures({ c, edit }: Pick<TabProps, 'c' | 'edit'>) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const conditional = new Set(sometimes(c).map((f) => f.id));
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Section title="Features and traits">
      <p className="hint">Set by your class, species, background and feats. Tap a name to read it, a use to mark it spent; rests refill them.</p>
      {groupBySource(c.features).map(({ source, items }) => (
        <div key={source} className="feat-group">
          <h4 className="feat-source">{source}</h4>
          {items.map(({ f, i }) => {
            const shown = open.has(f.id);
            return (
              <div key={f.id} className={shown ? 'feature open' : 'feature'}>
                {f.description
                  ? <button type="button" className="feat-name" aria-expanded={shown} onClick={() => toggle(f.id)}><b>{f.name}</b><span className="feat-caret" aria-hidden>{shown ? '▾' : '▸'}</span></button>
                  : <b className="feat-name">{f.name}</b>}
                {f.unlimited && <div className="row small"><span className="muted">Unlimited uses</span></div>}
                {f.usesMax > 0 && (
                  <div className="row small">
                    {f.pool
                      ? <NumInput value={f.usesMax - f.usesUsed} min={0} max={f.usesMax} width={44} label={`${f.name}: points left`} onChange={(v) => edit((d) => { d.features[i].usesUsed = f.usesMax - v; })} />
                      : <Pips count={f.usesMax} filled={f.usesUsed} label="Use" onChange={(v) => edit((d) => { d.features[i].usesUsed = v; })} />}
                    <span className="muted">{f.pool ? `of ${f.usesMax} left` : `${f.usesMax - f.usesUsed} left`} · {f.shortRegain ? `Long rest, +${f.shortRegain} on a short rest` : RECHARGE[f.recharge]}</span>
                  </div>
                )}
                {conditional.has(f.id) && <div className="row small"><Sometimes f={f} edit={edit} /></div>}
                {shown && <p className="rule-text">{f.description}</p>}
              </div>
            );
          })}
        </div>
      ))}
    </Section>
  );
}
