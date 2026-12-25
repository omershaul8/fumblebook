import { useEffect, useState } from 'react';
import { abilityName } from '../../lib/creation';
import { signed, spellAttack, spellSaveDC } from '../../lib/rules';
import { spellLine } from '../../lib/spells';
import type { Character, Spell } from '../../lib/types';
import { Toggle } from '../ItemForm';
import { SpellSourceFields } from './SpellForm';
import { SRD } from '../../lib/srd';
import { bookLine } from '../library/BookTag';
import { scrimClose } from '../outside';
import { CastBlock } from './Sorcery';
import type { Replace } from '../types';
import { useBack } from '../back';

/** Floating card with a spell's text and the player's settings for it. */
export function SpellCard(props: {
  c: Character; spell: Spell; replace?: Replace;
  onChange: (fn: (s: Spell) => void) => void;
  onConcentrate: () => void; onEdit: () => void; onDelete: () => void; onClose: () => void;
}) {
  const { c, spell: s, onChange, onClose } = props;
  const [confirmDelete, setConfirmDelete] = useState(false);
  useBack(onClose);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  const concentrating = c.spellcasting.concentration === s.name;

  return (
    <div className="overlay" {...scrimClose(onClose)}>
      <div className="item-card" role="dialog" aria-modal="true" aria-label={s.name}>
        <header className="row">
          <h3 className="grow item-title">{s.name}</h3>
          <button type="button" className="mini" onClick={onClose} aria-label="Close">×</button>
        </header>
        <SpellFacts c={c} spell={s} />
        <div className="row wrap item-controls">
          {s.level > 0 && <Toggle checked={s.prepared} label="Prepared" onChange={(v) => onChange((x) => { x.prepared = v; })} />}
          {s.concentration && (
            <button type="button" className={concentrating ? 'chip on' : 'chip'} onClick={props.onConcentrate}>{concentrating ? 'Concentrating' : 'Concentrate on it'}</button>
          )}
        </div>
        {props.replace && <CastBlock c={c} spell={s} replace={props.replace} onCast={onClose} />}
        {s.srdId && <SpellSourceFields c={c} spell={s} onChange={(patch) => onChange((x) => { Object.assign(x, patch); if (!patch.source && 'source' in patch) delete x.source; if (!patch.ability && 'ability' in patch) delete x.ability; })} />}
        <label className="area"><span>Notes</span>
          <textarea rows={2} value={s.notes ?? ''} onChange={(e) => onChange((x) => { x.notes = e.target.value; })} />
        </label>
        <div className="row">
          {!s.srdId && <button type="button" className="ghost accent" onClick={props.onEdit}>Edit spell</button>}
          <span className="grow" />
          {confirmDelete
            ? <><span className="small">Remove {s.name}?</span><button type="button" className="danger" onClick={props.onDelete}>Remove</button><button type="button" className="ghost" onClick={() => setConfirmDelete(false)}>Keep</button></>
            : <button type="button" className="ghost" onClick={() => setConfirmDelete(true)}>Remove spell</button>}
        </div>
      </div>
    </div>
  );
}

/** What a spell says: its line, casting facts and text. Used on the spell's card and before adding it. */
export function SpellFacts({ c, spell: s }: { c: Character; spell: Spell }) {
  const rules = s.srdId ? SRD[c.edition].spells.find((x) => x.id === s.srdId) : undefined;
  return (
    <>
      <p className="item-meta">{[spellLine(s, c.edition) || (s.level === 0 ? 'Cantrip' : `Level ${s.level}`), s.srdId ? '' : 'custom', s.ritual ? 'ritual' : ''].filter(Boolean).join(' · ')}</p>
      <dl className="facts">
        {s.source && <><dt>Source</dt><dd>{s.source}</dd></>}
        {s.ability && s.ability !== c.spellcasting.ability && <><dt>Cast with</dt><dd>{abilityName(s.ability)} · save DC {spellSaveDC(c, s.ability)} · {signed(spellAttack(c, s.ability) ?? 0)} to hit</dd></>}
        {s.castingTime && <><dt>Casting time</dt><dd>{s.castingTime}</dd></>}
        {s.range && <><dt>Range</dt><dd>{s.range}</dd></>}
        {s.components && <><dt>Components</dt><dd>{s.components}{s.material ? ` (${s.material})` : ''}</dd></>}
        {(s.duration || s.concentration) && <><dt>Duration</dt><dd>{s.concentration ? `Concentration${s.duration ? `, ${s.duration.replace(/^Concentration,?\s*/i, '')}` : ''}` : s.duration}</dd></>}
      </dl>
      {s.description && <p className="rule-text">{s.description}</p>}
      {s.higher && <p className="rule-text"><b>{s.level === 0 ? 'Cantrip upgrade.' : c.edition === '2024' ? 'Using a higher-level spell slot.' : 'At higher levels.'}</b> {s.higher}</p>}
      {!s.description && !s.srdId && <p className="hint">No description yet. Tap Edit spell to add one.</p>}
      {rules?.book && <p className="hint">From {bookLine(rules)}</p>}
    </>
  );
}
