import { useEffect, useState } from 'react';
import type { Character } from './lib/types';
import { loadCharacters, saveCharacters, storageAvailable } from './lib/storage';
import { newDraft, type Draft, type StepId } from './lib/creation';
import { CharacterList } from './ui/CharacterList';
import { Wizard } from './ui/create/Wizard';
import { LOOKS, Settings, type Look, type Theme } from './ui/Settings';
import { Sheet } from './ui/Sheet';
import { APP_VERSION } from './version';

type Route = 'characters' | 'sheet' | 'settings' | 'create';
const ROUTES: Route[] = ['characters', 'sheet', 'settings', 'create'];
const PREFS = 'fumblebook.prefs.v1';
const DRAFT = 'fumblebook.draft.v1';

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

interface Prefs { theme: Theme; look: Look; openId: string | null }
const DEFAULT_PREFS: Prefs = { theme: 'system', look: 'tavern', openId: null };
function readPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') };
  } catch {
    return DEFAULT_PREFS;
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
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.dataset.look = prefs.look;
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

  return (
    <div className="app">
      {shown !== 'sheet' && shown !== 'create' && (
        <header className="topbar">
          <h1>Fumblebook <small>v{APP_VERSION}</small></h1>
          <nav>
            <button type="button" className={shown === 'characters' ? 'tab on' : 'tab'} onClick={() => go('characters')}>Characters</button>
            <button type="button" className={shown === 'settings' ? 'tab on' : 'tab'} onClick={() => go('settings')}>Settings</button>
          </nav>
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
      {shown === 'settings' && <Settings characters={characters} onSave={save} theme={prefs.theme} onTheme={(theme) => setPrefs((p) => ({ ...p, theme }))} look={prefs.look} onLook={(look) => setPrefs((p) => ({ ...p, look }))} />}
      {shown === 'sheet' && current && (
        <Sheet
          key={current.id}
          c={current}
          onBack={() => go('characters')}
          onChange={(next) => save(characters.map((x) => (x.id === next.id ? { ...next, updatedAt: Date.now() } : x)))}
        />
      )}
      {/* Temporary while picking a look: flip styles from any screen. */}
      <div className="look-switch" role="group" aria-label="Try a look">
        {LOOKS.map((l) => (
          <button key={l.id} type="button" className={prefs.look === l.id ? 'on' : ''} data-look-swatch={l.id} onClick={() => setPrefs((p) => ({ ...p, look: l.id }))}>{l.name}</button>
        ))}
      </div>
    </div>
  );
}
