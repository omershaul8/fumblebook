import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  addToLog, ago, critText, d20Detail, d20From, diceDetail, modeOf, rollDice, rollDie, rollEffects, type CritRule, type D20Kind, type DiceRoll, type RollEffects, type RollMode,
} from '../../lib/dice';
import { newId } from '../../lib/character';
import { compose, dieFaces, dot, rollPath, tilt, rotate, rotationCss, type Vec } from '../../lib/polyhedra';
import { signed } from '../../lib/rules';
import { paySeeking, seekCost } from '../../lib/metamagic';
import { canPay, rollSituations, settle, type RollOption } from '../../lib/situations';
import type { Ability, Character } from '../../lib/types';
import type { Edit } from '../types';
import { useBack } from '../back';
import { useEscape } from '../outside';

// ---------- settings: simple or 3D dice ----------

export type DiceLook = 'simple' | '3d';
const LOOK_KEY = 'fumblebook.dice.v1';
const readLook = (): DiceLook => { try { return localStorage.getItem(LOOK_KEY) === '3d' ? '3d' : 'simple'; } catch { return 'simple'; } };
let lookNow: DiceLook = readLook();
const lookListeners = new Set<(l: DiceLook) => void>();

export function useDiceLook(): [DiceLook, (l: DiceLook) => void] {
  const [look, setLook] = useState(lookNow);
  useEffect(() => { lookListeners.add(setLook); return () => { lookListeners.delete(setLook); }; }, []);
  const set = (l: DiceLook) => {
    lookNow = l;
    try { localStorage.setItem(LOOK_KEY, l); } catch { /* preview may block storage */ }
    lookListeners.forEach((f) => f(l));
  };
  return [look, set];
}

// ---------- settings: critical hits ----------

const CRIT_KEY = 'fumblebook.crit.v1';
const readCrit = (): CritRule => { try { return localStorage.getItem(CRIT_KEY) === 'max' ? 'max' : 'double'; } catch { return 'double'; } };
let critNow: CritRule = readCrit();

/** What a critical hit does to damage on this device: the rules' double dice (the default) or maximum dice. */
export function useCritRule(): [CritRule, (r: CritRule) => void] {
  const [rule, setRule] = useState(critNow);
  const set = (r: CritRule) => {
    critNow = r;
    try { localStorage.setItem(CRIT_KEY, r); } catch { /* preview may block storage */ }
    setRule(r);
  };
  return [rule, set];
}

// ---------- tap to roll, long-press for more ----------

/** Tap calls onTap; holding about half a second calls onLong with the element (for a popover). */
export function usePress(onTap: () => void, onLong?: (el: HTMLElement) => void) {
  const timer = useRef<number | null>(null);
  const longFired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const clear = () => { if (timer.current !== null) { window.clearTimeout(timer.current); timer.current = null; } };
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      longFired.current = false;
      if (!onLong) return;
      const el = e.currentTarget;
      start.current = { x: e.clientX, y: e.clientY };
      clear();
      timer.current = window.setTimeout(() => { longFired.current = true; timer.current = null; onLong(el); }, 450);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    onContextMenu: (e: React.MouseEvent<HTMLElement>) => { if (onLong) { e.preventDefault(); if (!longFired.current) { longFired.current = true; onLong(e.currentTarget); } } },
    onClick: () => { if (longFired.current) { longFired.current = false; return; } onTap(); },
  };
}

// ---------- context ----------

export interface RollRequest {
  kind: D20Kind | 'damage';
  label: string;
  /** d20 tests: the bonus. */
  bonus?: number;
  ability?: Ability;
  /** Damage dice like "1d8+3" (attacks roll it after the to-hit). */
  damage?: string;
  damageType?: string;
  /** Empowered Spell (paid when cast): up to this many damage dice can be rerolled once. */
  empower?: number;
  /** Seeking Spell (2024): a missed spell attack's d20 can be rerolled for 1 sorcery point. */
  seeking?: boolean;
  /** Something besides conditions that gives advantage, in words. */
  advantage?: string;
  /** Lines to show with the result, such as who a twinned spell also hits. */
  notes?: string[];
  /** Skill checks: which skill, for what items do to it. */
  skill?: string;
  /** The attack on the sheet being rolled, for its extra damage. */
  attackId?: string;
  /** A spell attack. */
  spell?: boolean;
  /** Roll for someone else (a follower): their conditions set advantage/disadvantage instead of yours. */
  who?: { conditions: string[]; exhaustion?: number };
}

