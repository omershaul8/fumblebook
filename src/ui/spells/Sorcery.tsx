import { useState } from 'react';
import {
  castSlots, castSpell, costText, empowerDice, knownMetamagic, metaComboOk, metaCost, metaFits, metaLimit, metaTotal, pointsToSlot,
  setPoints, slotGain, slotOptions, slotsLeft, sorceryPoints, spellDamage, spellDamageType, STACKS, charLevel, slotToPoints, spellSave, isSpellAttack, spellBeams,
} from '../../lib/metamagic';
import { signed, spellAttack, spellSaveDC } from '../../lib/rules';
import type { Character, Spell } from '../../lib/types';
import { useDice } from '../dice/Dice';
import { Pips, Section } from '../fields';
import { Sheet } from '../Money';
import type { Replace } from '../types';

const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/** Spells page: sorcery points as pips under the slots, Font of Magic swaps and the known Metamagic options (Omer chose A, project files metamagic/). */
export function SorcerySection({ c, replace }: { c: Character; replace: Replace }) {
  const pts = sorceryPoints(c);
  const known = knownMetamagic(c);
  const [swap, setSwap] = useState(false);
  const [openRule, setOpenRule] = useState<string | null>(null);
  if (!pts) return null;
  return (
    <Section title="Sorcery points" actions={<span className="muted small sp-count">{pts.left} of {pts.max}</span>}>
      <div className="row wrap sp-row">
        <Pips count={pts.max} filled={pts.max - pts.left} kind="sorcery" label="Sorcery point" onChange={(used) => replace(setPoints(c, pts.max - used))} />
      </div>
      <div className="row sp-foot"><button type="button" className="ghost accent" onClick={() => setSwap(true)}>⇄ Font of Magic</button><span className="muted small">All back on a long rest.</span></div>
      {known.length > 0 && (
        <>
          <h4 className="meta-h">Metamagic</h4>
          <ul className="plain meta-list">
            {known.map((o) => (
              <li key={o.name}>
                <button type="button" className="meta-row" aria-expanded={openRule === o.name} onClick={() => setOpenRule(openRule === o.name ? null : o.name)}>
                  <span className="grow">{o.name}</span><span className="meta-cost">{costText(o)}</span>
                </button>
                {openRule === o.name && <p className="rule-text">{o.desc}</p>}
              </li>
            ))}
          </ul>
          <p className="hint">Tap a name for its rule. Use them from a spell’s card when you cast it.</p>
        </>
      )}
      {swap && <FontSheet c={c} replace={replace} onClose={() => setSwap(false)} />}
    </Section>
  );
}

/** Font of Magic: spend a slot for points, or points for a slot. */
function FontSheet({ c, replace, onClose }: { c: Character; replace: Replace; onClose: () => void }) {
  const [mode, setMode] = useState<'make' | 'spend'>('make');
  const pts = sorceryPoints(c)!;
  const opts = slotOptions(c);
  const [level, setLevel] = useState<number>(() => opts.filter((o) => o.ok).pop()?.level ?? 1);
  const pick = opts.find((o) => o.level === level);
  const sc = c.spellcasting;
  const haveSlots = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((l) => slotsLeft(c, l) > 0);
  const pact = sc.pact.max > sc.pact.used;
  return (
    <Sheet title="Font of Magic" label="Font of Magic" onClose={onClose}>
      <p className="muted small">{pts.left} of {pts.max} sorcery points</p>
      <div className="seg" role="radiogroup" aria-label="Direction">
        <button type="button" role="radio" aria-checked={mode === 'spend'} className={mode === 'spend' ? 'on' : ''} onClick={() => setMode('spend')}>Slot → points</button>
        <button type="button" role="radio" aria-checked={mode === 'make'} className={mode === 'make' ? 'on' : ''} onClick={() => setMode('make')}>Points → slot</button>
      </div>
      {mode === 'make' ? (
        <>
          <p>Make a slot of level</p>
          <div className="row wrap chips">
            {opts.map((o) => (
              <button key={o.level} type="button" className={level === o.level ? 'chip on' : 'chip'} disabled={!o.ok} aria-pressed={level === o.level} onClick={() => setLevel(o.level)}>
                {ORD[o.level]} · {o.cost}
              </button>
            ))}
          </div>
          <p className="hint">{pick?.ok ? `Costs ${pick.cost} points, leaves ${pts.left - pick.cost}. The slot vanishes on a long rest.` : `Can’t make a ${ORD[level]}-level slot: ${pick?.why ?? 'not enough points'}.`}</p>
          <div className="row"><span className="grow" /><button type="button" className="primary" disabled={!pick?.ok} onClick={() => { replace(pointsToSlot(c, level)); onClose(); }}>Make a {ORD[level]}-level slot</button></div>
        </>
      ) : (
        <>
          <p>Spend a slot, gain points equal to its level{pts.left >= pts.max ? '. You’re already at your max.' : ` (up to your max of ${pts.max}).`}</p>
          {haveSlots.length === 0 && !pact && <p className="hint">No spell slots left to spend.</p>}
          <div className="row wrap chips">
            {haveSlots.map((l) => (
              <button key={l} type="button" className="chip" disabled={slotGain(c, l) === 0} onClick={() => { replace(slotToPoints(c, l)); onClose(); }}>{ORD[l]} → +{slotGain(c, l)}</button>
            ))}
            {pact && <button type="button" className="chip" disabled={slotGain(c, sc.pact.level) === 0} onClick={() => { replace(slotToPoints(c, 'pact')); onClose(); }}>Pact {ORD[sc.pact.level]} → +{slotGain(c, sc.pact.level)}</button>}
          </div>
        </>
      )}
    </Sheet>
  );
}

