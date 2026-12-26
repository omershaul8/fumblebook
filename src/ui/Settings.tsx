import { useState } from 'react';
import { parseSaveFile, toSaveFile } from '../lib/character';
import { APP_LOOKS, useAppLook } from './appLook';
import { Die, useCritRule, useDiceLook } from './dice/Dice';
import { bookEntries, booksFromBackup, libraryBooks, saveLibrary } from '../lib/library';
import { clipIds, clipsForBackup, clipsFromBackup } from '../lib/clips';
import { useInstall } from './install';
import { repairLevels } from '../lib/levelup';
import { storageAvailable } from '../lib/storage';
import type { Character } from '../lib/types';
import { DATABASE_LICENSE, SRD_ATTRIBUTION } from '../lib/srd';

// Previews run the page in a frame that blocks downloads, so offer copy-as-text there instead.
const inFrame = (() => { try { return window.self !== window.top; } catch { return true; } })();

export function Settings(props: {
  characters: Character[];
  onSave: (list: Character[]) => void;
  onLibrary: () => void;
}) {
  const { characters, onSave } = props;
  const [exportText, setExportText] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [message, setMessage] = useState('');
  const [look, setLook] = useDiceLook();
  const [crit, setCrit] = useCritRule();
  const [appLook, setAppLook] = useAppLook();

  const [install, askInstall] = useInstall();

  const books = libraryBooks();
  const moving = characters.some((c) => clipIds(JSON.stringify(c.portrait?.clips ?? {})).length > 0);

  const doImport = async (text: string) => {
    try {
      // Books first: characters made with them are checked against their rules.
      const read = booksFromBackup(JSON.parse(text)?.books);
      if (read.length) await saveLibrary([...libraryBooks().filter((b) => !read.some((x) => x.id === b.id)), ...read]);
      await clipsFromBackup(JSON.parse(text)?.clips);
      const incoming = parseSaveFile(text).map(repairLevels);
      const byId = new Map(characters.map((c) => [c.id, c]));
      for (const c of incoming) byId.set(c.id, c);
      onSave([...byId.values()]);
      setMessage(`Imported ${incoming.length} character${incoming.length === 1 ? '' : 's'}. Ones with the same id were replaced.${read.length ? ` Library: ${read.map((b) => b.name).join(', ')}.` : ''}`);
      setImportText('');
    } catch (e) {
      setMessage(`Could not read that backup: ${(e as Error).message}`);
    }
  };

  const download = async () => {
    const blob = new Blob([toSaveFile(characters, libraryBooks(), await clipsForBackup(characters))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `palimpsest-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="page">
      <section className="card">
        <h3>Look</h3>
        <div className="look-opts" role="radiogroup" aria-label="App look">
          {APP_LOOKS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={appLook === l.id} className={appLook === l.id ? 'look-opt on' : 'look-opt'} onClick={() => setAppLook(l.id)}>
              <span className={`look-swatch ${l.id}`} aria-hidden><i /><i /><i /></span>
              <b>{l.name}</b>
              <small>{l.blurb}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h3>Dice</h3>
        <p className="hint">How rolls look when you tap a number on the sheet or roll in the dice drawer.</p>
        <div className="look-opts" role="radiogroup" aria-label="Dice look">
          {(['simple', '3d'] as const).map((l) => (
            <button key={l} type="button" role="radio" aria-checked={look === l} className={look === l ? 'look-opt on' : 'look-opt'} onClick={() => setLook(l)}>
              <Die sides={20} value={l === 'simple' ? 17 : ''} size={54} />
              <b>{l === 'simple' ? 'Simple' : '3D dice'}</b>
              <small>{l === 'simple' ? 'The number flips in place, about half a second' : 'Dice tumble across the screen, about 1 second'}</small>
            </button>
          ))}
        </div>
        <h4>Critical hits</h4>
        <div className="look-opts" role="radiogroup" aria-label="Critical hits">
          {(['double', 'max'] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={crit === r} className={crit === r ? 'look-opt on' : 'look-opt'} onClick={() => setCrit(r)}>
              <b>{r === 'max' ? 'Maximum dice' : 'Double dice'}</b>
              <small>{r === 'max' ? 'House rule: 1d8 + 3 becomes 8 + 1d8 + 3' : 'By the rules: 1d8 + 3 becomes 2d8 + 3'}</small>
            </button>
          ))}
        </div>
      </section>

      {install !== 'no' && (
        <section className="card">
          <h3>App on your phone</h3>
          {install === 'done' ? <p className="hint">Installed. Open Palimpsest from its icon to use it full screen.</p> : <p className="hint">Put Palimpsest on your home screen with its own icon. It then opens full screen, without the browser around it.</p>}
          {install === 'ask' && <div className="row"><button type="button" onClick={askInstall}>Install the app</button></div>}
          {install === 'by-hand' && <p className="hint">Open your browser’s menu and choose “Add to Home screen” or “Install app”. On an iPhone, use Safari’s Share button; the app starts empty there, so bring your characters over with a backup.</p>}
        </section>
      )}

      <section className="card">
        <h3>Library</h3>
        <p className="hint">Import books with your own classes, species, spells, items and more, next to the free rules.</p>
        {books.length > 0 && <p>{books.map((b) => `${b.name}${b.on ? '' : ' (off)'}`).join(', ')} <span className="muted">· {books.reduce((n, b) => n + bookEntries(b).reduce((m, x) => m + x.list.length, 0), 0)} entries</span></p>}
        <div className="row"><button type="button" onClick={props.onLibrary}>Open the library</button></div>
      </section>

      <section className="card">
        <h3>Backup</h3>
        {!storageAvailable && <p className="warn">This page can't save to the browser here, so changes are lost when it closes. Export a backup to keep them.</p>}
        <p className="hint">Characters{books.length ? ' and your books' : ''} are saved in this browser. Export a backup to move them or keep them safe.</p>
        <div className="row wrap">
          {!inFrame && <button type="button" onClick={download}>Download backup file</button>}
          <button type="button" className="ghost" onClick={() => setExportText(toSaveFile(characters, libraryBooks()))}>Show backup as text</button>
        </div>
        {exportText !== null && (
          <>
            {moving && <p className="hint">Animated portraits are too big for text, so this copy has their still frames. {inFrame ? 'The backup file on the website has the animations too.' : 'The backup file has the animations too.'}</p>}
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

      <section className="card credits">
        <h3>Credits</h3>
        <p className="hint">Palimpsest is an unofficial, fan-made tool, compatible with fifth edition.</p>
        {SRD_ATTRIBUTION.map((a) => <p key={a.id} className="credit-text">{linkify(a.text)}</p>)}
        {[...new Set(books.flatMap((b) => b.credits ?? []))].map((x) => <p key={x} className="credit-text">{linkify(x)}</p>)}
        <p className="credit-text">Rules data adapted from {linkify('https://github.com/5e-bits/5e-database')} (5e-bits), used under the MIT License below. The 2024 Eldritch Invocations come from the SRD 5.2.1 text.</p>
        <details>
          <summary>MIT License (5e-database)</summary>
          <pre className="license">{DATABASE_LICENSE}</pre>
        </details>
      </section>
    </div>
  );
}

/** Plain text with its https links made tappable. */
function linkify(text: string) {
  return text.split(/(https:\/\/[^\s]+?)(?=[.,]?(?:\s|$))/).map((part, i) =>
    part.startsWith('https://') ? <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : part);
}
