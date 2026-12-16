import { newId } from '../../lib/character';
import { attunedCount, carriedWeight, carryingCapacity, MAX_ATTUNED } from '../../lib/rules';
import { Check, NumInput, Section, TextInput } from '../fields';
import type { TabProps } from '../types';

export function InventoryTab({ c, edit }: TabProps) {
  const weight = carriedWeight(c);
  const cap = carryingCapacity(c);
  const attuned = attunedCount(c);
  return (
    <>
      <Section title="Coins">
        <div className="row wrap coins">
          {(['cp', 'sp', 'ep', 'gp', 'pp'] as const).map((k) => (
            <label key={k} className="stat"><span>{k}</span><NumInput value={c.coins[k]} min={0} label={k} onChange={(v) => edit((d) => { d.coins[k] = v; })} /></label>
          ))}
        </div>
      </Section>
      <Section title="Items" actions={<button type="button" className="add" onClick={() => edit((d) => { d.items.push({ id: newId(), name: 'New item', qty: 1, weight: 0, equipped: false, attuned: false }); })}>+ Item</button>}>
        <p className={weight > cap ? 'warn' : 'hint'}>Carrying {weight} / {cap} lb · Attuned {attuned} / {MAX_ATTUNED}</p>
        {c.items.length === 0 && <p className="hint">No items yet.</p>}
        {c.items.map((it, i) => (
          <div key={it.id} className="row wrap item">
            <TextInput className="grow" value={it.name} label="Item" onChange={(v) => edit((d) => { d.items[i].name = v; })} />
            <label className="small">Qty <NumInput value={it.qty} min={0} width={40} label="Quantity" onChange={(v) => edit((d) => { d.items[i].qty = v; })} /></label>
            <label className="small">lb <NumInput value={it.weight} min={0} width={40} label="Weight each" onChange={(v) => edit((d) => { d.items[i].weight = v; })} /></label>
            {it.armor && <span className="tag" title="Armor">{it.armor.category === 'Shield' ? `Shield +${it.armor.base}` : `AC ${it.armor.base}${it.armor.dex ? (it.armor.maxDex === null ? ' + DEX' : ` + DEX (max ${it.armor.maxDex})`) : ''}`}</span>}
            <Check label="Equipped" checked={it.equipped} onChange={(v) => edit((d) => {
              // Only one suit of armor and one shield can be worn at a time.
              const kind = it.armor && (it.armor.category === 'Shield' ? 'shield' : 'armor');
              if (v && kind) d.items.forEach((x) => { if (x.armor && (x.armor.category === 'Shield' ? 'shield' : 'armor') === kind) x.equipped = false; });
              d.items[i].equipped = v;
            })} />
            <Check label="Attuned" checked={it.attuned} onChange={(v) => { if (!v || attuned < MAX_ATTUNED) edit((d) => { d.items[i].attuned = v; }); }} />
            <button type="button" className="mini" aria-label="Remove item" onClick={() => edit((d) => { d.items.splice(i, 1); })}>×</button>
          </div>
        ))}
      </Section>
    </>
  );
}