interface DiceApi { roll: (r: RollRequest) => void; openDrawer: () => void }
const DiceContext = createContext<DiceApi>({ roll: () => {}, openDrawer: () => {} });
export const useDice = () => useContext(DiceContext);

export function DiceProvider({ c, edit, children }: { c: Character; edit: Edit; children: React.ReactNode }) {
  const [req, setReq] = useState<{ r: RollRequest; key: string } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const api = useMemo<DiceApi>(() => ({
    roll: (r) => { setDrawer(false); setReq({ r, key: newId() }); },
    openDrawer: () => { setReq(null); setDrawer(true); },
  }), []);
  return (
    <DiceContext.Provider value={api}>
      {children}
      {req && <RollCard key={req.key} c={c} edit={edit} req={req.r} onClose={() => setReq(null)} />}
      {drawer && <DiceDrawer c={c} edit={edit} onClose={() => setDrawer(false)} />}
    </DiceContext.Provider>
  );
}

const log = (edit: Edit, e: Parameters<typeof addToLog>[1]) => edit((d) => { d.rollLog = addToLog(d.rollLog, e); });

// ---------- pictures ----------

/** Flat drawings of each die (100 × 100): its outline, the face that carries the number, the other edges, where the number sits, and its height
 *  as a share of the die for one, two and three digits (small enough to keep clear of the lines). */
interface DieDrawing { outline: string; face: string; edges: string; at: [number, number]; font?: [number, number, number] }
const DRAWINGS: Record<number, DieDrawing> = {
  4: { outline: '44,5 97,68 76,93 3,83', face: '44,5 76,93 3,83', edges: '', at: [42, 65] },
  6: { outline: '6,27 27,6 94,6 94,73 73,94 6,94', face: '6,27 73,27 73,94 6,94', edges: 'M73,27 L94,6', at: [39.5, 60.5] },
  8: { outline: '50,3 96,45 83,67 50,97 17,67 4,45', face: '50,3 83,67 17,67', edges: '', at: [50, 47] },
  10: { outline: '50,3 96,42 96,58 50,97 4,58 4,42', face: '50,3 83,58 50,77 17,58', edges: 'M83,58 L96,58 M17,58 L4,58 M50,77 L50,97', at: [50, 49.5], font: [0.34, 0.29, 0.22] },
  12: {
    outline: '50,3 77.6,12 94.7,35.5 94.7,64.5 77.6,88 50,97 22.4,88 5.3,64.5 5.3,35.5 22.4,12', face: '50,20 78.5,40.7 67.6,74.3 32.4,74.3 21.5,40.7',
    edges: 'M50,20 L50,3 M78.5,40.7 L94.7,35.5 M67.6,74.3 L77.6,88 M32.4,74.3 L22.4,88 M21.5,40.7 L5.3,35.5', at: [50, 50],
  },
  20: {
    outline: '50,4 93,28 93,72 50,96 7,72 7,28', face: '50,15 83,71 17,71',
    edges: 'M50,4 L50,15 M93,28 L83,71 M7,28 L17,71 M50,96 L83,71 M50,96 L17,71 M93,72 L83,71 M7,72 L17,71 M93,28 L50,15 M7,28 L50,15', at: [50, 56.3], font: [0.27, 0.27, 0.2],
  },
};
/** A d100 is a ten-sided die; anything unusual is drawn as a d20. */
const drawingOf = (sides: number): DieDrawing => DRAWINGS[sides === 100 ? 10 : sides] ?? DRAWINGS[20];

