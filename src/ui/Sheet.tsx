import { useState } from 'react';
import type { Character } from '../lib/types';
import { Header } from './Header';
import { AbilitiesTab } from './tabs/Abilities';
import { CombatTab } from './tabs/Combat';
import { FeaturesTab } from './tabs/Features';
import { InventoryTab } from './tabs/Inventory';
import { NotesTab } from './tabs/Notes';
import { SpellsTab } from './tabs/Spells';
import type { Edit, TabProps } from './types';

const TABS = [
  { id: 'abilities', name: 'Abilities', View: AbilitiesTab },
  { id: 'combat', name: 'Combat', View: CombatTab },
  { id: 'spells', name: 'Spells', View: SpellsTab },
  { id: 'inventory', name: 'Inventory', View: InventoryTab },
  { id: 'features', name: 'Features', View: FeaturesTab },
  { id: 'notes', name: 'Notes', View: NotesTab },
] as const;

export function Sheet({ c, onChange, onBack }: { c: Character; onChange: (next: Character) => void; onBack: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('abilities');
  const edit: Edit = (fn) => {
    const draft = structuredClone(c);
    fn(draft);
    onChange(draft);
  };
  const props: TabProps = { c, edit, replace: onChange };
  const View = TABS.find((t) => t.id === tab)!.View;
  return (
    <div className="sheet">
      <div className="pinned">
        <Header {...props} onBack={onBack} />
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} data-tab={t.id} className={tab === t.id ? 'tab on' : 'tab'} onClick={() => setTab(t.id)}>{t.name}</button>
          ))}
        </nav>
      </div>
      <div className="tab-body"><View {...props} /></div>
    </div>
  );
}
