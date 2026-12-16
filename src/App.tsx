import { useEffect, useState } from 'react';
import type { Character } from './lib/types';
import { loadCharacters, saveCharacters, storageAvailable } from './lib/storage';
import { CharacterList } from './ui/CharacterList';
import { Settings, type Theme } from './ui/Settings';
import { Sheet } from './ui/Sheet';
import { APP_VERSION } from './version';

type Route = 'characters' | 'sheet' | 'settings';
const ROUTES: Route[] = ['characters', 'sheet', 'settings'];
const PREFS = 'fumblebook.prefs.v1';

function readRoute(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  return (ROUTES as string[]).includes(h) ? (h as Route) : 'characters';
}

function readPrefs(): { theme: Theme; openId: string | null } {
  try {
    return { theme: 'system', openId: null, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') };
  } catch {
    return { theme: 'system', openId: null };
  }
}

export function App() {
  const [characters, setCharacters] = useState<Character[]>(loadCharacters);
  const [route, setRoute] = useState<Route>(readRoute);
  const [prefs, setPrefs] = useState(readPrefs);

  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* preview may block storage */ }
    document.documentElement.dataset.theme = prefs.theme;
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

  const current = characters.find((c) => c.id === prefs.openId);
  const shown: Route = route === 'sheet' && !current ? 'characters' : route;

  return (
    <div className="app">
      {shown !== 'sheet' && (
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
      {shown === 'characters' && <CharacterList characters={characters} onOpen={open} onSave={save} />}
      {shown === 'settings' && <Settings characters={characters} onSave={save} theme={prefs.theme} onTheme={(theme) => setPrefs((p) => ({ ...p, theme }))} />}
      {shown === 'sheet' && current && (
        <Sheet
          key={current.id}
          c={current}
          onBack={() => go('characters')}
          onChange={(next) => save(characters.map((x) => (x.id === next.id ? { ...next, updatedAt: Date.now() } : x)))}
        />
      )}
    </div>
  );
}
