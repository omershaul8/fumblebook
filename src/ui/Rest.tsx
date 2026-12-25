import { useEffect, useState } from 'react';
import { addToLog, rollDice } from '../lib/dice';
import { restCantripSwap, swapCantrip } from '../lib/levelup';
import { restoreAmount } from '../lib/metamagic';
import { canRest, shortRestAll, diceChargeItems, hitDiceLeft, longRestLines, regainItem, shortRestLines, spendHitDie, type RestKind } from '../lib/rest';
import { abilityMod, longRest, maxHp, signed } from '../lib/rules';
import { SRD } from '../lib/srd';
import type { Character } from '../lib/types';
import { Swap } from './levelup/Swap';
import { scrimClose } from './outside';
import { useBack } from './back';

/** Bottom sheet for short and long rests: spend hit dice with real rolls, preview a long rest, then finish. */
export function RestSheet({ c, replace, onClose }: { c: Character; replace: (next: Character) => void; onClose: () => void }) {
  const [kind, setKind] = useState<RestKind>('short');
  /** Hit dice rolled in this sheet, newest first, with the sheet before each roll for Undo. */
  const [rolls, setRolls] = useState<{ cls: string; face: number; heal: number; gained: number; before: Character }[]>([]);
  /** Rolled charges per item id, applied when the long rest finishes. */
  const [charges, setCharges] = useState<Record<string, number>>({});
  /** 2024 Sorcerous Restoration: use it on this short rest. */
  const [restore, setRestore] = useState(false);
  /** 2024 wizard: one cantrip replaced by this long rest. */
  const [cantrip, setCantrip] = useState<{ from: string; to: string } | null>(null);
  const cantrips = kind === 'long' ? restCantripSwap(c) : null;
  const spell = (id: string) => SRD[c.edition].spells.find((s) => s.id === id);
  const restoreN = restoreAmount(c);
  const con = abilityMod(c, 'con');
  const can = canRest(c, kind);
  const healed = rolls.reduce((n, r) => n + r.gained, 0);

  useBack(onClose);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const rollHitDie = (i: number) => {
    const k = c.classes[i];
    const face = rollDice(`1d${k.hitDie}`).total;
    const res = spendHitDie(c, i, face);
    const label = `Hit die (${k.name || 'class'})`;
    replace({ ...res.c, rollLog: addToLog(c.rollLog, { label, total: res.heal, detail: `d${k.hitDie}: ${face} ${con < 0 ? '−' : '+'} ${Math.abs(con)} CON` }) });
    setRolls((r) => [{ cls: k.name, face, heal: res.heal, gained: res.gained, before: c }, ...r]);
  };
  const undo = () => {
    const [last, ...rest] = rolls;
    if (!last) return;
    replace({ ...last.before, rollLog: c.rollLog });
    setRolls(rest);
  };
  const rollCharges = (id: string, expr: string) => setCharges((x) => ({ ...x, [id]: Math.max(0, rollDice(expr).total) }));
  const finish = () => {
    if (kind === 'short') {
      let next = shortRestAll(c, restore);
      for (const [id, n] of Object.entries(charges)) next = regainItem(next, id, n);
      replace(next);
    } else {
      let next = longRest(c);
      for (const [id, n] of Object.entries(charges)) next = regainItem(next, id, n);
      if (cantrips && cantrip?.to) next = swapCantrip(next, cantrip);
      replace(next);
    }
    onClose();
  };

  const short = shortRestLines(c);
  const long = longRestLines(c);
  const dice = diceChargeItems(c, kind);

  return (
    <div className="scrim" {...scrimClose(onClose)}>
      <div className="pad rest-sheet" role="dialog" aria-modal="true" aria-label="Rest">
        <div className="grab" />
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={kind === 'short'} className={kind === 'short' ? 'on' : ''} onClick={() => { setKind('short'); setCharges({}); }}>☾ Short rest</button>
          <button type="button" role="tab" aria-selected={kind === 'long'} className={kind === 'long' ? 'on' : ''} onClick={() => { setKind('long'); setCharges({}); }}>☀ Long rest</button>
        </div>

        {kind === 'short' && (
          <>
            <div className="row">
              <div className="grow"><b className="rest-h">Spend hit dice</b><div className="muted small">Each die heals its roll {signed(con)} CON. HP {c.hp.current} / {maxHp(c)}</div></div>
              {healed > 0 && <div className="rest-gain"><b>+{healed}</b><small>healed</small></div>}
            </div>
            <ul className="plain">
              {c.classes.map((k, i) => {
                const left = hitDiceLeft(c, i);
                return (
                  <li key={i} className="hd-row">
                    <span className="hd-die">d{k.hitDie}</span>
                    <div className="grow">
                      <b>{k.name || 'Class'}</b>
                      <div className="hd-pips" role="img" aria-label={`${left} of ${k.level} left`}>{Array.from({ length: k.level }, (_, j) => <i key={j} className={j < left ? 'on' : ''} />)}</div>
                    </div>
                    <span className="muted small">{left} left</span>
                    <button type="button" className="primary small-btn" disabled={left === 0 || !can.ok || c.hp.current >= maxHp(c)} onClick={() => rollHitDie(i)}>Roll 1</button>
                  </li>
                );
              })}
            </ul>
            {rolls[0] && <p className="muted small">Rolled {rolls[0].face} {signed(con)} = {rolls[0].heal} HP{rolls[0].gained < rolls[0].heal ? ` (${rolls[0].gained} fit under your max)` : ''} · <button type="button" className="link" onClick={undo}>Undo</button></p>}
            {c.hp.current >= maxHp(c) && rolls.length === 0 && <p className="hint">You're at full HP, so there's no need to spend hit dice.</p>}
            {restoreN > 0 && (
              <div className="row rest-restore">
                <div className="grow"><b>Sorcerous Restoration</b><div className="muted small">Regain {restoreN} sorcery point{restoreN > 1 ? 's' : ''}. Once per long rest.</div></div>
                <button type="button" className={restore ? 'chip on' : 'chip'} aria-pressed={restore} onClick={() => setRestore((v) => !v)}>{restore ? '✓ Use it' : 'Use it'}</button>
              </div>
            )}
            <p className="label-caps">Also comes back</p>
            {short.length ? <ul className="rest-lines">{short.map((l, i) => <li key={i}><b>{l.label}</b><span>{l.detail}</span></li>)}</ul>
              : <p className="hint">Nothing else recharges on a short rest right now.</p>}
          </>
        )}

        {kind === 'long' && (
          <>
            <p className="label-caps">After 8 hours ({c.edition} rules)</p>
            {long.length ? <ul className="rest-lines">{long.map((l, i) => <li key={i}><b>{l.label}</b><span>{l.detail}</span></li>)}</ul>
              : <p className="hint">Nothing to recover: you're already fully rested.</p>}
          </>
        )}

        {cantrips && can.ok && (
          <Swap title="Swap a wizard cantrip (optional)" from={cantrips.from.map((s) => [s.id, s.name])} to={cantrips.to.map((id) => [id, spell(id)!.name])} value={cantrip}
            onChange={setCantrip} about={(id) => spell(id)?.desc ?? ''} hint="After a long rest a wizard can replace one cantrip." />
        )}

        {dice.length > 0 && (
          <>
            <p className="label-caps">Charges to roll</p>
            <ul className="rest-lines">
              {dice.map((i) => (
                <li key={i.id}>
                  <b>{i.name}</b>
                  {charges[i.id] !== undefined
                    ? <span>+{charges[i.id]} charges</span>
                    : <button type="button" className="small-btn" onClick={() => rollCharges(i.id, i.charges!.regain)}>Roll {i.charges!.regain}</button>}
                </li>
              ))}
            </ul>
          </>
        )}

        {!can.ok && <div className="rest-warn" role="alert">{can.reason}</div>}
        <div className="row">
          <button type="button" className="grow" onClick={onClose}>{kind === 'short' && rolls.length ? 'Close' : 'Cancel'}</button>
          {can.ok && <button type="button" className={kind === 'long' ? 'primary grow2 gold-btn' : 'primary grow2'} onClick={finish}>Finish {kind} rest</button>}
        </div>
      </div>
    </div>
  );
}
