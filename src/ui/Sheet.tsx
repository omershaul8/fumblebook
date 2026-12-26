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
import { currentLook } from './appLook';
import { PageTurner, RunningHead, useSwipe } from './Pages';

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

  // Show the slim bar once the hero header has scrolled out of view. The bottom margin makes a header that ends below the screen
  // (small phones, an open panel in it) count as still in view.
  useEffect(() => {
    const el = heroEnd.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const watcher = new IntersectionObserver(([e]) => setHeroGone(!e.isIntersecting), { rootMargin: '-60px 0px 100000px 0px' });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [leveling]);

  const pick = (id: string) => {
    setTab(id);
    if (heroGone) heroEnd.current?.scrollIntoView({ block: 'start' });
  };

  // Turning Pages look: no tab bar; you turn the page (swipe, arrows, or the contents under the page number).
  const pages = currentLook() === 'pages';
  /** Which way the page was last turned; 0 = not turned yet, so opening the sheet shows page i at once. */
  const [turn, setTurn] = useState<1 | 0 | -1>(0);
  /** In the pages look the sheet is one screen tall and its writing scrolls inside it. */
  const leaf = useRef<HTMLDivElement>(null);
  const turnTo = (id: string, dir: 1 | -1) => {
    if (id === tab) return;
    setTurn(dir);
    setTab(id);
    window.scrollTo?.({ top: 0 });
    leaf.current?.scrollTo?.({ top: 0 });
  };
  const idx = TABS.findIndex((t) => t.id === tab);
  const swipe = useSwipe((dir) => { const t = TABS[idx + dir]; if (t) turnTo(t.id, dir); });

  if (leveling) {
    return <LevelUp c={c} onCancel={() => setLeveling(false)} onDone={(next) => { onChange(next); setLeveling(false); window.scrollTo?.(0, 0); }} />;
  }

  const header = <Header {...props} onBack={onBack} onHp={() => setPad(true)} onLevelUp={() => { setTurn(0); setLeveling(true); window.scrollTo?.(0, 0); }} onPortrait={() => setPortrait(true)} onRest={() => setResting(true)} />;

  return (
    <DiceProvider c={c} edit={edit}>
    <div className="sheet" ref={leaf} {...(pages ? swipe : {})}>
      {heroGone && !pages && <MiniBar c={c} onBack={onBack} onHp={() => setPad(true)} />}
      {pages && <RunningHead chapter={TABS[idx].name} onBack={onBack} tabs={TABS} tab={tab} onPick={turnTo} />}
      {/* Turning Pages: the name, seal, HP and AC are written on the first page only; no top bar anywhere. */}
      {!pages && header}
      <div ref={heroEnd} className="hero-end" />
      {pages ? (
        <>
          {/* Everything written on the page turns together, on page i the name and portrait too. */}
          <div key={tab} className={`leaf-page ${turn > 0 ? 'turn-fwd' : turn < 0 ? 'turn-back' : ''}`}>
            {idx === 0 && header}
            <div className="tab-body" role="tabpanel"><View {...props} /></div>
          </div>
          <PageTurner tabs={TABS} tab={tab} onPick={turnTo} extra={<DiceFab />} />
        </>
      ) : (<>
      <div className="tab-body" role="tabpanel"><View {...props} /></div>
      <nav className="tabbar" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => pick(t.id)}>
            <Icon name={t.icon} />
            <span>{t.name}</span>
          </button>
        ))}
      </nav>
      </>)}
      {pad && <HpPad {...props} onClose={() => setPad(false)} />}
      {resting && <RestSheet c={c} replace={onChange} onClose={() => setResting(false)} />}
      {portrait && <PortraitSheet c={c} edit={edit} onClose={() => setPortrait(false)} />}
      {!pages && <DiceFab />}
    </div>
    </DiceProvider>
  );
}
