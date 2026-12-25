import { useEffect, useState, type ReactNode } from 'react';
import { SRD } from '../lib/srd';
import type { Character, Item } from '../lib/types';
import { canEquip, masteryKnown, modText, onHitText, studied, useCharges } from '../lib/items';
import { rollDice } from '../lib/dice';
import { ABILITIES } from '../lib/rules';
import { bookLine } from './library/BookTag';
import { Check, NumInput, Pips } from './fields';
import { scrimClose } from './outside';
import { useBack } from './back';

/** Floating card with an item's rules details and the player's own settings for it. */
export function ItemCard(props: {
  c: Character;
  item: Item;
  onChange: (fn: (it: Item) => void) => void;
  onEquip: (equipped: boolean) => void;
  onDelete: () => void;
  onClose: () => void;
  onEdit: () => void;
  attunedFull: boolean;
  /** Read a manual or tome, or take that back. */
  onStudy: () => void;
}) {
  const { c, item, onChange, onClose } = props;
  const srd = SRD[c.edition];
  const gear = item.srdId ? srd.gear.find((g) => g.id === item.srdId) : undefined;
  const armor = item.armor;
  const study = ABILITIES.find((a) => a.id === gear?.magic?.study);
  const read = !!study && !!studied(c, item);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useBack(onClose);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  return (
    <div className="overlay" {...scrimClose(onClose)}>
      <div className="item-card" role="dialog" aria-modal="true" aria-label={item.name}>
        <header className="row">
          <h3 className="grow item-title">{item.name}{item.magicBonus ? ` +${item.magicBonus}` : ''}</h3>
          <button type="button" className="mini" onClick={onClose} aria-label="Close">×</button>
        </header>
        <ItemFacts c={c} item={item} hit={item.onHit?.some((o) => o.lasting) && <Check label="Switched on" checked={!!item.lit} onChange={(v) => onChange((it) => { it.lit = v; })} />}>
          {item.charges && (
            <div className="row wrap charges">
              <span className="small">Charges {item.charges.max - item.charges.used}/{item.charges.max}</span>
              <Pips count={item.charges.max} filled={item.charges.used} label="Charge used" onChange={(n) => onChange((it) => { it.charges = useCharges(it, n - it.charges!.used).charges; })} />
              {item.charges.when !== 'never' && <small className="muted">Regains {item.charges.regain === 'all' ? 'all' : item.charges.regain} at {item.charges.when}</small>}
            </div>
          )}
          {gear?.magic?.rollCharges && !item.charges && (
            <button type="button" className="ghost accent roll-charges" onClick={() => {
              const n = Math.max(0, rollDice(gear.magic!.rollCharges!).total);
              onChange((it) => { it.charges = { max: n, used: 0, regain: 'all', when: 'never' }; });
            }}>Roll its charges ({gear.magic.rollCharges.replace(/([+-])/, ' $1 ')})</button>
          )}
          {study && (
            <div className="row wrap study">
              <button type="button" className={read ? 'ghost' : 'ghost accent'} onClick={props.onStudy}>{read ? 'Take it back' : `Study it: +2 ${study.name}`}</button>
              <small className="muted">{read ? `Studied: +2 ${study.name} for good, also without the book.` : 'After 48 hours of study over 6 days.'}</small>
            </div>
          )}
        </ItemFacts>

        <div className="row wrap item-controls">
          <label className="small">Quantity <NumInput value={item.qty} min={0} width={48} label="Quantity" onChange={(v) => onChange((it) => { it.qty = v; })} /></label>
          {canEquip(item) && <Check label="Equipped" checked={item.equipped} onChange={props.onEquip} />}
          {(item.requiresAttunement || item.attuned) && <Check label="Attuned" checked={item.attuned} onChange={(v) => { if (!v || !props.attunedFull) onChange((it) => { it.attuned = v; }); }} />}
        </div>
        {armor && c.locked && <p className="hint">Equipping this changes your AC.</p>}
        <label className="area"><span>Notes</span>
          <textarea rows={2} value={item.notes ?? ''} onChange={(e) => onChange((it) => { it.notes = e.target.value; })} />
        </label>
        <div className="row">
          <button type="button" className="ghost accent" onClick={props.onEdit}>Edit item</button>
          <span className="grow" />
          {confirmDelete
            ? <><span className="small">Remove {item.name}?</span><button type="button" className="danger" onClick={props.onDelete}>Remove</button><button type="button" className="ghost" onClick={() => setConfirmDelete(false)}>Keep</button></>
            : <button type="button" className="ghost" onClick={() => setConfirmDelete(true)}>Remove item</button>}
        </div>
      </div>
    </div>
  );
}

