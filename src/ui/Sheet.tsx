import { useEffect, useRef, useState } from 'react';
import type { Character } from '../lib/types';
import { Header, HpPad, MiniBar } from './Header';
import { DiceFab, DiceProvider } from './dice/Dice';
import { PortraitSheet } from './Portrait';
import { RestSheet } from './Rest';
import { LevelUp } from './levelup/LevelUp';
import { Icon, type IconName } from './icons';
import { AlliesTab } from './tabs/Allies';
import { AbilitiesTab } from './tabs/Abilities';
import { CombatTab } from './tabs/Combat';
import { FeaturesTab } from './tabs/Features';
import { InventoryTab } from './tabs/Inventory';
import { NotesTab } from './tabs/Notes';
import { SpellsTab } from './tabs/Spells';
import type { Edit, TabProps } from './types';

const TABS: { id: string; name: string; icon: IconName; View: (p: TabProps) => JSX.Element }[] = [
  { id: 'abilities', name: 'Abilities', icon: 'shield', View: AbilitiesTab },
  { id: 'combat', name: 'Combat', icon: 'swords', View: CombatTab },
  { id: 'spells', name: 'Spells', icon: 'star', View: SpellsTab },
  { id: 'inventory', name: 'Bag', icon: 'bag', View: InventoryTab },
  { id: 'features', name: 'Features', icon: 'scroll', View: FeaturesTab },
  { id: 'allies', name: 'Allies', icon: 'paw', View: AlliesTab },
  { id: 'notes', name: 'Notes', icon: 'note', View: NotesTab },
];

export function Sheet({ c, onChange, onBack }: { c: Character; onChange: (next: Character) => void; onBack: () => void }) {
  const [tab, setTab] = useState('abilities');
  const [pad, setPad] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [resting, setResting] = useState(false);
  const [leveling, setLeveling] = useState(false);
  const [heroGone, setHeroGone] = useState(false);
  const heroEnd = useRef<HTMLDivElement>(null);
  const edit: Edit = (fn) => {
    const draft = structuredClone(c);
    fn(draft);
    onChange(draft);
  };
  const props: TabProps = { c, edit, replace: onChange };
  const View = TABS.find((t) => t.id === tab)!.View;

  // Show the slim bar once the hero header has scrolled out of view.
  useEffect(() => {
    const el = heroEnd.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver(([e]) => setHeroGone(!e.isIntersecting), { rootMargin: '-60px 0px 0px 0px' });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [leveling]);

  const pick = (id: string) => {
    setTab(id);
    if (heroGone) heroEnd.current?.scrollIntoView({ block: 'start' });
  };

  if (leveling) {
    return <LevelUp c={c} onCancel={() => setLeveling(false)} onDone={(next) => { onChange(next); setLeveling(false); window.scrollTo?.(0, 0); }} />;
  }

  return (
    <DiceProvider c={c} edit={edit}>
    <div className="sheet">
      {heroGone && <MiniBar c={c} onBack={onBack} onHp={() => setPad(true)} />}
      <Header {...props} onBack={onBack} onHp={() => setPad(true)} onLevelUp={() => { setLeveling(true); window.scrollTo?.(0, 0); }} onPortrait={() => setPortrait(true)} onRest={() => setResting(true)} />
      <div ref={heroEnd} className="hero-end" />
      <div className="tab-body" role="tabpanel"><View {...props} /></div>
      <nav className="tabbar" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => pick(t.id)}>
            <Icon name={t.icon} />
            <span>{t.name}</span>
          </button>
        ))}
      </nav>
      {pad && <HpPad {...props} onClose={() => setPad(false)} />}
      {resting && <RestSheet c={c} replace={onChange} onClose={() => setResting(false)} />}
      {portrait && <PortraitSheet c={c} edit={edit} onClose={() => setPortrait(false)} />}
      <DiceFab />
    </div>
    </DiceProvider>
  );
}
