import { useEffect, useState } from 'react';
import { SRD } from '../lib/srd';
import type { Character, Item } from '../lib/types';
import { Check, NumInput } from './fields';

/** Floating card with an item's rules details and the player's own settings for it. */
export function ItemCard(props: {
  c: Character;
  item: Item;
  onChange: (fn: (it: Item) => void) => void;
  onEquip: (equipped: boolean) => void;
  onDelete: () => void;
  onClose: () => void;
  attunedFull: boolean;
}) {
  const { c, item, onChange, onClose } = props;
  const srd = SRD[c.edition];
  const gear = item.srdId ? srd.gear.find((g) => g.id === item.srdId) : undefined;
  const weapon = item.srdId ? srd.weapons.find((w) => w.id === item.srdId) : undefined;
  const armor = item.armor;
  const [rule, setRule] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const ruleText = (name: string) => srd.weaponProperties[name] ?? srd.masteryRules[name.split(' ')[0]] ?? '';
  const custom = !gear;

  return (
    <div className="overlay" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="item-card" role="dialog" aria-modal="true" aria-label={item.name}>
        <header className="row">
          {custom
            ? <input className="text grow item-title" aria-label="Item name" value={item.name} onChange={(e) => onChange((it) => { it.name = e.target.value; })} />
            : <h3 className="grow item-title">{item.name}</h3>}
          <button type="button" className="mini" onClick={onClose} aria-label="Close">×</button>
        </header>
        <p className="item-meta">
          {[gear?.category ?? 'Custom item', gear?.cost, `${item.weight} lb${item.qty > 1 ? ` each (${Math.round(item.weight * item.qty * 100) / 100} lb total)` : ''}`].filter(Boolean).join(' · ')}
        </p>

        {weapon && (
          <dl className="facts">
            <dt>Damage</dt><dd>{weapon.damage} {weapon.damageType.toLowerCase()}</dd>
            <dt>Range</dt><dd>{weapon.range}</dd>
            {weapon.properties.length > 0 && (
              <><dt>Properties</dt><dd className="chips-wrap">{weapon.properties.map((p) => (
                <button key={p} type="button" className={rule === p ? 'chip on' : 'chip'} onClick={() => setRule(rule === p ? null : p)}>{p}</button>
              ))}</dd></>
            )}
            {c.edition === '2024' && weapon.mastery && (
              <><dt>Mastery</dt><dd><button type="button" className={rule === weapon.mastery ? 'chip on' : 'chip'} onClick={() => setRule(rule === weapon.mastery ? null : weapon.mastery)}>{weapon.mastery}</button>
                {!c.masteries.includes(weapon.name) && <small className="muted"> (not one of your masteries)</small>}</dd></>
            )}
          </dl>
        )}
        {rule && <div className="detail"><b>{rule}.</b> {ruleText(rule) || 'No rules text.'}</div>}

        {armor && (
          <dl className="facts">
            <dt>{armor.category === 'Shield' ? 'AC bonus' : 'Armor class'}</dt>
            <dd>{armor.category === 'Shield' ? `+${armor.base}` : `${armor.base}${armor.dex ? (armor.maxDex === null ? ' + DEX' : ` + DEX (max ${armor.maxDex})`) : ''}`}</dd>
            {(() => { const a = srd.armor.find((x) => x.id === item.srdId); return a && (<>
              {a.strMin > 0 && <><dt>Strength</dt><dd>Needs {a.strMin}</dd></>}
              {a.stealthDis && <><dt>Stealth</dt><dd>Disadvantage</dd></>}
            </>); })()}
          </dl>
        )}

        {gear?.desc && <p className="rule-text">{gear.desc}</p>}

        <div className="row wrap item-controls">
          <label className="small">Quantity <NumInput value={item.qty} min={0} width={48} label="Quantity" onChange={(v) => onChange((it) => { it.qty = v; })} /></label>
          {custom && <label className="small">Weight (lb) <NumInput value={item.weight} min={0} width={48} label="Weight each" onChange={(v) => onChange((it) => { it.weight = v; })} /></label>}
          <Check label="Equipped" checked={item.equipped} onChange={props.onEquip} />
          <Check label="Attuned" checked={item.attuned} onChange={(v) => { if (!v || !props.attunedFull) onChange((it) => { it.attuned = v; }); }} />
        </div>
        {armor && c.locked && <p className="hint">Equipping this changes your AC.</p>}
        <label className="area"><span>Notes</span>
          <textarea rows={2} value={item.notes ?? ''} onChange={(e) => onChange((it) => { it.notes = e.target.value; })} />
        </label>
        <div className="row">
          <span className="grow" />
          {confirmDelete
            ? <><span className="small">Remove {item.name}?</span><button type="button" className="danger" onClick={props.onDelete}>Remove</button><button type="button" className="ghost" onClick={() => setConfirmDelete(false)}>Keep</button></>
            : <button type="button" className="ghost" onClick={() => setConfirmDelete(true)}>Remove item</button>}
        </div>
      </div>
    </div>
  );
}
