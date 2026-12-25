import { useEffect, useState } from 'react';
import { addItem, hasNoAmount, kindHas, modTargets } from '../lib/items';
import { attackDamage, attackToHit, MASTERIES_2024, signed } from '../lib/rules';
import { DAMAGE_TYPES, ITEM_KINDS, RARITIES, RECHARGE_AMOUNTS, RECHARGE_TIMES, WEAPON_PROPERTIES, type ArmorInfo, type CoinUnit, type Item, type ItemKind, type ItemModifier, type OnHit, type RechargeTime, type WeaponInfo } from '../lib/types';
import type { Character } from '../lib/types';
import { parseDice } from '../lib/dice';
import { NumInput } from './fields';
import { useBack } from './back';

const KIND_LABEL: Record<ItemKind, string> = {
  weapon: 'Weapon', armor: 'Armor', shield: 'Shield', gear: 'Gear', tool: 'Tool', ammunition: 'Ammo', potion: 'Potion', scroll: 'Scroll',
  ring: 'Ring', rod: 'Rod', staff: 'Staff', wand: 'Wand', wondrous: 'Wondrous', other: 'Other',
};
const COINS: CoinUnit[] = ['cp', 'sp', 'ep', 'gp', 'pp'];
const isDice = (s: string) => { const e = parseDice(s); return e.terms.length > 0 || e.flat > 0; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const BONUS_RANGE = Array.from({ length: 19 }, (_, i) => 9 - i); // +9 … -9
const HIT_KINDS: ItemKind[] = ['weapon', 'ammunition', 'ring', 'wondrous', 'other'];
const HIT_MODES = { always: 'Every hit', nat20: 'Natural 20', ask: 'If ticked', switch: 'Switch' } as const;
type HitMode = keyof typeof HIT_MODES;
const hitMode = (o: OnHit): HitMode => o.auto ?? (o.lasting ? 'switch' : 'ask');
const SCORE_RANGE = Array.from({ length: 30 }, (_, i) => 30 - i);

export function Toggle(props: { checked: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={props.checked} className="toggle-row" onClick={() => props.onChange(!props.checked)}>
      <span className={props.checked ? 'toggle on' : 'toggle'} /><span>{props.label}</span>
    </button>
  );
}

export const newWeapon = (): WeaponInfo => ({ category: 'Simple', ranged: false, damage: '1d6', damageType: 'slashing', versatile: '', range: '5 ft', properties: [], mastery: '' });
const newArmor = (shield: boolean): ArmorInfo => (shield ? { category: 'Shield', base: 2, dex: false, maxDex: null } : { category: 'Light', base: 11, dex: true, maxDex: null });

/** Switching type adds or drops the parts that only fit some types. */
export function withKind(it: Item, kind: ItemKind): Item {
  const next: Item = { ...it, kind };
  if (kind === 'weapon') next.weapon = it.weapon ?? newWeapon(); else delete next.weapon;
  if (kind === 'armor') next.armor = it.armor && it.armor.category !== 'Shield' ? it.armor : newArmor(false);
  else if (kind === 'shield') next.armor = it.armor?.category === 'Shield' ? it.armor : newArmor(true);
  else delete next.armor;
  return next;
}

function Seg<T extends string>(props: { value: T; options: readonly T[]; labels?: Record<string, string>; onChange: (v: T) => void; disabled?: boolean; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={props.value === o} className={props.value === o ? 'on' : ''} disabled={props.disabled && props.value !== o} onClick={() => props.onChange(o)}>
          {props.labels?.[o] ?? o}
        </button>
      ))}
    </div>
  );
}

function Field(props: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={`field ${props.className ?? ''}`}><span>{props.label}</span>{props.children}</label>;
}

/**
 * Full form for a new custom item, or for changing an item already in the bag.
 * Items from the rules keep their rules stats (type, weapon and armor numbers); the magic side can still be set.
 */
