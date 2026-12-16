import { useState } from 'react';
import { newId } from '../../lib/character';
import { attunedCount, carriedWeight, carryingCapacity, MAX_ATTUNED } from '../../lib/rules';
import { syncItemAttack } from '../../lib/items';
import { ItemCard } from '../ItemCard';
import { Check, NumInput, Section } from '../fields';
import type { TabProps } from '../types';
import type { Character } from '../../lib/types';

/** Only one suit of armor and one shield can be worn at a time. */
export function setEquipped(d: Character, index: number, v: boolean) {
  const it = d.items[index];
  const kind = it.armor && (it.armor.category === 'Shield' ? 'shield' : 'armor');
  if (v && kind) d.items.forEach((x) => { if (x.armor && (x.armor.category === 'Shield' ? 'shield' : 'armor') === kind) x.equipped = false; });
  it.equipped = v;
}

export function InventoryTab({ c, edit }: TabProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const weight = carriedWeight(c);
  const cap = carryingCapacity(c);
  const attuned = attunedCount(c);
  const openIndex = c.items.findIndex((i) => i.id === openId);
  return (
    <>
      <Section title="Coins">
        <div className="row wrap coins">
          {(['cp', 'sp', 'ep', 'gp', 'pp'] as const).map((k) => (
            <label key={k} className="stat"><span>{k}</span><NumInput value={c.coins[k]} min={0} label={k} onChange={(v) => edit((d) => { d.coins[k] = v; })} /></label>
          ))}
        </div>
      </Section>
      <Section title="Items" actions={<button type="button" className="add" onClick={() => {
        const id = newId();
        edit((d) => { d.items.push({ id, name: 'New item', qty: 1, weight: 0, equipped: false, attuned: false }); });
        setOpenId(id);
      }}>+ Item</button>}>
        <p className={weight > cap ? 'warn' : 'hint'}>Carrying {weight} / {cap} lb · Attuned {attuned} / {MAX_ATTUNED} · Tap an item for its card.</p>
        {c.items.length === 0 && <p className="hint">No items yet.</p>}
        {c.items.map((it, i) => (
          <div key={it.id} className="row item">
            <button type="button" className="item-name grow" onClick={() => setOpenId(it.id)}>
              {it.name}{it.qty !== 1 && <span className="muted"> ×{it.qty}</span>}
            </button>
            {it.armor && <span className="tag">{it.armor.category === 'Shield' ? `+${it.armor.base} AC` : `AC ${it.armor.base}`}</span>}
            <Check label="Equipped" hideLabel checked={it.equipped} onChange={(v) => edit((d) => setEquipped(d, i, v))} />
          </div>
        ))}
        <p className="hint">The checkbox marks an item as equipped.</p>
      </Section>
      {openIndex >= 0 && (
        <ItemCard
          c={c}
          item={c.items[openIndex]}
          attunedFull={attuned >= MAX_ATTUNED}
          onChange={(fn) => edit((d) => { fn(d.items[openIndex]); d.attacks = syncItemAttack(d, d.items[openIndex].id).attacks; })}
          onEquip={(v) => edit((d) => setEquipped(d, openIndex, v))}
          onDelete={() => { edit((d) => { const [gone] = d.items.splice(openIndex, 1); d.attacks = syncItemAttack(d, gone.id).attacks; }); setOpenId(null); }}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
