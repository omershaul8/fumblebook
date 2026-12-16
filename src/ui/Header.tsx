import { useState } from 'react';
import {
  acBreakdown, applyDamage, applyHealing, classSummary, CONDITIONS, exhaustionEffects, initiative, inspirationLabel,
  type Part, proficiencyBonus, signed, speedBreakdown, totalLevel,
} from '../lib/rules';
import { Check, NumInput, Pips, TextInput } from './fields';
import type { TabProps } from './types';

export function Header({ c, edit, replace, onBack }: TabProps & { onBack: () => void }) {
  const [amount, setAmount] = useState('');
  const [showConditions, setShowConditions] = useState(false);
  const [explain, setExplain] = useState<'ac' | 'speed' | null>(null);
  const ac = acBreakdown(c);
  const speed = speedBreakdown(c);
  const toggle = (k: 'ac' | 'speed') => setExplain((e) => (e === k ? null : k));
  const n = Number(amount);
  const valid = amount.trim() !== '' && Number.isFinite(n) && n > 0;
  const hpPct = c.hp.max > 0 ? Math.min(100, (c.hp.current / c.hp.max) * 100) : 0;
  const effects = exhaustionEffects(c.edition, c.exhaustion);

  return (
    <header className="sheet-header">
      <div className="row title-row">
        <button type="button" className="ghost" onClick={onBack} aria-label="Back to characters">‹</button>
        <TextInput className="name" value={c.name} onChange={(v) => edit((d) => { d.name = v; })} label="Name" />
        <span className={`badge ed${c.edition}`} title="Rules edition (change in the Abilities tab)">{c.edition}</span>
      </div>
      <div className="sub">
        {[c.species, classSummary(c)].filter(Boolean).join(' · ')}
        {c.spellcasting.concentration && <span className="conc"> · Concentrating: {c.spellcasting.concentration}</span>}
      </div>

      <div className="hp-block">
        <div className="hp-line">
          <span className="hp-num">
            <NumInput value={c.hp.current} min={0} max={c.hp.max} label="Current HP" onChange={(v) => edit((d) => { d.hp.current = v; })} width={48} />
            <span> / </span>
            {c.locked
              ? <b className="hp-max" title="Max HP is set by your class and Constitution">{c.hp.max}</b>
              : <NumInput value={c.hp.max} min={1} label="Max HP" onChange={(v) => edit((d) => { d.hp.max = v; d.hp.current = Math.min(d.hp.current, v); })} width={48} />}
            <small> HP</small>
          </span>
          <span className="temp">
            Temp <NumInput value={c.hp.temp} min={0} label="Temp HP" onChange={(v) => edit((d) => { d.hp.temp = v; })} width={40} />
          </span>
        </div>
        <div className="hp-bar"><div data-low={hpPct <= 25 ? '' : undefined} style={{ width: `${hpPct}%` }} /></div>
        <div className="row hp-actions">
          <input className="num" inputMode="numeric" placeholder="Amount" aria-label="Damage or healing amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <button type="button" className="danger" disabled={!valid} onClick={() => { replace(applyDamage(c, n)); setAmount(''); }}>Damage</button>
          <button type="button" className="good" disabled={!valid} onClick={() => { replace(applyHealing(c, n)); setAmount(''); }}>Heal</button>
        </div>
        {c.hp.current === 0 && (
          <div className="row death">
            <span>Death saves</span>
            <span>✓ <Pips count={3} filled={c.deathSaves.successes} label="Success" kind="good" onChange={(v) => edit((d) => { d.deathSaves.successes = v; })} /></span>
            <span>✗ <Pips count={3} filled={c.deathSaves.failures} label="Failure" kind="bad" onChange={(v) => edit((d) => { d.deathSaves.failures = v; })} /></span>
          </div>
        )}
      </div>

      <div className="stats">
        {c.locked
          ? <button type="button" className={explain === 'ac' ? 'stat on' : 'stat'} onClick={() => toggle('ac')} aria-expanded={explain === 'ac'}><span>AC</span><b>{ac.total}</b></button>
          : <label className="stat"><span>AC</span><NumInput value={c.ac} label="Armor class" onChange={(v) => edit((d) => { d.ac = v; })} /></label>}
        <div className="stat"><span>Init</span><b>{signed(initiative(c))}</b></div>
        {c.locked
          ? <button type="button" className={explain === 'speed' ? 'stat on' : 'stat'} onClick={() => toggle('speed')} aria-expanded={explain === 'speed'}><span>Speed</span><b>{speed.total}</b></button>
          : <label className="stat"><span>Speed</span><NumInput value={c.speed} min={0} label="Speed" onChange={(v) => edit((d) => { d.speed = v; })} /></label>}
        <div className="stat"><span>Prof</span><b>{signed(proficiencyBonus(totalLevel(c)))}</b></div>
      </div>

      {explain && (
        <Breakdown
          title={explain === 'ac' ? 'Armor class' : 'Speed'}
          parts={explain === 'ac' ? ac.parts : speed.parts}
          total={explain === 'ac' ? ac.total : speed.total}
          unit={explain === 'speed' ? ' ft' : ''}
          note={explain === 'ac' ? 'Equip or unequip armor and shields in the Inventory tab.' : undefined}
          onClose={() => setExplain(null)}
        />
      )}

      <div className="row chips">
        <Check label={inspirationLabel(c.edition)} checked={c.inspiration} onChange={(v) => edit((d) => { d.inspiration = v; })} />
        <span className="exh">
          Exhaustion
          <button type="button" className="mini" onClick={() => edit((d) => { d.exhaustion = Math.max(0, d.exhaustion - 1); })} aria-label="Less exhaustion">−</button>
          <b>{c.exhaustion}</b>
          <button type="button" className="mini" onClick={() => edit((d) => { d.exhaustion = Math.min(6, d.exhaustion + 1); })} aria-label="More exhaustion">+</button>
        </span>
        {c.conditions.map((k) => (
          <button key={k} type="button" className="chip on" onClick={() => edit((d) => { d.conditions = d.conditions.filter((x) => x !== k); })} title="Remove">{k} ×</button>
        ))}
        <button type="button" className="chip add" onClick={() => setShowConditions((s) => !s)}>{showConditions ? 'Done' : '+ Condition'}</button>
      </div>
      {effects.length > 0 && <div className="effects">{effects.join(' · ')}</div>}
      {showConditions && (
        <div className="row chips picker">
          {CONDITIONS.map((k) => {
            const on = c.conditions.includes(k);
            return (
              <button key={k} type="button" className={on ? 'chip on' : 'chip'} onClick={() => edit((d) => { d.conditions = on ? d.conditions.filter((x) => x !== k) : [...d.conditions, k]; })}>{k}</button>
            );
          })}
        </div>
      )}
    </header>
  );
}

function Breakdown(props: { title: string; parts: Part[]; total: number; unit: string; note?: string; onClose: () => void }) {
  return (
    <div className="breakdown" role="region" aria-label={`${props.title} breakdown`}>
      <div className="row"><b className="grow">{props.title}</b><button type="button" className="mini" onClick={props.onClose} aria-label="Close">×</button></div>
      <table>
        <tbody>
          {props.parts.map((p, i) => (
            <tr key={i}><td>{p.label}</td><td>{i === 0 ? `${p.value}${props.unit}` : `${signed(p.value)}${props.unit}`}</td></tr>
          ))}
          <tr className="total"><td>Total</td><td>{props.total}{props.unit}</td></tr>
        </tbody>
      </table>
      {props.note && <p className="hint">{props.note}</p>}
    </div>
  );
}