export function ItemForm(props: { c: Character; initial: Item; isNew: boolean; onSave: (it: Item) => void; onClose: () => void }) {
  const { c, onClose } = props;
  const [it, setIt] = useState<Item>(props.initial);
  const fromRules = !!it.srdId;
  const set = (patch: Partial<Item>) => setIt((x) => ({ ...x, ...patch }));
  const setW = (patch: Partial<WeaponInfo>) => setIt((x) => ({ ...x, weapon: { ...x.weapon!, ...patch } }));
  const setA = (patch: Partial<ArmorInfo>) => setIt((x) => ({ ...x, armor: { ...x.armor!, ...patch } }));
  const setMod = (i: number, patch: Partial<ItemModifier>) => setIt((x) => ({ ...x, modifiers: x.modifiers!.map((m, k) => (k === i ? { ...m, ...patch } : m)) }));
  const setHit = (i: number, patch: Partial<OnHit>) => setIt((x) => ({ ...x, onHit: x.onHit!.map((o, k) => (k === i ? { ...o, ...patch } : o)) }));
  const has = kindHas(it.kind);
  const w = it.weapon;
  const a = it.armor;

  useBack(onClose);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  // What the weapon will look like on the Combat tab.
  let preview: { name: string; toHit: string; dmg: string } | null = null;
  if (w) {
    const probe = addItem({ ...c, items: [], attacks: [] }, { ...it, id: 'probe' });
    const atk = probe.attacks[0];
    if (atk) preview = { name: atk.name, toHit: signed(attackToHit(probe, atk.id)), dmg: `${attackDamage(probe, atk.id)} ${atk.damageType}` };
  }

  const name = it.name.trim();
  return (
    <div className="overlay form-overlay">
      <div className="item-form" role="dialog" aria-modal="true" aria-label={props.isNew ? 'New item' : `Edit ${it.name}`}>
        <header className="form-top row">
          <button type="button" className="mini" onClick={onClose} aria-label="Back">‹</button>
          <h3 className="grow sheet-title">{props.isNew ? 'New item' : 'Edit item'}</h3>
          <span className={fromRules ? 'tag' : 'tag purple'}>{fromRules ? 'From the rules' : 'Custom'}</span>
        </header>
        <div className="form-body">
          <div className="grid2 name-row">
            <Field label="Name"><input className="text" value={it.name} placeholder="Item name" onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="Qty"><NumInput value={it.qty} min={0} label="Quantity" onChange={(v) => set({ qty: v })} /></Field>
          </div>

          <h4>Type</h4>
          {fromRules
            ? <p className="hint">{KIND_LABEL[it.kind ?? 'gear']} · stats come from the rules.</p>
            : <div className="row wrap filter-chips">{ITEM_KINDS.map((k) => (
              <button key={k} type="button" className={it.kind === k ? 'chip on' : 'chip'} onClick={() => setIt((x) => withKind(x, k))}>{KIND_LABEL[k]}</button>
            ))}</div>}

          {has.weapon && w && (
            <fieldset disabled={fromRules} className="form-sec">
              <h4>Weapon</h4>
              <div className="grid2">
                <Seg label="Category" value={w.category} options={['Simple', 'Martial'] as const} onChange={(v) => setW({ category: v })} />
                <Seg label="Melee or ranged" value={w.ranged ? 'Ranged' : 'Melee'} options={['Melee', 'Ranged'] as const} onChange={(v) => setW({ ranged: v === 'Ranged', range: v === 'Ranged' && w.range === '5 ft' ? '80/320 ft' : w.range })} />
              </div>
              <div className="grid3">
                <Field label="Damage"><input className="text" value={w.damage} placeholder="1d8" onChange={(e) => setW({ damage: e.target.value })} /></Field>
                <Field label="Type">
                  <select value={w.damageType.toLowerCase()} onChange={(e) => setW({ damageType: e.target.value })}>
                    {DAMAGE_TYPES.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </Field>
                <Field label="Two-handed"><input className="text" value={w.versatile} placeholder="—" disabled={fromRules || !w.properties.includes('Versatile')} onChange={(e) => setW({ versatile: e.target.value })} /></Field>
              </div>
              <div className="row wrap filter-chips">
                {WEAPON_PROPERTIES.map((p) => {
                  const on = w.properties.includes(p);
                  return <button key={p} type="button" className={on ? 'chip on' : 'chip'} aria-pressed={on}
                    onClick={() => setW({ properties: on ? w.properties.filter((x) => x !== p) : [...w.properties, p], ...(p === 'Versatile' && on ? { versatile: '' } : {}) })}>{p}</button>;
                })}
              </div>
              <div className="grid2">
                <Field label="Range"><input className="text" value={w.range} placeholder="5 ft or 80/320 ft" onChange={(e) => setW({ range: e.target.value })} /></Field>
                {c.edition === '2024' && (
                  <Field label="Mastery (2024)">
                    <select value={w.mastery} onChange={(e) => setW({ mastery: e.target.value })}>
                      <option value="">None</option>
                      {MASTERIES_2024.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </Field>
                )}
              </div>
            </fieldset>
          )}

          {has.armor && a && (
            <fieldset disabled={fromRules} className="form-sec">
              <h4>{a.category === 'Shield' ? 'Shield' : 'Armor'}</h4>
              {a.category !== 'Shield' && (
                <Seg label="Armor weight" value={a.category} options={['Light', 'Medium', 'Heavy'] as const}
                  onChange={(v) => setA({ category: v, dex: v !== 'Heavy', maxDex: v === 'Medium' ? 2 : null })} />
              )}
              <div className="grid3">
                <Field label={a.category === 'Shield' ? 'AC bonus' : 'Base AC'}><NumInput value={a.base} min={0} max={30} label="Base AC" onChange={(v) => setA({ base: v })} /></Field>
                {a.category === 'Medium' && <Field label="Max DEX"><NumInput value={a.maxDex ?? 2} min={0} max={10} label="Max DEX" onChange={(v) => setA({ maxDex: v })} /></Field>}
                {a.category === 'Heavy' && <Field label="Str needed"><NumInput value={a.strMin ?? 0} min={0} max={30} label="Strength needed" onChange={(v) => setA({ strMin: v || undefined })} /></Field>}
              </div>
              {a.category !== 'Shield' && (
                <Toggle checked={!!a.stealthDis} label="Stealth disadvantage" onChange={(v) => setA({ stealthDis: v })} />
              )}
              <p className="hint">Counts toward AC when equipped.</p>
            </fieldset>
          )}

          <div className="form-sec">
            <h4>Magic</h4>
            <Field label="Rarity">
              <select value={it.rarity ?? 'mundane'} onChange={(e) => set({ rarity: e.target.value as Item['rarity'] })}>
                {RARITIES.map((r) => <option key={r} value={r}>{r === 'mundane' ? 'Mundane (not magic)' : cap(r)}</option>)}
              </select>
            </Field>
            <div className="row attune-row">
              <Toggle checked={!!it.requiresAttunement} label="Needs attunement" onChange={(v) => set({ requiresAttunement: v, ...(v ? {} : { attunementNote: undefined }) })} />
              {it.requiresAttunement && <input className="text grow" placeholder="by anyone" aria-label="Who can attune" value={it.attunementNote ?? ''} onChange={(e) => set({ attunementNote: e.target.value })} />}
            </div>
            {(has.weapon || has.armor) && (
              <Field label={has.weapon ? 'Bonus to attack and damage rolls' : 'Bonus to AC'}>
                <select value={it.magicBonus ?? 0} onChange={(e) => set({ magicBonus: Number(e.target.value) || undefined })}>
                  {BONUS_RANGE.map((n) => <option key={n} value={n}>{n === 0 ? 'None' : signed(n)}</option>)}
                </select>
              </Field>
            )}
            {has.charges && (
              <div className="grid3">
                <Field label="Charges">
                  <select value={it.charges?.max ?? 0} onChange={(e) => {
                    const v = Number(e.target.value);
                    set({ charges: v ? { max: v, used: Math.min(v, it.charges?.used ?? 0), regain: it.charges?.regain ?? 'all', when: it.charges?.when ?? 'dawn' } : null });
                  }}>
                    {Array.from({ length: 51 }, (_, n) => <option key={n} value={n}>{n === 0 ? 'None' : n}</option>)}
                  </select>
                </Field>
                <Field label="Regains">
                  <select disabled={!it.charges} value={it.charges?.regain ?? 'all'} onChange={(e) => set({ charges: { ...it.charges!, regain: e.target.value } })}>
                    {RECHARGE_AMOUNTS.map((r) => <option key={r} value={r}>{r === 'all' ? 'All' : r}</option>)}
                  </select>
                </Field>
                <Field label="At">
                  <select disabled={!it.charges} value={it.charges?.when ?? 'dawn'} onChange={(e) => set({ charges: { ...it.charges!, when: e.target.value as RechargeTime } })}>
                    {RECHARGE_TIMES.map((t) => <option key={t} value={t}>{cap(t)}</option>)}
                  </select>
                </Field>
              </div>
            )}
          </div>

          <div className="form-sec">
            <h4>Bonuses to your character</h4>
            <p className="hint">Count while the item is equipped{it.requiresAttunement ? ' and you are attuned' : ''}.</p>
            {(it.modifiers ?? []).map((m, i) => (
              <div key={i} className="mod-row">
                <select aria-label="What it changes" value={m.target} onChange={(e) => setMod(i, { target: e.target.value, max: undefined, if: undefined, weapons: undefined, set: e.target.value.startsWith('score:') ? m.set : undefined, ...(hasNoAmount(e.target.value) ? { amount: 0 } : m.amount === 0 ? { amount: 1 } : {}) })}>
                  {modTargets().map((g) => (
                    <optgroup key={g.group} label={g.group}>{g.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>
                  ))}
                </select>
                {m.target.startsWith('score:') && (
                  <select aria-label="Add or set" value={m.set ? 'set' : 'add'} onChange={(e) => setMod(i, e.target.value === 'set' ? { set: true, amount: 19 } : { set: undefined, amount: 2 })}>
                    <option value="add">Add</option><option value="set">Set to</option>
                  </select>
                )}
                {!hasNoAmount(m.target) && <select aria-label="Amount" value={m.amount} onChange={(e) => setMod(i, { amount: Number(e.target.value) })}>
                  {(m.set ? SCORE_RANGE : BONUS_RANGE.filter((n) => n !== 0)).map((n) => <option key={n} value={n}>{m.set ? n : signed(n)}</option>)}
                </select>}
                <button type="button" className="mini" aria-label="Remove bonus" onClick={() => set({ modifiers: it.modifiers!.filter((_, k) => k !== i) })}>×</button>
                {!m.set && <input className="text mod-when" aria-label="Only when" placeholder="only when… (empty = always)" value={m.when ?? ''} onChange={(e) => setMod(i, { when: e.target.value || undefined })} />}
              </div>
            ))}
            <button type="button" className="add" onClick={() => set({ modifiers: [...(it.modifiers ?? []), { target: 'ac', amount: 1 }] })}>+ Bonus</button>
          </div>

          {(HIT_KINDS.includes(it.kind ?? 'gear') || it.onHit?.length) ? (
            <div className="form-sec">
              <h4>Extra damage on a hit</h4>
              <p className="hint">{it.kind === 'weapon' ? 'Rolled with this weapon’s damage.' : it.kind === 'ammunition' ? 'Offered when you attack with a weapon that shoots it. One piece is used.' : 'Counts for any weapon while the item is equipped.'}</p>
              {(it.onHit ?? []).map((o, i) => (
                <div key={i} className="hit-row">
                  <div className="grid3">
                    <Field label="Dice"><input className="text" value={o.dice ?? ''} placeholder="2d6" onChange={(e) => setHit(i, { dice: e.target.value.trim() || undefined })} /></Field>
                    <Field label="Type">
                      <select value={o.type ?? ''} onChange={(e) => setHit(i, { type: e.target.value || undefined })}>
                        <option value="">As the weapon</option>
                        {DAMAGE_TYPES.map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </Field>
                    <Field label="Counts">
                      <select value={hitMode(o)} onChange={(e) => { const v = e.target.value as HitMode; setHit(i, { auto: v === 'always' || v === 'nat20' ? v : undefined, lasting: v === 'switch' || undefined, ask: undefined }); }}>
                        {Object.entries(HIT_MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </Field>
                  </div>
                  <div className="row">
                    <input className="text grow" aria-label="When it counts" placeholder="against a dragon (optional)" value={o.when ?? ''} onChange={(e) => setHit(i, { when: e.target.value || undefined })} />
                    <button type="button" className="mini" aria-label="Remove extra damage" onClick={() => setIt((x) => { const left = x.onHit!.filter((_, k) => k !== i); return { ...x, onHit: left.length ? left : undefined }; })}>×</button>
                  </div>
                  {it.charges && (
                    <Field label="Charges it costs"><NumInput value={o.charges ?? 0} min={0} max={it.charges.max} label="Charges it costs" onChange={(v) => setHit(i, { charges: v || undefined })} /></Field>
                  )}
                  {o.dice && !isDice(o.dice) && <p className="hint warn">Write dice like 2d6 or 1d8 + 1.</p>}
                </div>
              ))}
              <button type="button" className="add" onClick={() => set({ onHit: [...(it.onHit ?? []), { dice: '1d6', type: 'fire', auto: 'always' }] })}>+ Extra damage</button>
            </div>
          ) : null}

          <div className="form-sec">
            <h4>Every item</h4>
            <div className="grid3">
              <Field label="Weight (lb)"><NumInput value={it.weight} min={0} label="Weight" onChange={(v) => set({ weight: v })} /></Field>
              <Field label="Cost"><NumInput value={it.cost?.amount ?? 0} min={0} label="Cost" onChange={(v) => set({ cost: v ? { amount: v, unit: it.cost?.unit ?? 'gp' } : null })} /></Field>
              <Field label="Coin">
                <select value={it.cost?.unit ?? 'gp'} onChange={(e) => set({ cost: { amount: it.cost?.amount ?? 0, unit: e.target.value as CoinUnit } })}>
                  {COINS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </Field>
            </div>
            <label className="area"><span>Description</span>
              <textarea rows={3} placeholder="What it does, in your words or from the book" value={it.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
            </label>
          </div>

          {preview && (
            <div className="attack-preview">
              <small>{props.isNew ? 'Adds to Combat' : 'On the Combat tab'}</small>
              <div className="row"><span className="grow">{preview.name}</span><b>{preview.toHit}</b><span className="muted">{preview.dmg}</span></div>
            </div>
          )}
        </div>
        <footer className="form-foot">
          <button type="button" className="primary big-cta wide" disabled={!name} onClick={() => props.onSave({ ...it, name })}>
            {props.isNew ? 'Add to bag' : 'Save'}
          </button>
        </footer>
      </div>
    </div>
  );
}
