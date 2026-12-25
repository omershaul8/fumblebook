import { useState } from 'react';
import { newId } from '../../lib/character';
import { SRD } from '../../lib/srd';
import { attunedCount, carriedWeight, carryingCapacity, fitHp, MAX_ATTUNED } from '../../lib/rules';
import { addItem, addSrdItem, canEquip, syncItemAttack, toggleStudy, updateItem } from '../../lib/items';
import { AddItemSheet } from '../AddItem';
import { ExchangeSheet, PaySheet } from '../Money';
import { gpText, valueCp } from '../../lib/coins';
import { ItemForm } from '../ItemForm';
import { ItemCard } from '../ItemCard';
import { Check, NumInput, Section } from '../fields';
import type { TabProps } from '../types';
import type { Character, Item } from '../../lib/types';

/** Only one suit of armor and one shield can be worn at a time. */
export function setEquipped(d: Character, index: number, v: boolean) {
  const it = d.items[index];
  const kind = it.armor && (it.armor.category === 'Shield' ? 'shield' : 'armor');
  if (v && kind) d.items.forEach((x) => { if (x.armor && (x.armor.category === 'Shield' ? 'shield' : 'armor') === kind) x.equipped = false; });
  it.equipped = v;
  d.hp = fitHp(d).hp;
}

