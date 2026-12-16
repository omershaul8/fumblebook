import { useState } from 'react';
import { parseSaveFile, toSaveFile } from '../lib/character';
import { storageAvailable } from '../lib/storage';
import type { Character } from '../lib/types';

// Previews run the page in a frame that blocks downloads, so offer copy-as-text there instead.
const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();

export type Theme = 'system' | 'light' | 'dark';
export type Look = 'classic' | 'tavern' | 'arcane' | 'storybook';
export const LOOKS: { id: Look; name: string; blurb: string }[] = [
  { id: 'classic', name: 'Classic', blurb: 'The current parchment look.' },
  { id: 'tavern', name: 'Tavern', blurb: 'Warm and bright: color per ability, soft cards, pill tabs.' },
  { id: 'arcane', name: 'Arcane', blurb: 'Jewel tones on deep violet with gold highlights.' },
  { id: 'storybook', name: 'Storybook', blurb: 'Light pastels, rounded and playful, each tab its own color.' },
];

export function Settings(props: {
  characters: Character[];
  onSave: (list: Character[]) => void;
  theme: Theme;
  onTheme: (t: Theme) => void;
  look: Look;
  onLook: (l: Look) => void;
}) {
  const { characters, onSave, theme, onTheme, look, onLook } = props;
  const [exportText, setExportText] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [message, setMessage] = useState('');

  const doImport = (text: string) => {
    try {
      const incoming = parseSaveFile(text);
      const byId = new Map(characters.map((c) => [c.id, c]));
      for (const c of incoming) byId.set(c.id, c);
      onSave([...byId.values()]);
      setMessage(`Imported ${incoming.length} character${incoming.length === 1 ? '' : 's'}. Ones with the same id were replaced.`);
      setImportText('');
    } catch (e) {
      setMessage(`Could not read that backup: ${(e as Error).message}`);
    }
  };

  const download = () => {
    const blob = new Blob([toSaveFile(characters)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fumblebook-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="page">
      <section className="card">
        <h3>Look</h3>
        <div className="look-grid">
          {LOOKS.map((l) => (
            <button key={l.id} type="button" className={look === l.id ? 'choice on' : 'choice'} data-look-swatch={l.id} onClick={() => onLook(l.id)}>
              <span className="swatches"><i /><i /><i /><i /></span>
              <b>{l.name}</b>
              <small>{l.blurb}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h3>Light or dark</h3>
        <div className="row">
          {(['system', 'light', 'dark'] as Theme[]).map((t) => (
            <button key={t} type="button" className={theme === t ? 'chip on' : 'chip'} onClick={() => onTheme(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
          ))}
        </div>
      </section>

      <section className="card">
        <h3>Backup</h3>
        {!storageAvailable && <p className="warn">This page can't save to the browser here, so changes are lost when it closes. Export a backup to keep them.</p>}
        <p className="hint">Characters are saved in this browser. Export a backup to move them or keep them safe.</p>
        <div className="row wrap">
          {!inFrame && <button type="button" onClick={download}>Download backup file</button>}
          <button type="button" className="ghost" onClick={() => setExportText(toSaveFile(characters))}>Show backup as text</button>
        </div>
        {exportText !== null && (
          <>
            <textarea rows={6} readOnly value={exportText} onFocus={(e) => e.target.select()} />
            <button type="button" className="ghost" onClick={() => { navigator.clipboard?.writeText(exportText).then(() => setMessage('Copied.'), () => setMessage('Select the text and copy it.')); }}>Copy</button>
          </>
        )}
      </section>

      <section className="card">
        <h3>Restore</h3>
        <input type="file" accept="application/json,.json" aria-label="Backup file" onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) f.text().then(doImport);
          e.target.value = '';
        }} />
        <textarea rows={4} placeholder="…or paste backup text here" value={importText} onChange={(e) => setImportText(e.target.value)} />
        <button type="button" disabled={!importText.trim()} onClick={() => doImport(importText)}>Import pasted text</button>
        {message && <p className="hint">{message}</p>}
      </section>
    </div>
  );
}
