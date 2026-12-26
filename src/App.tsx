import { useEffect, useState } from 'react';
import type { Character } from './lib/types';
import { loadCharacters, saveCharacters, storageAvailable } from './lib/storage';
import { newDraft, type Draft, type StepId } from './lib/creation';
import { CharacterList } from './ui/CharacterList';
import { Wizard } from './ui/create/Wizard';
import { Icon } from './ui/icons';
import { Library } from './ui/library/Library';
import { Settings } from './ui/Settings';
import { mendStills, warmPortraits } from './ui/Portrait';
import { Sheet } from './ui/Sheet';
import { APP_VERSION } from './version';
import { InkFilters } from './ui/Pages';
import { Splash } from './ui/Splash';

type Route = 'characters' | 'sheet' | 'settings' | 'create' | 'library';
const ROUTES: Route[] = ['characters', 'sheet', 'settings', 'create', 'library'];
const PREFS = 'palimpsest.prefs.v1';
const DRAFT = 'palimpsest.draft.v1';

interface SavedDraft { draft: Draft; step: StepId }
function readDraft(): SavedDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT);
    return raw ? { ...JSON.parse(raw), draft: { ...newDraft(), ...JSON.parse(raw).draft } } : null;
  } catch {
    return null;
  }
}

function readRoute(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  return (ROUTES as string[]).includes(h) ? (h as Route) : 'characters';
}

function readPrefs(): { openId: string | null } {
  try {
    return { openId: null, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') };
  } catch {
    return { openId: null };
  }
}

export function App() {
  const [characters, setCharacters] = useState<Character[]>(loadCharacters);
  const [route, setRoute] = useState<Route>(readRoute);
  const [prefs, setPrefs] = useState(readPrefs);
  const [wizard, setWizard] = useState<SavedDraft | null>(readDraft);

  useEffect(() => {
    try {
      if (wizard) localStorage.setItem(DRAFT, JSON.stringify(wizard)); else localStorage.removeItem(DRAFT);
    } catch { /* preview may block storage */ }
  }, [wizard]);

  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* preview may block storage */ }
  }, [prefs]);

  const go = (r: Route) => {
    if (location.hash !== `#${r}`) location.hash = r;
    setRoute(r);
  };
  const save = (list: Character[]) => {
    setCharacters(list);
    saveCharacters(list);
  };
  const open = (id: string) => {
    // Work on the latest list: a character just made (creator or blank sheet) is saved right before this runs.
    setCharacters((list) => {
      const next = list.map((x) => (x.id === id ? { ...x, openedAt: Date.now() } : x));
      saveCharacters(next);
      return next;
    });
    setPrefs((p) => ({ ...p, openId: id }));
    go('sheet');
  };

  const startCreate = () => {
    if (!wizard) setWizard({ draft: newDraft(), step: 'basics' });
    go('create');
  };
  const blankSheet = (c: Character) => {
    save([...characters, c]);
    open(c.id);
  };

  const current = characters.find((c) => c.id === prefs.openId);
  const shown: Route = (route === 'sheet' && !current) || (route === 'create' && !wizard) ? 'characters' : route;
  useEffect(() => {
    if (shown !== 'characters') return;
    warmPortraits(characters);
    void mendStills(characters, (id, fix) => setCharacters((list) => {
      const next = list.map((x) => (x.id === id && x.portrait ? { ...x, portrait: fix(x.portrait) } : x));
      saveCharacters(next);
      return next;
    }));
  }, [shown, characters]);

  return (
    <main className="app">
      <InkFilters />
      <Splash />
      {shown !== 'sheet' && shown !== 'create' && shown !== 'library' && (
        <header className="topbar">
          {shown === 'settings' && <button type="button" className="back" onClick={() => go('characters')}>‹ Characters</button>}
          <h1>{shown === 'settings' ? 'Settings' : 'Palimpsest'} <small>v{APP_VERSION}</small></h1>
          {shown !== 'settings' && <button type="button" className="icon-btn" onClick={() => go('settings')} aria-label="Settings"><Icon name="gear" /></button>}
        </header>
      )}
      {!storageAvailable && shown === 'characters' && (
        <p className="warn banner">Saving is off in this preview: changes last until the page closes. Use Settings › Backup to keep them.</p>
      )}
      {shown === 'characters' && (
        <CharacterList characters={characters} onOpen={open} onSave={save} onCreate={startCreate} onBlank={blankSheet} draftName={wizard ? wizard.draft.name || 'Unnamed' : null} />
      )}
      {shown === 'create' && wizard && (
        <Wizard
          draft={wizard.draft}
          step={wizard.step}
          onChange={(draft, step) => setWizard({ draft, step })}
          onCancel={() => go('characters')}
          onDiscard={() => { setWizard(null); go('characters'); }}
          onCreate={(c) => { setWizard(null); blankSheet(c); }}
        />
      )}
      {shown === 'settings' && <Settings characters={characters} onSave={save} onLibrary={() => go('library')} />}
      {shown === 'library' && <Library onBack={() => go('settings')} />}
      {shown === 'sheet' && current && (
        <Sheet
          key={current.id}
          c={current}
          onBack={() => go('characters')}
          onChange={(next) => save(characters.map((x) => (x.id === next.id ? { ...next, updatedAt: Date.now() } : x)))}
        />
      )}
    </main>
  );
}