/** A die drawn with its facets and its number on the front face. */
export function Die(props: { sides: number; value: number | string; tone?: 'teal' | 'gold' | 'dim' | 'rose'; size?: number; spin?: boolean }) {
  const { sides, value, tone = 'teal', size = 76 } = props;
  const { outline, face, edges, at, font = [0.34, 0.34, 0.26] } = drawingOf(sides);
  return (
    <span className={`die tone-${tone} ${props.spin ? 'spin' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden>
        <polygon points={outline} className="die-face" />
        <polygon points={face} className="die-line" />
        {edges && <path d={edges} className="die-line thin" />}
      </svg>
      <b style={{ left: `${at[0] - 50}%`, top: `${at[1] - 50}%`, fontSize: Math.round(size * font[Math.min(3, Math.max(1, String(value).length)) - 1]) }}>{value}</b>
    </span>
  );
}

/** Numbers that flicker while a die "rolls" (Simple look), then settle. */
function useFlicker(final: number[], sides: number[], ms: number, deps: unknown[]): number[] {
  const [shown, setShown] = useState(final);
  useEffect(() => {
    if (ms <= 0 || matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(final); return; }
    const id = window.setInterval(() => setShown(sides.map((s) => rollDie(s))), 60);
    const stop = window.setTimeout(() => { window.clearInterval(id); setShown(final); }, ms);
    return () => { window.clearInterval(id); window.clearTimeout(stop); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return shown;
}

/** 3D look: real dice (d4 to d20) tumble across the screen and land on the rolled face, then the card shows. */
function Tumble({ dice, onDone }: { dice: { sides: number; value: number }[]; onDone: () => void }) {
  useEffect(() => {
    const reduce = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(onDone, reduce ? 0 : ROLL_MS + 750);
    return () => window.clearTimeout(t);
  }, [onDone]);
  const shown = dice.slice(0, 6);
  const r = shown.length > 4 ? 34 : shown.length > 2 ? 42 : shown.length > 1 ? 54 : 70;
  return (
    <div className="tumble" aria-hidden onClick={onDone}>
      {shown.map((d, i) => (
        <span key={i} className="tumble-die" style={{ ['--i' as string]: i, ['--n' as string]: shown.length, ['--r' as string]: `${r}px` }}>
          <Die3D sides={d.sides} value={d.value} radius={r} delay={i * 50} />
        </span>
      ))}
    </div>
  );
}

const LIGHT: Vec = [-0.35, -0.55, 0.76];
/** How a landed die leans: a d4 turns further, or only its front face would show. */
const leanOf = (sides: number) => (sides === 4 ? tilt(-8, 34) : tilt(-12, 14));
/** The ten-sided shape is narrow for its height, so it is drawn a little larger to match the others. */
const sizeOf = (sides: number) => (sides === 10 || sides === 100 ? 1.18 : 1);
/** Number height on a solid die, as a share of its radius: smaller where the face is narrow or the number is long. */
const fontOf = (faces: number, digits: number) => (faces >= 20 ? 0.31 : faces === 10 ? [0.42, 0.38, 0.29][digits - 1] : faces > 10 ? 0.42 : 0.6);
/** On a triangle the widest room is below the middle, so a d20's numbers sit a little lower (share of the radius). */
const dropOf = (faces: number) => (faces >= 20 ? 0.055 : 0);
const ROLL_MS = 2100;

/** A solid die built from CSS faces; it spins through random turns and lands with `value` facing you. */
export function Die3D({ sides, value, radius: box, delay = 0 }: { sides: number; value: number; radius: number; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [landed, setLanded] = useState(false);
  const faces = dieFaces(sides);
  const n = faces.length;
  const radius = box * sizeOf(sides);
  const target = sides === 100 ? Math.min(n - 1, Math.floor((value - 1) / 10)) : (Math.max(1, value) - 1) % n;
  const rest = useMemo(() => compose(leanOf(sides), faces[target].rest), [faces, target, sides]);
  const gold = sides === 20 && value === 20;
  const label = (i: number) => (i === target ? String(value) : sides === 100 ? `${i * 10}`.padStart(2, '0') : String(i + 1));
  useEffect(() => {
    const el = ref.current;
    if (!el?.animate) return;
    setLanded(false);
    const frames = rollPath(rest).map((m) => ({ transform: rotationCss(m) }));
    const anim = el.animate(frames, { duration: ROLL_MS, delay, easing: 'linear', fill: 'both' });
    anim.onfinish = () => setLanded(true);
    return () => anim.cancel();
  }, [rest, delay]);
  return (
    <div className="die3d" style={{ width: box * 2, height: box * 2 }}>
      <div ref={ref} className="die3d-body" style={{ transform: rotationCss(rest) }}>
        {faces.map((f, i) => {
          const lit = Math.max(0, dot(rotate(rest, f.normal), norm3(LIGHT)));
          const [w, h] = [f.width * radius, f.height * radius];
          return (
            <div key={i} className={`die3d-face ${gold ? 'gold' : ''} ${landed && i === target ? 'landed' : ''}`}
              style={{ width: w, height: h, marginLeft: -w / 2, marginTop: -h / 2, transform: f.transform(radius), clipPath: f.clip, ['--lit' as string]: lit.toFixed(3) }}>
              <span style={{ left: `${f.label.x}%`, top: `calc(${f.label.y}% + ${(dropOf(n) * radius).toFixed(1)}px)`, fontSize: Math.round(radius * fontOf(n, label(i).length)) }}>{label(i)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const norm3 = (v: Vec): Vec => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

// ---------- result card ----------

const MODE_NAME: Record<RollMode, string> = { normal: 'Normal', adv: 'Advantage', dis: 'Disadvantage' };

function RollCard({ c, edit, req, onClose }: { c: Character; edit: Edit; req: RollRequest; onClose: () => void }) {
  const [look] = useDiceLook();
  const [critRule] = useCritRule();
  const isD20 = req.kind !== 'damage';
  // What items do to this roll: some of it counts by itself, the rest is ticked below the dice.
  const { notes: itemNotes, options } = useMemo(() => (req.who ? { notes: [], options: [] } : rollSituations(c, req)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [req]);
  const effects: RollEffects = useMemo(() => (isD20 ? rollEffects(req.who ? { edition: c.edition, conditions: req.who.conditions, exhaustion: req.who.exhaustion ?? 0 } : c, req.kind as D20Kind, req.ability, req.advantage, itemNotes) : { mode: 'normal', penalty: 0, notes: [] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [req]);
  const [mode, setMode] = useState<RollMode>(effects.mode);
  const dmgExpr = req.damage ?? '';
  const isCrit = (d20: number[], m: RollMode) => req.kind === 'attack' && d20From(d20, 0, m).kept === 20;
  /** The weapon's dice, and those of every extra that can apply (shown and added when ticked). Extras of a natural 20 don't grow on a crit. */
  const rollDamage = (crit: boolean) => ({
    dmg: dmgExpr ? rollDice(dmgExpr, { crit: crit && critRule }) : null,
    extra: Object.fromEntries(options.filter((o) => o.dice).map((o) => [o.id, rollDice(o.dice!, { crit: crit && !o.nat20 && critRule })])) as Record<string, DiceRoll>,
  });
  const [round, setRound] = useState(() => {
    const d20 = [rollDie(20), rollDie(20)];
    return { n: 0, d20, ...rollDamage(isCrit(d20, effects.mode)) };
  });
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [ids] = useState(() => ({ test: newId(), dmg: newId() }));
  const crit = isCrit(round.d20, mode);
  const offered = options.filter((o) => !o.nat20 || crit || !isD20);
  const isOn = (o: RollOption) => picked[o.id] ?? (o.on && (!o.nat20 || crit));
  const ticked = offered.filter(isOn);
  const bonus = (req.bonus ?? 0) + effects.penalty + ticked.reduce((n, o) => n + (o.bonus ?? 0), 0);
  const test = isD20 ? d20From(round.d20, bonus, mode) : null;
  const extras = round.dmg ? ticked.filter((o) => o.dice).map((o) => ({ o, roll: round.extra[o.id] })) : [];
  const dmgFlat = (round.dmg?.flat ?? 0) + ticked.reduce((n, o) => n + (o.damageBonus ?? 0), 0);
  const dmgTotal = (round.dmg?.total ?? 0) - (round.dmg?.flat ?? 0) + dmgFlat + extras.reduce((n, e) => n + e.roll.total, 0);
  const [tumbling, setTumbling] = useState(look === '3d');
  const pickMode = (m: RollMode) => {
    setMode(m);
    // A crit appearing or going away changes the damage dice.
    if (dmgExpr && isCrit(round.d20, m) !== crit) setRound((r) => ({ ...r, ...rollDamage(isCrit(r.d20, m)) }));
  };
  /** Tick or untick an option: pays for it, and lets go of another one of its group. */
  const tick = (o: RollOption) => {
    const on = !isOn(o);
    const gone = on && o.group ? offered.filter((x) => x !== o && x.group === o.group && isOn(x)) : [];
    if (on && o.cost && !canPay(gone.reduce((d, x) => { settle(d, x, true); return d; }, structuredClone(c)), o)) return;
    if ([o, ...gone].some((x) => x.cost || x.lasting)) edit((d) => { gone.forEach((x) => settle(d, x, true)); settle(d, o, !on); });
    const next = { ...picked, [o.id]: on, ...Object.fromEntries(gone.map((x) => [x.id, false])) };
    setPicked(next);
    if (o.effect) pickMode(modeOf([...effects.notes, ...options.filter((x) => x.effect && next[x.id])]));
  };
  /** The next attack starts without what was used up; "against a dragon" and the like stay ticked. */
  const nextRoll = () => setPicked((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !options.some((o) => o.id === id && (o.cost || o.nat20)))));

  // Log the roll (same ids while you switch modes on this card). One edit, so the two entries don't overwrite each other.
  useEffect(() => {
    edit((d) => {
      if (test) d.rollLog = addToLog(d.rollLog, { id: ids.test, label: req.label, total: test.total, detail: d20Detail(test), crit: test.kept === 20, fumble: test.kept === 1 });
      if (round.dmg) d.rollLog = addToLog(d.rollLog, { id: ids.dmg, label: req.kind === 'damage' ? req.label : `${req.label} damage`, total: dmgTotal, detail: [diceDetail({ ...round.dmg, flat: dmgFlat }), ...extras.map((e) => `+ ${e.roll.total} ${e.o.type}`), crit ? '· crit' : ''].filter(Boolean).join(' '), crit });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, mode, picked]);

  const again = () => {
    const d20 = [rollDie(20), rollDie(20)];
    setRound((r) => ({ n: r.n + 1, d20, ...rollDamage(isCrit(d20, mode)) }));
    nextRoll();
    setEmp({ sel: [], done: [] });
    if (look === '3d') setTumbling(true);
  };
  const rollDamageAgain = () => { setRound((r) => ({ ...r, ...rollDamage(crit) })); setEmp({ sel: [], done: [] }); };
  // Empowered Spell: pick damage dice, reroll them once.
  const [emp, setEmp] = useState<{ sel: number[]; done: number[] }>({ sel: [], done: [] });
  const empMax = req.empower ?? 0;
  const empOpen = empMax > 0 && emp.done.length === 0;
  const pickDie = (i: number) => {
    if (!empOpen) return;
    setEmp((e) => ({ ...e, sel: e.sel.includes(i) ? e.sel.filter((x) => x !== i) : e.sel.length < empMax ? [...e.sel, i] : e.sel }));
  };
  const empower = () => {
    if (!round.dmg) return;
    const dice = round.dmg.dice.map((d, i) => (emp.sel.includes(i) ? { ...d, value: rollDie(d.sides) } : d));
    setRound({ ...round, dmg: { ...round.dmg, dice, total: dice.reduce((n, d) => n + d.sign * d.value, 0) + round.dmg.flat + (round.dmg.max ?? 0) } });
    setEmp({ sel: [], done: emp.sel });
  };
  // Seeking Spell: reroll the d20 that counts, once, for 1 sorcery point or as Arcane Apotheosis's free option.
  const seekFor = seekCost(c);
  const [sought, setSought] = useState(false);
  const seek = () => {
    if (seekFor === null || !test) return;
    edit((d) => { const paid = paySeeking(d); d.features = paid.features; d.turn = paid.turn; });
    const i = mode === 'normal' ? 0 : round.d20.indexOf(test.kept);
    setRound((r) => ({ ...r, n: r.n + 1, d20: r.d20.map((v, j) => (j === i ? rollDie(20) : v)) }));
    setSought(true);
  };
  const flickerMs = look === 'simple' ? 450 : 0;
  const d20Shown = useFlicker(round.d20, [20, 20], flickerMs, [round.n]);
  const dmgDice = round.dmg?.dice ?? [];
  const dmgShown = useFlicker(dmgDice.map((d) => d.value), dmgDice.map((d) => d.sides), flickerMs, [round.dmg]);
  const done = useCallback(() => setTumbling(false), []);

  useEscape(onClose);
  useBack(onClose);

  if (tumbling) {
    const dice = isD20 ? round.d20.slice(0, mode === 'normal' ? 1 : 2).map((v) => ({ sides: 20, value: v })) : [...dmgDice, ...extras.flatMap((e) => e.roll.dice)].map((d) => ({ sides: d.sides, value: d.value }));
    if (dice.length) return <Tumble dice={dice} onDone={done} />;
  }

  const kept = test ? (mode === 'normal' ? 0 : round.d20.indexOf(test.kept)) : -1;
  return (
    <div className="roll-backdrop" onClick={onClose}>
      <div className="roll-card" role="dialog" aria-label={`${req.label} roll`} onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <div className="row">
          <b className="roll-title grow">{req.label}</b>
          {isD20 && <span className="muted small">{signed(req.bonus ?? 0)}{req.kind === 'attack' ? ' to hit' : ''}</span>}
          {!isD20 && <span className="muted small">{crit ? critText(dmgExpr, critRule) : dmgExpr} {req.damageType}</span>}
        </div>
        {req.notes?.map((n) => <div key={n} className="roll-note good">{n}</div>)}
        {effects.notes.map((n) => <div key={n.text} className={n.effect === 'adv' ? 'roll-note good' : 'roll-note'}>{n.text}{n.effect === 'adv' || n.effect === 'dis' ? ' (set for you)' : ''}</div>)}

        {test && (
          <>
            <div className="roll-dice">
              {(mode === 'normal' ? [0] : [0, 1]).map((i) => (
                <Die key={i} sides={20} value={d20Shown[i]} spin={flickerMs > 0}
                  tone={mode !== 'normal' && i !== kept ? 'dim' : test.kept === 20 && i === kept ? 'gold' : test.kept === 1 && i === kept ? 'rose' : 'teal'} />
              ))}
            </div>
            {mode !== 'normal' && <p className="muted small center-text">{MODE_NAME[mode]}: {round.d20.join(' and ')}, the {mode === 'adv' ? 'higher' : 'lower'} counts</p>}
            {test.kept === 20 && <p className="crit-text">Natural 20{req.kind === 'attack' ? ' · critical hit' : ''}</p>}
            {test.kept === 1 && <p className="fumble-text">Natural 1{req.kind === 'attack' ? ' · miss' : ''}</p>}
            <div className="roll-sum"><span>{test.kept} {bonus < 0 ? '−' : '+'} {Math.abs(bonus)} =</span><b className={test.kept === 20 ? 'gold' : ''}>{test.total}</b></div>
            <div className="seg" role="radiogroup" aria-label="Advantage">
              {(['normal', 'adv', 'dis'] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => pickMode(m)}>{MODE_NAME[m]}</button>)}
            </div>
          </>
        )}

        {offered.length > 0 && (
          <div className="roll-opts">
            <small className="muted">{isD20 && !round.dmg ? 'Tick what applies' : 'Tick what applies to this hit'}</small>
            <div className="row wrap filter-chips">
              {offered.map((o) => (
                <button key={o.id} type="button" className={isOn(o) ? 'chip on' : 'chip'} aria-pressed={isOn(o)} disabled={!isOn(o) && !o.group && !canPay(c, o)} onClick={() => tick(o)}>{o.label}{o.source !== req.label && <small> ({o.source})</small>}</button>
              ))}
            </div>
          </div>
        )}

        {round.dmg && (
          <div className={isD20 ? 'roll-dmg card' : 'roll-dmg'}>
            {isD20 && <div className="row"><b className="grow">Damage · {crit ? critText(dmgExpr, critRule) : dmgExpr} {req.damageType}</b>{crit && <span className="tag gold">{critRule === 'max' ? '+ maximum' : 'dice doubled'}</span>}</div>}
            <div className="row wrap dmg-dice">
              {round.dmg.max && <><span className="crit-max">{round.dmg.max}<small> max</small></span><span className="muted">+</span></>}
              {dmgDice.map((d, i) => empMax > 0
                ? <button key={i} type="button" className={`die-pick${emp.sel.includes(i) ? ' on' : ''}${emp.done.includes(i) ? ' redone' : ''}`} disabled={!empOpen} aria-pressed={emp.sel.includes(i)} aria-label={`Die ${i + 1}: ${d.value}`} onClick={() => pickDie(i)}>
                    <Die sides={d.sides} value={dmgShown[i] ?? d.value} size={isD20 ? 40 : 48} spin={flickerMs > 0} tone={emp.done.includes(i) ? 'gold' : emp.sel.includes(i) ? 'rose' : 'teal'} />
                  </button>
                : <Die key={i} sides={d.sides} value={dmgShown[i] ?? d.value} size={isD20 ? 40 : 56} spin={flickerMs > 0} />)}
              {dmgFlat !== 0 && <span className="muted">{dmgFlat < 0 ? '−' : '+'} {Math.abs(dmgFlat)}</span>}
              {extras.map(({ o, roll }) => (
                <span key={o.id} className="dmg-extra"><span className="muted">+</span>{roll.max && <><span className="crit-max">{roll.max}<small> max</small></span><span className="muted">+</span></>}{roll.dice.map((d, i) => <Die key={i} sides={d.sides} value={d.value} size={isD20 ? 34 : 44} tone="rose" />)}<span>{roll.dice.length > 1 || roll.flat || roll.max ? `${roll.total} ` : ''}{o.type}</span></span>
              ))}
              <span className="muted">=</span><b className="dmg-total">{dmgTotal}</b>
            </div>
          </div>
        )}

        {round.dmg && empMax > 0 && (
          <div className="row emp-row">
            <span className="grow muted small">{empOpen ? `Empowered: tap up to ${empMax} dice to reroll (low ones first).` : `Empowered: rerolled ${emp.done.length} di${emp.done.length === 1 ? 'e' : 'ce'} (gold).`}</span>
            {empOpen && <button type="button" className="primary" disabled={!emp.sel.length} onClick={empower}>Reroll {emp.sel.length || ''}</button>}
          </div>
        )}
        {test && req.seeking && !sought && seekFor !== null && (
          <div className="row emp-row">
            <span className="grow muted small">Missed? Seeking Spell rerolls the d20.</span>
            <button type="button" className="ghost accent" onClick={seek}>Seeking · {seekFor ? '1 pt' : 'free'}</button>
          </div>
        )}
        <div className="row roll-btns">
          <button type="button" className="grow" onClick={onClose}>Close</button>
          {isD20 && <button type="button" className="primary grow2" onClick={again}>Roll again</button>}
          {round.dmg && <button type="button" className={isD20 ? 'grow2' : 'primary grow2'} onClick={isD20 ? rollDamageAgain : again}>{isD20 ? 'Damage again' : 'Roll again'}</button>}
        </div>
      </div>
    </div>
  );
}

// ---------- the d20 drawer: any dice + roll log ----------

const SIDES = [4, 6, 8, 10, 12, 20, 100];

function DiceDrawer({ c, edit, onClose }: { c: Character; edit: Edit; onClose: () => void }) {
  const [look] = useDiceLook();
  const [sides, setSides] = useState(20);
  const [count, setCount] = useState(1);
  const [mod, setMod] = useState(0);
  const [result, setResult] = useState<{ roll: DiceRoll; label: string; n: number } | null>(null);
  const [tumbling, setTumbling] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const expr = `${count}d${sides}${mod ? (mod > 0 ? `+${mod}` : `${mod}`) : ''}`;
  const roll = () => {
    const r = rollDice(expr);
    setResult({ roll: r, label: expr, n: (result?.n ?? 0) + 1 });
    log(edit, { label: expr, total: r.total, detail: diceDetail(r) });
    if (look === '3d') setTumbling(true);
  };
  const shown = useFlicker((result?.roll.dice ?? []).map((d) => d.value), (result?.roll.dice ?? []).map((d) => d.sides), look === 'simple' ? 450 : 0, [result?.n]);
  const done = useCallback(() => setTumbling(false), []);
  const entries = c.rollLog ?? [];
  useEscape(onClose);
  useBack(onClose);
  useEffect(() => { if (!confirmClear) return; const t = window.setTimeout(() => setConfirmClear(false), 4000); return () => window.clearTimeout(t); }, [confirmClear]);

  return (
    <div className="roll-backdrop" onClick={onClose}>
      {tumbling && result && <Tumble dice={result.roll.dice} onDone={done} />}
      <div className="roll-card drawer" role="dialog" aria-label="Dice" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <div className="row"><b className="roll-title grow">Dice</b><button type="button" className="ghost" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="dice-grid">
          {SIDES.map((s) => <button key={s} type="button" className={sides === s ? 'on' : ''} aria-pressed={sides === s} onClick={() => setSides(s)}>d{s}</button>)}
        </div>
        <div className="dice-line">
          <span className="stepper-mini"><button type="button" aria-label="Fewer dice" onClick={() => setCount((n) => Math.max(1, n - 1))}>−</button><b>{count}</b><button type="button" aria-label="More dice" onClick={() => setCount((n) => Math.min(40, n + 1))}>+</button></span>
          <b className="grow dice-expr">d{sides}</b>
          <small className="muted">mod</small><span className="stepper-mini"><button type="button" aria-label="Lower modifier" onClick={() => setMod((m) => Math.max(-20, m - 1))}>−</button><b>{signed(mod)}</b><button type="button" aria-label="Higher modifier" onClick={() => setMod((m) => Math.min(20, m + 1))}>+</button></span>
          <button type="button" className="primary" onClick={roll}>Roll {expr}</button>
        </div>
        {result && !tumbling && (
          <div className="row wrap dmg-dice drawer-result">
            {result.roll.dice.slice(0, 24).map((d, i) => <Die key={i} sides={d.sides} value={shown[i] ?? d.value} size={result.roll.dice.length > 8 ? 34 : 44} spin={look === 'simple'} />)}
            {result.roll.dice.length > 24 && <span className="muted">…</span>}
            {result.roll.flat !== 0 && <span className="muted">{result.roll.flat < 0 ? '−' : '+'} {Math.abs(result.roll.flat)}</span>}
            <span className="muted">=</span><b className="dmg-total">{result.roll.total}</b>
          </div>
        )}
        <div className="row log-head">
          <b className="grow">Roll log</b>
          <span className="muted small">{entries.length > 0 && `Last ${entries.length === 1 ? 'roll' : `${entries.length} rolls`}`}</span>
          {entries.length > 0 && (confirmClear
            ? <button type="button" className="danger small" onClick={() => { edit((d) => { d.rollLog = []; }); setConfirmClear(false); }}>Clear all?</button>
            : <button type="button" className="ghost small" onClick={() => setConfirmClear(true)}>Clear</button>)}
        </div>
        {entries.length === 0 && <p className="hint">Rolls from the sheet and from here show up in this list.</p>}
        <ul className="roll-log">
          {entries.map((e) => (
            <li key={e.id}>
              <b className={e.crit ? 'gold' : e.fumble ? 'rose' : ''}>{e.total}</b>
              <span className="grow">{e.label}<small>{e.detail}</small></span>
              <small className="muted">{ago(e.at)}</small>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** The gold d20 button on the sheet that opens the drawer. */
export function DiceFab() {
  const { openDrawer } = useDice();
  return (
    <button type="button" className="dice-fab" onClick={openDrawer} aria-label="Dice and roll log">
      <svg viewBox="0 0 100 100" width="32" height="32" aria-hidden><polygon points="50,4 93,28 93,72 50,96 7,72 7,28" /><polygon points="50,24 76,66 24,66" /></svg>
    </button>
  );
}

/** A button that rolls on tap and (optionally) shows more on a long press. */
export function RollButton(props: { onTap: () => void; onLong?: (el: HTMLElement) => void; className?: string; label?: string; expanded?: boolean; children: React.ReactNode }) {
  const press = usePress(props.onTap, props.onLong);
  return (
    <button type="button" className={`rollable ${props.className ?? ''}`} aria-expanded={props.expanded} title={props.onLong ? 'Tap to roll · hold for details' : 'Tap to roll'} {...press}>
      {props.label && <span className="sr-only">{props.label}: </span>}
      {props.children}
    </button>
  );
}