/** What the rules say about an item: its line, numbers, bonuses and text. Used on the item's card and before adding it. */
export function ItemFacts(props: { c: Character; item: Item; /** Shown under "On a hit". */ hit?: ReactNode; /** Shown before the rules text. */ children?: ReactNode }) {
  const { c, item } = props;
  const srd = SRD[c.edition];
  const gear = item.srdId ? srd.gear.find((g) => g.id === item.srdId) : undefined;
  const weapon = item.weapon ?? (item.srdId ? srd.weapons.find((w) => w.id === item.srdId) : undefined);
  const armor = item.armor;
  const [rule, setRule] = useState<string | null>(null);
  const ruleText = (name: string) => srd.weaponProperties[name] ?? srd.masteryRules[name.split(' ')[0]] ?? '';

  return (
    <>
      <p className="item-meta">
        {[gear ? `${gear.category}${gear.magic?.bases && item.baseId ? ` (${srd.gear.find((g) => g.id === item.baseId)?.name.toLowerCase() ?? item.baseId})` : ''}` : (item.kind ? `Custom ${item.kind}` : 'Custom item'), item.rarity && item.rarity !== 'mundane' ? item.rarity : '',
          item.requiresAttunement ? `needs attunement${item.attunementNote ? ` ${item.attunementNote}` : ''}` : '',
          gear?.cost || (item.cost ? `${item.cost.amount} ${item.cost.unit}` : ''), item.weight === 0 && gear?.magic ? '' : `${item.weight} lb${item.qty > 1 ? ` each (${Math.round(item.weight * item.qty * 100) / 100} lb total)` : ''}`].filter(Boolean).join(' · ')}
      </p>

      {weapon && (
        <dl className="facts">
          <dt>Damage</dt><dd>{weapon.damage} {weapon.damageType.toLowerCase()}{'versatile' in weapon && weapon.versatile ? ` (${weapon.versatile} two-handed)` : ''}{item.magicBonus ? `, +${item.magicBonus} to hit and damage` : ''}</dd>
          <dt>Range</dt><dd>{weapon.range}</dd>
          {weapon.properties.length > 0 && (
            <><dt>Properties</dt><dd className="chips-wrap">{weapon.properties.map((p) => (
              <button key={p} type="button" className={rule === p ? 'chip on' : 'chip'} onClick={() => setRule(rule === p ? null : p)}>{p}</button>
            ))}</dd></>
          )}
          {c.edition === '2024' && weapon.mastery && (
            <><dt>Mastery</dt><dd><button type="button" className={rule === weapon.mastery ? 'chip on' : 'chip'} onClick={() => setRule(rule === weapon.mastery ? null : weapon.mastery)}>{weapon.mastery}</button>
              {!masteryKnown(c, item) && <small className="muted"> (not one of your masteries)</small>}</dd></>
          )}
        </dl>
      )}
      {rule && <div className="detail"><b>{rule}.</b> {ruleText(rule) || 'No rules text.'}</div>}

      {armor && (
        <dl className="facts">
          <dt>{armor.category === 'Shield' ? 'AC bonus' : 'Armor class'}</dt>
          <dd>{armor.category === 'Shield' ? `+${armor.base}` : `${armor.base}${armor.dex ? (armor.maxDex === null ? ' + DEX' : ` + DEX (max ${armor.maxDex})`) : ''}`}{item.magicBonus ? `, +${item.magicBonus} magic` : ''}</dd>
          {(() => { const a = srd.armor.find((x) => x.id === item.srdId); const strMin = armor.strMin ?? a?.strMin ?? 0; const stealth = armor.stealthDis ?? a?.stealthDis; return (<>
            {strMin > 0 && <><dt>Strength</dt><dd>Needs {strMin}</dd></>}
            {stealth && <><dt>Stealth</dt><dd>Disadvantage</dd></>}
          </>); })()}
        </dl>
      )}

      {item.modifiers?.length ? (
        <div className="mods"><span className="small muted">While equipped{item.requiresAttunement ? ' and attuned' : ''}:</span>
          <span className="row wrap filter-chips">{item.modifiers.map((m, i) => <span key={i} className="chip">{modText(m)}</span>)}</span></div>
      ) : null}
      {item.onHit?.length ? (
        <div className="mods"><span className="small muted">On a hit{item.kind === 'weapon' || item.kind === 'ammunition' ? '' : ' with any weapon'}:</span>
          <span className="row wrap filter-chips">{item.onHit.map((o, i) => <span key={i} className="chip">{onHitText(o)}</span>)}</span>
          {props.hit}</div>
      ) : null}
      {props.children}
      {gear?.desc && <p className="rule-text">{gear.desc}</p>}
      {item.description && item.description !== gear?.desc && <p className="rule-text">{item.description}</p>}

      {gear?.book && <p className="hint">From {bookLine(gear)}</p>}
    </>
  );
}
