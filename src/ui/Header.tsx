import { acSituations } from '../lib/situations';
import { useEffect, useRef, useState } from 'react';
import {
  acBreakdown, applyDamage, applyHealing, classSummary, concentrationDC, saveBonus, CONDITIONS, exhaustionEffects, initiative, inspirationLabel,
  maxHp, type Part, profBonus, signed, speedBreakdown,
} from '../lib/rules';
import { RollButton, useDice } from './dice/Dice';
import { canLevelUp, missingBooks, undoLevelUp } from '../lib/levelup';
import { gainTempHp, hpFraction, type PadKey, pressKey } from '../lib/hpPad';
import { bookName, libraryBooks } from '../lib/library';
import { NumInput, Pips } from './fields';
import { NameField } from './Pages';
import { Icon } from './icons';
import { PortraitImg } from './Portrait';
import { shownPortrait } from '../lib/defaultPortraits';
import { archName, healthStage, heartbeat, hpReaction } from '../lib/portrait';
import type { TabProps } from './types';
import { Floating } from './outside';

/** Hero header: name, HP ring (tap for the number pad), key numbers and status chips. */
export function Header({ c, edit, replace, onBack, onHp, onLevelUp, onPortrait, onRest }: TabProps & { onBack: () => void; onHp: () => void; onLevelUp: () => void; onPortrait: () => void; onRest: () => void }) {
  const [showConditions, setShowConditions] = useState(false);
  const { roll } = useDice();
  const [lvMenu, setLvMenu] = useState<'menu' | 'confirm' | null>(null);
  const [explain, setExplain] = useState<'ac' | 'speed' | null>(null);
  const conc = archName(c.spellcasting.concentration);
  const ac = acBreakdown(c);
  const speed = speedBreakdown(c);
  const toggle = (k: 'ac' | 'speed') => setExplain((e) => (e === k ? null : k));
  const effects = exhaustionEffects(c.edition, c.exhaustion);
  const frac = hpFraction(c);
  const low = frac <= 0.25;
  const react = useHpReaction(c.hp.current);
  const stage = healthStage(c, maxHp(c));
  const ring = useRef<HTMLButtonElement>(null);
  const beating = useHeartbeat(ring, stage === 'critical', heartbeat(c.hp.current, maxHp(c)));
  const press = useSlowTap(onHp);
  const pic = shownPortrait(c);
  const stunned = pic.effects && c.conditions.includes('Stunned');

  const missing = c.locked ? missingBooks(c) : [];

  return (
    <header className="hero framed">
      <div className="hero-top">
        <div className="hero-id">
          <button type="button" className="back" onClick={onBack}>‹ Characters</button>
          <NameField value={c.name} onChange={(v) => edit((d) => { d.name = v; })} />
          <div className="sub">
            {[c.species, classSummary(c).replace(/ (\d)/g, '\u00a0$1')].filter(Boolean).join(' · ')}
            <span className={`badge ed${c.edition}`} title="Rules edition (change in the Abilities tab)">{c.edition}</span>
          </div>
          <div className="lv-btns">
            {c.locked && canLevelUp(c) && <button type="button" className="lv-btn" onClick={onLevelUp}><Icon name="levelUp" size={15} /> Level up</button>}
            <button type="button" className="rest-btn" onClick={onRest}><Icon name="flame" size={16} /> Rest</button>
            {c.locked && c.levelUndo && <button type="button" className="lv-more" aria-label="Level up menu" aria-expanded={lvMenu !== null} onClick={() => setLvMenu(lvMenu ? null : 'menu')}>⋯</button>}
          </div>
        </div>
        <div className={['ring-wrap', stage === 'critical' ? 'crit' : '', react ? `re-${react.kind} re-${react.n % 2 ? 'a' : 'b'}` : ''].filter(Boolean).join(' ')}>
          <button
            ref={ring}
            type="button"
            className={['ring', low ? 'low' : '', `photo st-${stage}`, beating ? 'beat' : '', c.hp.temp > 0 ? 'temp' : ''].filter(Boolean).join(' ')}
            style={{ ['--p' as string]: `${frac * 100}%` }}
            {...press}
            aria-label={`Hit points ${c.hp.current} of ${maxHp(c)}. Tap to change.`}
          >
            <PortraitImg c={c} className="in-ring" live play react={react} />
          </button>
          {react?.kind === 'heal' && <i key={react.n} className="ring-heal" aria-hidden />}
          {pic.effects && !!c.spellcasting.concentration && <span className="mv-conc" aria-hidden>
            {/* Turning Pages: the spell's name is written round the top of the arch instead of a turning circle */}
            <svg viewBox="0 0 146 216" preserveAspectRatio="xMidYMin meet">
              <path id="conc-arch" d="M-6 110 V73 A79 79 0 0 1 152 73 V110" fill="none" />
              <text fontSize={conc.size}><textPath href="#conc-arch" startOffset="50%" textAnchor="middle">✦ {conc.text} ✦</textPath></text>
            </svg>
          </span>}
          {stunned && <span className="mv-stars" aria-hidden><i>✦</i><i>✦</i><i>✦</i></span>}
          <span className="hp-badge" aria-hidden {...press}>
            {stage === 'dead' ? 'Dead' : <>{c.hp.current}<small> / {maxHp(c)}</small>{c.hp.temp > 0 && <em> +{c.hp.temp}</em>}</>}
          </span>
          <button type="button" className="cam-dot" onClick={onPortrait} aria-label={c.portrait ? 'Change portrait' : 'Add portrait'} title={c.portrait ? 'Portrait' : 'Add a portrait'}><Icon name="camera" size={16} /></button>
        </div>
      </div>

      <div className="pills">
        {c.locked
          ? <button type="button" className={explain === 'ac' ? 'pill on' : 'pill'} onClick={() => toggle('ac')} aria-expanded={explain === 'ac'}><b>{ac.total}</b><small>AC</small></button>
          : <label className="pill"><NumInput value={c.ac} label="Armor class" onChange={(v) => edit((d) => { d.ac = v; })} /><small>AC</small></label>}
        <RollButton className="pill" label="Roll initiative" onTap={() => roll({ kind: 'initiative', label: 'Initiative', bonus: initiative(c), ability: 'dex' })}><b>{signed(initiative(c))}</b><small>Init</small></RollButton>
        {c.locked
          ? <button type="button" className={explain === 'speed' ? 'pill on' : 'pill'} onClick={() => toggle('speed')} aria-expanded={explain === 'speed'}><b>{speed.total}</b><small>Speed</small></button>
          : <label className="pill"><NumInput value={c.speed} min={0} label="Speed" onChange={(v) => edit((d) => { d.speed = v; })} /><small>Speed</small></label>}
        <div className="pill"><b>{signed(profBonus(c))}</b><small>Prof</small></div>
      </div>

      {missing.map((m) => (
        <p key={m.name} className="hint missing-book">{libraryBooks().some((b) => b.id === m.book)
          ? `${m.name} comes from “${bookName(m.book)}”, which is switched off. Switch it on under Settings › Library to level up.`
          : `${m.name} comes from the book “${m.book}”, which isn’t in your library. Import it under Settings › Library to level up.`}</p>
      ))}

      {explain && (
        <Breakdown
          title={explain === 'ac' ? 'Armor class' : 'Speed'}
          parts={explain === 'ac' ? ac.parts : speed.parts}
          total={explain === 'ac' ? ac.total : speed.total}
          unit={explain === 'speed' ? ' ft' : ''}
          note={explain === 'ac' ? 'Equip or unequip armor and shields in the Inventory tab.' : undefined}
          sometimes={explain === 'ac' ? acSituations(c) : undefined}
          onClose={() => setExplain(null)}
        />
      )}

      {c.levelUndo && lvMenu === 'menu' && (
        <Floating className="lv-menu" onClose={() => setLvMenu(null)} keep=".lv-more">
          <button type="button" onClick={() => setLvMenu('confirm')}>↶ Undo level up ({c.levelUndo.label})</button>
        </Floating>
      )}
      {c.levelUndo && lvMenu === 'confirm' && (
        <div className="lv-undo">
          <b>Undo {c.levelUndo.label}?</b>
          <p>Puts back everything from before: class level, HP, features, spells, slots, scores. Your bag, coins, notes, portrait and followers stay as they are.</p>
          <div className="row">
            <button type="button" className="grow" onClick={() => setLvMenu(null)}>Keep</button>
            <button type="button" className="danger grow" onClick={() => { setLvMenu(null); replace(undoLevelUp(c)); }}>Undo</button>
          </div>
        </div>
      )}

      {c.hp.current === 0 && (
        <div className="death">
          <b>Death saves</b>
          <span>Successes <Pips count={3} filled={c.deathSaves.successes} label="Success" kind="good" onChange={(v) => edit((d) => { d.deathSaves.successes = v; })} /></span>
          <span>Failures <Pips count={3} filled={c.deathSaves.failures} label="Failure" kind="bad" onChange={(v) => edit((d) => { d.deathSaves.failures = v; })} /></span>
        </div>
      )}

      <div className="status">
        <button type="button" className={c.inspiration ? 'chip gold on' : 'chip gold'} aria-pressed={c.inspiration} onClick={() => edit((d) => { d.inspiration = !d.inspiration; })}>
          ✦ {inspirationLabel(c.edition)}
        </button>
        <span className={c.exhaustion ? 'chip exh on' : 'chip exh'}>
          <button type="button" onClick={() => edit((d) => { d.exhaustion = Math.max(0, d.exhaustion - 1); })} aria-label="Less exhaustion">−</button>
          Exhaustion {c.exhaustion}
          <button type="button" onClick={() => edit((d) => { d.exhaustion = Math.min(6, d.exhaustion + 1); })} aria-label="More exhaustion">+</button>
        </span>
        {c.conditions.map((k) => (
          <button key={k} type="button" className="chip cond" onClick={() => edit((d) => { d.conditions = d.conditions.filter((x) => x !== k); })} title="Remove">{k} ×</button>
        ))}
        <button type="button" className={showConditions ? 'chip add cond-done' : 'chip add'} onClick={() => setShowConditions((s) => !s)}>{showConditions ? '✓ Done' : '+ Condition'}</button>
      </div>
      {effects.length > 0 && <div className="effects">{effects.join(' · ')}</div>}
      {showConditions && (
        <div className="status picker">
          {CONDITIONS.map((k) => {
            const on = c.conditions.includes(k);
            return (
              <button key={k} type="button" className={on ? 'chip cond' : 'chip'} onClick={() => edit((d) => { d.conditions = on ? d.conditions.filter((x) => x !== k) : [...d.conditions, k]; })}>{k}</button>
            );
          })}
        </div>
      )}

    </header>
  );
}

