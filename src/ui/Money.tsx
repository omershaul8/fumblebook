import { useEffect, useState } from 'react';
import { COIN_ORDER, coinsText, CP_VALUE, exchange, gpText, pay, receive, tidy, valueCp, type Coins } from '../lib/coins';
import type { CoinUnit } from '../lib/types';
import { NumInput } from './fields';

const EMPTY: Coins = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };

function useEscape(onClose: () => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
}

function Sheet(props: { title: string; label: string; onClose: () => void; children: React.ReactNode }) {
  useEscape(props.onClose);
  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div className="pad money-sheet" role="dialog" aria-modal="true" aria-label={props.label}>
        <div className="grab" />
        <div className="row"><h3 className="grow sheet-title">{props.title}</h3><button type="button" className="mini" onClick={props.onClose} aria-label="Close">×</button></div>
        {props.children}
      </div>
    </div>
  );
}

/** Pay a price (the app picks the coins and gives change) or receive coins. */
export function PaySheet(props: { purse: Coins; start: 'pay' | 'receive'; onDone: (purse: Coins) => void; onClose: () => void }) {
  const [mode, setMode] = useState(props.start);
  const [amt, setAmt] = useState<Coins>(EMPTY);
  const cp = valueCp(amt);
  const after = mode === 'pay' ? pay(props.purse, cp) : receive(props.purse, amt);
  return (
    <Sheet title={mode === 'pay' ? 'Pay' : 'Receive'} label={mode === 'pay' ? 'Pay coins' : 'Receive coins'} onClose={props.onClose}>
      <div className="seg" role="radiogroup" aria-label="Pay or receive">
        {(['pay', 'receive'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{m === 'pay' ? 'Pay' : 'Receive'}</button>
        ))}
      </div>
      <div className="coin-inputs">
        {[...COIN_ORDER].reverse().map((k) => (
          <label key={k} className={`coin-in ${k}`}><small>{k.toUpperCase()}</small>
            <NumInput value={amt[k]} min={0} label={`${k} to ${mode}`} onChange={(v) => setAmt((a) => ({ ...a, [k]: v }))} />
          </label>
        ))}
      </div>
      {cp > 0 && (
        <div className={after ? 'money-result' : 'money-result bad'} role="status">
          {!after ? `You only have ${gpText(valueCp(props.purse))}, not enough to pay ${gpText(cp)}.`
            : mode === 'pay'
              ? <>Pays {gpText(cp)}, smallest coins first, with change back if needed. Purse after: <b>{coinsText(after)}</b> (worth {gpText(valueCp(after))}).</>
              : <>Adds {coinsText(amt)}. Purse after: <b>{coinsText(after)}</b> (worth {gpText(valueCp(after))}).</>}
        </div>
      )}
      <button type="button" className="primary big-cta wide" disabled={!cp || !after} onClick={() => after && props.onDone(after)}>
        {mode === 'pay' ? `Pay ${cp ? gpText(cp) : ''}` : `Add ${cp ? coinsText(amt) : 'coins'}`}
      </button>
    </Sheet>
  );
}

/** Swap coins inside the purse, like a money changer. */
export function ExchangeSheet(props: { purse: Coins; onDone: (purse: Coins) => void; onClose: () => void }) {
  const { purse } = props;
  const [from, setFrom] = useState<CoinUnit>(COIN_ORDER.slice().reverse().find((k) => purse[k] > 0) ?? 'gp');
  const [to, setTo] = useState<CoinUnit>('sp');
  const [n, setN] = useState(1);
  const r = exchange(purse, n, from, to);
  const tidied = tidy(purse);
  const canTidy = valueCp(tidied) === valueCp(purse) && (tidied.cp !== purse.cp || tidied.sp !== purse.sp);
  const reason = from === to ? 'Pick two different coins.' : n > purse[from] ? `You have ${purse[from]} ${from}.`
    : n * CP_VALUE[from] < CP_VALUE[to] ? `${n} ${from} is less than 1 ${to}.` : '';
  return (
    <Sheet title="Exchange coins" label="Exchange coins" onClose={props.onClose}>
      <div className="exchange-row">
        <NumInput value={n} min={0} label="How many" onChange={setN} />
        <select aria-label="From coin" value={from} onChange={(e) => setFrom(e.target.value as CoinUnit)}>
          {COIN_ORDER.map((k) => <option key={k} value={k}>{k} (have {purse[k]})</option>)}
        </select>
        <span className="muted" aria-hidden>→</span>
        <select aria-label="To coin" value={to} onChange={(e) => setTo(e.target.value as CoinUnit)}>
          {COIN_ORDER.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>
      <div className="row wrap filter-chips">
        <button type="button" className="chip" disabled={!purse[from]} onClick={() => setN(purse[from])}>Max ({purse[from]})</button>
        <button type="button" className="chip" disabled={!canTidy} onClick={() => props.onDone(tidied)} title="10 cp → 1 sp, 10 sp → 1 gp">
          Tidy up small coins{canTidy ? ` (→ ${coinsText({ cp: tidied.cp, sp: tidied.sp, gp: tidied.gp - purse.gp })})` : ''}
        </button>
      </div>
      <div className={r ? 'money-result' : 'money-result bad'} role="status">
        {r ? <>{n} {from} becomes <b>{r.got} {to}</b>. Purse after: {coinsText(r.purse)}.</> : reason || 'Nothing to exchange.'}
      </div>
      <button type="button" className="primary big-cta wide" disabled={!r} onClick={() => r && props.onDone(r.purse)}>Exchange</button>
    </Sheet>
  );
}