export function InventoryTab({ c, edit, replace }: TabProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [money, setMoney] = useState<'pay' | 'receive' | 'exchange' | null>(null);
  /** The item in the full form: a new custom item, or one being changed. */
  const [form, setForm] = useState<{ item: Item; isNew: boolean } | null>(null);
  const weight = carriedWeight(c);
  const cap = carryingCapacity(c);
  const attuned = attunedCount(c);
  const openIndex = c.items.findIndex((i) => i.id === openId);
  return (
    <>
      <Section title="Coins" actions={
        <span className="row money-actions">
          <button type="button" className="danger small-btn" onClick={() => setMoney('pay')}>− Pay</button>
          <button type="button" className="add small-btn" onClick={() => setMoney('receive')}>+ Get</button>
          <button type="button" className="ghost small-btn" onClick={() => setMoney('exchange')} aria-label="Exchange coins">⇄</button>
        </span>
      }>
        <div className="row wrap coins">
          {(['cp', 'sp', 'ep', 'gp', 'pp'] as const).map((k) => (
            <label key={k} className={`stat coin-tile ${k}${digits(c.coins[k])}`}><span>{k}</span><NumInput value={c.coins[k]} min={0} label={k} onChange={(v) => edit((d) => { d.coins[k] = v; })} /></label>
          ))}
        </div>
        <p className="hint">Worth <b className="gold-total">{gpText(valueCp(c.coins))}</b> in total</p>
      </Section>
      {(money === 'pay' || money === 'receive') && (
        <PaySheet purse={c.coins} start={money} onClose={() => setMoney(null)} onDone={(coins) => { edit((d) => { d.coins = coins; }); setMoney(null); }} />
      )}
      {money === 'exchange' && (
        <ExchangeSheet purse={c.coins} onClose={() => setMoney(null)} onDone={(coins) => { edit((d) => { d.coins = coins; }); setMoney(null); }} />
      )}
      <Section title="Items" actions={<button type="button" className="add" onClick={() => setAdding(true)}>+ Item</button>}>
        <div className={`att-slots${attuned > MAX_ATTUNED ? ' over' : ''}`} aria-label={`Attuned to ${attuned} of ${MAX_ATTUNED} items`}>
          <span>Bound to <b>{attuned}</b> of <b>{MAX_ATTUNED}</b> relics</span>
          <span className="att-boxes" aria-hidden>{Array.from({ length: Math.max(MAX_ATTUNED, attuned) }, (_, k) => <i key={k} className={k < attuned ? 'on' : ''}>{k < attuned ? '✦' : ''}</i>)}</span>
          <span className="att-left">— {bondsLeft(MAX_ATTUNED - attuned)}</span>
        </div>
        <p className={weight > cap ? 'warn' : 'hint'}>Carrying {weight} / {cap} lb · Tap an item for its card.</p>
        {c.items.length === 0 && <p className="hint">No items yet.</p>}
        {c.items.map((it, i) => (
          <div key={it.id} className={crowded(it) ? 'row item crowded' : 'row item'}>
            <button type="button" className="item-name grow" onClick={() => setOpenId(it.id)}>
              {it.name}{it.magicBonus ? ` +${it.magicBonus}` : ''}{it.qty !== 1 && <span className="muted"> ×{it.qty}</span>}
            </button>
            <span className="item-tags">
            {it.charges && <span className="tag">{it.charges.max - it.charges.used}/{it.charges.max} ch</span>}
            {it.rarity && it.rarity !== 'mundane' && <span className={`tag rarity-${it.rarity.replace(' ', '-')}`}>{it.rarity}</span>}
            {it.armor && <span className="tag">{it.armor.category === 'Shield' ? `+${it.armor.base} AC` : `AC ${it.armor.base}`}</span>}
            {it.attuned && <span className="att-mark">attuned</span>}
            </span>
            {canEquip(it) ? <Check label="Equipped" hideLabel checked={it.equipped} onChange={(v) => edit((d) => setEquipped(d, i, v))} /> : <span className="equip-gap" aria-hidden />}
          </div>
        ))}
        <p className="hint">The box marks a weapon, armor or worn item as equipped.</p>
      </Section>
      {openIndex >= 0 && (
        <ItemCard
          c={c}
          item={c.items[openIndex]}
          attunedFull={attuned >= MAX_ATTUNED}
          onChange={(fn) => edit((d) => { fn(d.items[openIndex]); d.attacks = syncItemAttack(d, d.items[openIndex].id).attacks; d.hp = fitHp(d).hp; })}
          onStudy={() => { const it = c.items[openIndex], g = SRD[c.edition].gear.find((x) => x.id === it.srdId); if (g?.magic?.study) replace(toggleStudy(c, it, g.magic.study, g.desc)); }}
          onEquip={(v) => edit((d) => setEquipped(d, openIndex, v))}
          onDelete={() => { edit((d) => { const [gone] = d.items.splice(openIndex, 1); d.attacks = syncItemAttack(d, gone.id).attacks; d.hp = fitHp(d).hp; }); setOpenId(null); }}
          onClose={() => setOpenId(null)}
          onEdit={() => setForm({ item: c.items[openIndex], isNew: false })}
        />
      )}
      {adding && (
        <AddItemSheet
          c={c}
          onPick={(srdId, pick, qty) => replace(addSrdItem(c, SRD[c.edition], srdId, qty, pick))}
          onCustom={() => { setAdding(false); setForm({ item: { id: newId(), name: '', qty: 1, weight: 0, equipped: false, attuned: false, kind: 'gear', rarity: 'mundane' }, isNew: true }); }}
          onClose={() => setAdding(false)}
        />
      )}
      {form && (
        <ItemForm
          c={c}
          initial={form.item}
          isNew={form.isNew}
          onClose={() => setForm(null)}
          onSave={(it) => {
            replace(form.isNew ? addItem(c, it) : updateItem(c, it));
            setForm(null);
            if (form.isNew) setOpenId(it.id);
          }}
        />
      )}
    </>
  );
}

/** Big sums get smaller figures so every digit shows. */
const digits = (n: number) => (n > 999999 ? ' d7' : n > 9999 ? ' d5' : '');

/** Three or more marks go on a line under the name, so the name isn't squeezed into a narrow column. */
const crowded = (it: Item) => [it.charges, it.rarity && it.rarity !== 'mundane', it.armor, it.attuned].filter(Boolean).length > 2;

/** "one bond left" and so on, for the attunement line. */
function bondsLeft(n: number): string {
  if (n < 0) return 'too many bonds!';
  return `${['no', 'one', 'two', 'three'][n] ?? n} bond${n === 1 ? '' : 's'} left`;
}