/** Slim bar that stays at the top once the hero has scrolled away. */
export function MiniBar({ c, onBack, onHp }: { c: TabProps['c']; onBack: () => void; onHp: () => void }) {
  const frac = hpFraction(c);
  return (
    <div className="minibar">
      <button type="button" className="back" onClick={onBack} aria-label="Back to characters">‹</button>
      <b className="grow">{c.name || 'Unnamed'}</b>
      <button type="button" className={frac <= 0.25 ? 'hp-pill low' : 'hp-pill'} onClick={onHp}>
        <i style={{ width: `${frac * 100}%` }} />
        <span>{c.hp.current}/{maxHp(c)}{c.hp.temp ? ` +${c.hp.temp}` : ''}</span>
      </button>
      <span className="mini-ac">AC {acBreakdown(c).total}</span>
    </div>
  );
}

const KEYS: { key: PadKey | 'temp'; label: string }[] = [
  ...'123456789'.split('').map((k) => ({ key: k as PadKey, label: k })),
  { key: 'temp', label: 'Temp' }, { key: '0', label: '0' }, { key: 'back', label: '⌫' },
];

/** Bottom sheet with a number pad: type an amount, then Damage, Heal or Temp. */
export function HpPad({ c, edit, replace, onClose }: TabProps & { onClose: () => void }) {
  const [amount, setAmount] = useState('');
  /** After damage while concentrating: the CON save to make. */
  const [check, setCheck] = useState<{ dc: number; spell: string; damage: number; ended?: boolean } | null>(null);
  const n = Number(amount);
  const ready = amount !== '' && n > 0;
  const sheet = useRef<HTMLDivElement>(null);
  const apply = (next: typeof c) => { replace(next); setAmount(''); };
  /** Apply and close, so the portrait's reaction is in view. */
  const applyClose = (next: typeof c) => { apply(next); onClose(); };

  useEffect(() => {
    sheet.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) setAmount((a) => pressKey(a, e.key as PadKey));
      else if (e.key === 'Backspace') setAmount((a) => pressKey(a, 'back'));
      else if (e.key === 'Escape') onClose();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="scrim hp-scrim" onClick={onClose}>
      <div className="pad hp-pad" role="dialog" aria-label="Change hit points" tabIndex={-1} ref={sheet} onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <p className="pad-now">
          {c.hp.current} / {maxHp(c)} HP · Temp {c.hp.temp}
        </p>
        <div className={amount ? 'pad-amt' : 'pad-amt empty'} aria-live="polite">{amount || '0'}</div>
        <div className="keys">
          {KEYS.map(({ key, label }) => key === 'temp'
            ? <button key={key} type="button" className="key temp" disabled={!ready} onClick={() => applyClose(gainTempHp(c, n))} title="Gain this many temporary HP">{label}</button>
            : <button key={key} type="button" className="key" onClick={() => setAmount((a) => pressKey(a, key))} aria-label={key === 'back' ? 'Delete digit' : label}>{label}</button>)}
        </div>
        {check ? (
          check.ended ? (
            <div className="conc-check" role="alert">
              <p>You dropped to 0 HP, so your concentration on {check.spell} ended.</p>
              <div className="pad-go"><button type="button" onClick={() => { setCheck(null); onClose(); }}>OK</button></div>
            </div>
          ) : <div className="conc-check" role="alert">
            <p><b>Concentration check:</b> you took {check.damage} damage. Make a CON save, DC {check.dc}, to keep {check.spell}. Your CON save: {signed(saveBonus(c, 'con'))}.</p>
            <div className="pad-go">
              <button type="button" onClick={() => { setCheck(null); onClose(); }}>Kept it</button>
              <button type="button" className="hurt" onClick={() => { edit((d) => { d.spellcasting.concentration = ''; }); setCheck(null); onClose(); }}>Lost it (stop)</button>
            </div>
          </div>
        ) : (
          <div className="pad-go">
            <button type="button" className="hurt" disabled={!ready} onClick={() => {
              const next = applyDamage(c, n);
              const spell = c.spellcasting.concentration;
              // A concentration save still needs answering here; otherwise close at once.
              if (spell) { apply(next); setCheck({ dc: concentrationDC(c.edition, n), spell, damage: n, ended: !next.spellcasting.concentration }); }
              else applyClose(next);
            }}>Damage</button>
            <button type="button" className="heal" disabled={!ready} onClick={() => applyClose(applyHealing(c, n))}>Heal</button>
          </div>
        )}
        
        <div className="pad-fine">
          <label>Current <NumInput value={c.hp.current} min={0} max={maxHp(c)} label="Current HP" onChange={(v) => edit((d) => { d.hp.current = v; })} /></label>
          {!c.locked && <label>Max <NumInput value={c.hp.max} min={1} label="Max HP" onChange={(v) => edit((d) => { d.hp.max = v; d.hp.current = Math.min(d.hp.current, v); })} /></label>}
          <label>Temp <NumInput value={c.hp.temp} min={0} label="Temp HP" onChange={(v) => edit((d) => { d.hp.temp = v; })} /></label>
          <button type="button" className="ghost" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

function Breakdown(props: { title: string; parts: Part[]; total: number; unit: string; note?: string; sometimes?: string[]; onClose: () => void }) {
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
      {props.sometimes?.map((t) => <p key={t} className="hint">Sometimes: {t}</p>)}
      {props.note && <p className="hint">{props.note}</p>}
    </div>
  );
}

/**
 * The Critical heartbeat. It swells and dies down (`--throb` in styles.css), so it goes on for a moment after the stage has
 * passed, and a change of HP changes its speed without restarting the beat.
 */
function useHeartbeat(ring: React.RefObject<HTMLElement>, critical: boolean, seconds: number): boolean {
  const [beating, setBeating] = useState(critical);
  if (critical && !beating) setBeating(true);
  useEffect(() => {
    if (critical) return;
    const t = setTimeout(() => setBeating(false), 1000);
    return () => clearTimeout(t);
  }, [critical]);
  useEffect(() => {
    if (!critical) return;
    for (const a of ring.current?.getAnimations?.({ subtree: true }) ?? []) {
      if (['heart', 'ring-pulse'].includes((a as CSSAnimation).animationName)) a.updatePlaybackRate(1 / seconds);
    }
  }, [ring, critical, beating, seconds]);
  return beating;
}

/**
 * A tap, however slow. Phones turn a held tap into a long press, which gives no click; here it does what a short tap does,
 * also only when the finger lifts.
 */
function useSlowTap(onTap: () => void) {
  const held = useRef(false);
  return {
    onClick: onTap,
    onTouchStart: () => { held.current = false; },
    onTouchCancel: () => { held.current = false; },
    onContextMenu: (e: React.MouseEvent) => {
      if ((e.nativeEvent as PointerEvent).pointerType === 'mouse') return;
      e.preventDefault();
      held.current = true;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault(); // no click after this one, which would land on the menu that just opened
      onTap();
    },
  };
}

/** Remembers the last HP and reports a damage/healing reaction (with a counter so it replays) when it changes. */
function useHpReaction(current: number): { kind: 'hit' | 'heal'; n: number } | null {
  const prev = useRef(current);
  const [r, setR] = useState<{ kind: 'hit' | 'heal'; n: number } | null>(null);
  useEffect(() => {
    const kind = hpReaction(prev.current, current);
    prev.current = current;
    if (!kind) return;
    setR((o) => ({ kind, n: (o?.n ?? 0) + 1 }));
    const t = setTimeout(() => setR(null), 1200);
    return () => clearTimeout(t);
  }, [current]);
  return r;
}