/** How many casts a slot choice has left ("2 left"), for the chips. */
function slotCount(c: Character, key: string): string {
  if (key === 'ritual' || key === 'arcanum' || key === 'free') return '';
  const n = key === 'pact' ? c.spellcasting.pact.max - c.spellcasting.pact.used : slotsLeft(c, Number(key));
  return String(n);
}

/**
 * Cast a spell (Omer chose A + B from project files cast/): pick the slot (or ritual), sorcerers also tick Metamagic,
 * Cast spends both, starts concentration and rolls the spell attack or damage. `compact` is the slip under a spell row.
 */
export function CastBlock({ c, spell: s, replace, onCast, compact }: { c: Character; spell: Spell; replace: Replace; onCast: () => void; compact?: boolean }) {
  const pts = sorceryPoints(c);
  // Seeking Spell is used on the attack roll itself (the roll card offers it), not when casting.
  const known = pts ? knownMetamagic(c).filter((o) => o.name !== 'Seeking Spell') : [];
  const seeking = !!pts && known.length < knownMetamagic(c).length;
  const meta = !!pts && known.length > 0;
  const { roll } = useDice();
  const slots = castSlots(c, s);
  const [slotKey, setSlotKey] = useState<string>(() => slots[0]?.key ?? '');
  const [picked, setPicked] = useState<string[]>([]);
  const [innate, setInnate] = useState(false);
  const slot = slots.find((x) => x.key === slotKey) ?? slots[0];
  const level = s.level === 0 ? 0 : slot?.level ?? s.level;
  const limit = metaLimit(c, innate);
  const cost = meta ? metaTotal(c, s, level, picked) : 0;
  const canPay = !pts || cost <= pts.left;
  const needSlot = s.level > 0 && !slot;
  const dmg = spellDamage(s, level, charLevel(c));
  const dmgType = spellDamageType(s);
  const save = spellSave(s);
  const attack = isSpellAttack(s);
  const beams = spellBeams(s, charLevel(c));
  const incarnate = meta && c.edition === '2024' && c.features.some((f) => /^Sorcery Incarnate/.test(f.name));
  const toggle = (name: string) => {
    const next = picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name];
    // Picking a second normal option replaces the first when only one is allowed.
    if (!metaComboOk(next, limit)) { const normal = picked.filter((n) => !STACKS.includes(n)); setPicked([...next.filter((n) => n !== normal[0])]); return; }
    setPicked(next);
  };
  const cast = () => {
    const next = castSpell(c, s, s.level > 0 ? slot.key : null, picked);
    if (!next) return;
    replace(next);
    const tag = picked.length ? ` (${picked.map((n) => n.replace(/ Spell$/, '')).join(', ')})` : '';
    const empower = picked.includes('Empowered Spell') ? empowerDice(c) : undefined;
    // Attack spells roll to hit first (with Seeking ready), then damage.
    if (attack) {
      const pts2 = sorceryPoints(next);
      roll({ kind: 'attack', label: `${s.name}${tag}${beams > 1 ? ` · ${beams} beams` : ''}`, bonus: spellAttack(c, s.ability) ?? 0, damage: dmg || undefined, damageType: dmgType, empower, seeking: seeking && (pts2?.left ?? 0) > 0 });
    } else if (dmg) roll({ kind: 'damage', label: `${s.name}${tag}`, damage: dmg, damageType: dmgType, empower });
    onCast();
  };
  const facts = [
    save ? `${compact ? save.slice(0, 3).toUpperCase() : save} save DC ${spellSaveDC(c, s.ability)}` : '',
    attack ? `${signed(spellAttack(c, s.ability) ?? 0)} to hit` : '',
    dmg ? `${dmg}${dmgType ? ` ${dmgType}` : ''}${beams > 1 ? ' each' : ''}` : '',
    beams > 1 ? `${beams} beams: Roll again for each` : '',
  ].filter(Boolean).join(' · ');
  const unfit = known.map((o) => ({ o, why: metaFits(o, s, c.edition) }));
  const button = (
    <button type="button" className="primary" disabled={!canPay || needSlot} onClick={cast}>
      Cast{s.level > 0 && slot ? ` · ${slot.label}` : ''}{cost ? ` + ${cost} pt${cost > 1 ? 's' : ''}` : ''}
    </button>
  );
  const slotRow = s.level > 0 && (
    <div className="row wrap chips">
      <span className="muted">Slot</span>
      {slots.length === 0 && <span className="muted small">none left</span>}
      {slots.map((x) => {
        const n = slotCount(c, x.key);
        return <button key={x.key} type="button" className={slot?.key === x.key ? 'chip on' : 'chip'} aria-pressed={slot?.key === x.key} onClick={() => setSlotKey(x.key)}>{x.label}{n && ` · ${n}${compact ? '' : ' left'}`}</button>;
      })}
    </div>
  );
  if (compact) {
    const off = unfit.filter((u) => u.why);
    return (
      <div className="cast-block cast-slip">
        <p className="cast-slip-h"><b>{s.name}</b>{meta && <small className="muted"> · {pts!.left} point{pts!.left === 1 ? '' : 's'}</small>}</p>
        {slotRow}
        {meta && (
          <div className="row wrap chips">
            <span className="muted">✦</span>
            {unfit.map(({ o, why }) => (
              <button key={o.name} type="button" disabled={!!why} className={why ? 'chip meta-off' : picked.includes(o.name) ? 'chip on' : 'chip'} aria-pressed={picked.includes(o.name)} onClick={() => toggle(o.name)}>
                {o.name.replace(/ Spell$/, '')}{!why && ` ${metaCost(o, c.edition === '2014' ? level : s.level)}`}
              </button>
            ))}
          </div>
        )}
        {(facts || off.length > 0) && <p className="hint">{[facts, ...off.map((u) => `${u.o.name.replace(/ Spell$/, '')}: ${u.why}`)].filter(Boolean).join(' · ')}</p>}
        {!canPay && <p className="hint">Needs {cost} points, you have {pts!.left}.</p>}
        <div className="row"><span className="grow" />{button}</div>
      </div>
    );
  }
  return (
    <div className="cast-block">
      <h4 className="meta-h">Cast</h4>
      {facts && <p className="hint">{facts}{s.level > 0 && /slot level above/i.test(s.higher ?? '') ? ' (more with a higher slot)' : ''}</p>}
      {meta && (
        <>
          <h4 className="meta-h">✦ Metamagic <small className="muted">· {pts!.left} point{pts!.left === 1 ? '' : 's'}</small></h4>
          <ul className="plain meta-list">
            {unfit.map(({ o, why }) => {
              const on = picked.includes(o.name);
              return (
                <li key={o.name}>
                  <label className={why ? 'meta-tick off' : 'meta-tick'}>
                    <input type="checkbox" checked={on} disabled={!!why} onChange={() => toggle(o.name)} />
                    <span className="grow">{o.name}{why && <small className="muted"> ({why})</small>}</span>
                    <span className="meta-cost">{why ? '—' : metaCost(o, c.edition === '2014' ? level : s.level)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="hint">{limit > 1 ? 'Up to two options on this spell (Sorcery Incarnate); ' : 'One option per spell; '}Empowered can join another.{seeking ? ' Seeking Spell is offered on the spell attack roll.' : ''}</p>
          {incarnate && <label className="meta-tick"><input type="checkbox" checked={innate} onChange={(e) => setInnate(e.target.checked)} /><span className="grow">Innate Sorcery is active</span></label>}
        </>
      )}
      {slotRow}
      <div className="row">
        <span className="grow muted small">{!canPay ? `Needs ${cost} points, you have ${pts!.left}.` : dmg ? `Rolls ${dmg}${picked.includes('Empowered Spell') ? `, reroll up to ${empowerDice(c)} dice` : ''}` : attack ? 'Rolls the spell attack' : s.level > 0 && slot && slot.key !== 'ritual' ? 'Spends the slot' : ''}</span>
        {button}
      </div>
    </div>
  );
}
