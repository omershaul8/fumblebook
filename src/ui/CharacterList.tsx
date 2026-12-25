import { PortraitImg } from './Portrait';
import { useState, type CSSProperties } from 'react';
import { newCharacter, newId } from '../lib/character';
import { avatarTone, hpFraction } from '../lib/hpPad';
import { classSummary, maxHp } from '../lib/rules';
import { Icon } from './icons';
import type { Character, Edition } from '../lib/types';
import { currentLook } from './appLook';
import tableJpg from '../assets/table.jpg';
import leatherJpg from '../assets/leather.jpg';
import { Floating } from './outside';

export function CharacterList(props: {
  characters: Character[];
  onOpen: (id: string) => void;
  onSave: (list: Character[]) => void;
  onCreate: () => void;
  onBlank: (c: Character) => void;
  /** Name of an unfinished character in the creator, if there is one. */
  draftName: string | null;
}) {
  const { characters, onOpen, onSave } = props;
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [edition, setEdition] = useState<Edition>('2024');
  const sorted = [...characters].sort((a, b) => lastSeen(b) - lastSeen(a));


  const [menu, setMenu] = useState<string | null>(null);

  const card = (c: Character, latest: boolean) => {
    const frac = hpFraction(c);
    return (
      <li key={c.id} className={latest ? 'char-card latest' : 'char-card'}>
        <button type="button" className="char-open" onClick={() => onOpen(c.id)}>
          {c.portrait ? <PortraitImg c={c} className="avatar photo" conditions="colour" /> : <span className="avatar" data-tone={avatarTone(c.id)}>{(c.name.trim()[0] ?? '?').toUpperCase()}</span>}
          <span className="char-info">
            <span className="char-name">{c.name || 'Unnamed'}</span>
            <span className="char-sub">{[c.species, classSummary(c), c.edition].filter(Boolean).join(' · ')}</span>
            <span className={frac <= 0.25 ? 'char-hp low' : 'char-hp'} aria-label={`HP ${c.hp.current} of ${maxHp(c)}`}><i style={{ width: `${frac * 100}%` }} /></span>
          </span>
        </button>
        <button type="button" className="icon-btn more" aria-label={`More for ${c.name || 'this character'}`} aria-expanded={menu === c.id} onClick={() => { setMenu(menu === c.id ? null : c.id); setConfirmDelete(null); }}><Icon name="dots" /></button>
        {menu === c.id && (
          <Floating className="char-actions" onClose={() => { setMenu(null); setConfirmDelete(null); }} keep=".more[aria-expanded='true']">
            {confirmDelete === c.id ? (
              <>
                <span className="grow">Delete {c.name || 'this character'}?</span>
                <button type="button" className="danger" onClick={() => { onSave(characters.filter((x) => x.id !== c.id)); setConfirmDelete(null); setMenu(null); }}>Delete</button>
                <button type="button" className="ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
              </>
            ) : (
              <>
                <span className="grow muted">HP {c.hp.current}/{maxHp(c)}{c.hp.temp ? ` (+${c.hp.temp})` : ''}</span>
                <button type="button" className="ghost" onClick={() => { onSave([...characters, { ...structuredClone(c), id: newId(), name: `${c.name} (copy)`, updatedAt: Date.now() }]); setMenu(null); }}>Duplicate</button>
                <button type="button" className="ghost" onClick={() => setConfirmDelete(c.id)}>Delete</button>
              </>
            )}
          </Floating>
        )}
      </li>
    );
  };

  const [latest, ...rest] = sorted;
  const blank = (
      <details className="blank">
        <summary>Or start from a blank sheet</summary>
        <div className="row">
          <select value={edition} aria-label="Rules for the blank sheet" onChange={(e) => setEdition(e.target.value as Edition)}>
            <option value="2024">5e 2024 rules</option>
            <option value="2014">5e 2014 rules</option>
          </select>
          <button type="button" onClick={() => props.onBlank(newCharacter(edition))}>Blank sheet</button>
        </div>
      </details>
  );

  // Turning Pages: the heroes are tomes lying on a wooden table.
  if (currentLook() === 'pages') {
    const tome = (c: Character, i: number) => {
      const isLatest = c === latest;
      return (
        <li key={c.id} className={`tome tone-${avatarTone(c.id)}${isLatest ? ' latest' : ''}`} style={{ ['--tilt' as string]: `${[-3, 4, -2, 3, -4, 2][i % 6]}deg` }}>
          <button type="button" className="tome-open" onClick={() => onOpen(c.id)}>
            <span className="tome-crest" aria-hidden>{c.portrait ? <PortraitImg c={c} className="avatar photo" conditions="colour" /> : (c.name.trim()[0] ?? '?').toUpperCase()}</span>
            <span className="tome-name" style={{ '--nfs': tomeNameSize(c.name || 'Unnamed') } as CSSProperties}>{c.name || 'Unnamed'}</span>
            <span className="tome-sub">{[c.species, classSummary(c).replace(/ (\d)/g, '\u00a0$1')].filter(Boolean).join(' · ')}</span>
            {isLatest && <span className="tome-ribbon" aria-hidden />}
          </button>
          <button type="button" className="tome-more" aria-label={`More for ${c.name || 'this character'}`} aria-expanded={menu === c.id} onClick={() => { setMenu(menu === c.id ? null : c.id); setConfirmDelete(null); }}>⋯</button>
          {menu === c.id && (
            <Floating className="char-actions tome-actions" onClose={() => { setMenu(null); setConfirmDelete(null); }} keep=".tome-more[aria-expanded='true']">
              {confirmDelete === c.id ? (
                <>
                  <span className="grow">Delete {c.name || 'this character'}?</span>
                  <button type="button" className="danger" onClick={() => { onSave(characters.filter((x) => x.id !== c.id)); setConfirmDelete(null); setMenu(null); }}>Delete</button>
                  <button type="button" className="ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <button type="button" className="ghost" onClick={() => { onSave([...characters, { ...structuredClone(c), id: newId(), name: `${c.name} (copy)`, updatedAt: Date.now() }]); setMenu(null); }}>Duplicate</button>
                  <button type="button" className="ghost" onClick={() => setConfirmDelete(c.id)}>Delete</button>
                </>
              )}
            </Floating>
          )}
        </li>
      );
    };
    return (
      <div className="page tomes-page" style={{ ['--leather-tex' as string]: `url(${leatherJpg})` }}>
        <div className="table-bg" style={{ backgroundImage: `url(${tableJpg})` }} aria-hidden />
        <p className="table-hint">{latest ? <>Last opened: {latest.name || 'Unnamed'} · tap a tome to open it</> : 'No heroes yet. Begin a new tome.'}</p>
        <ul className="tomes">
          {sorted.map(tome)}
          <li className="tome blank-tome" style={{ ['--tilt' as string]: '3deg' }}>
            <button type="button" className="tome-open" onClick={props.onCreate}>
              <span className="tome-blank-text">{props.draftName ? <>an unfinished<br />hero{props.draftName !== 'Unnamed' && <><br /><i>{props.draftName}</i></>}</> : <>a new<br />hero</>}</span>
              <span className="tome-begin">✒ {props.draftName ? 'Keep writing' : 'Begin anew'}</span>
            </button>
          </li>
        </ul>
        {blank}
      </div>
    );
  }

  return (
    <div className="page">
      {sorted.length === 0 && <p className="empty">No characters yet. Create one to get started.</p>}
      {latest && (
        <>
          <p className="list-label">Last played</p>
          <ul className="char-list">{card(latest, true)}</ul>
        </>
      )}
      {rest.length > 0 && (
        <>
          <p className="list-label">All characters</p>
          <ul className="char-list">{rest.map((c) => card(c, false))}</ul>
        </>
      )}
      <button type="button" className="primary big-cta" onClick={props.onCreate}>{props.draftName ? `Continue creating ${props.draftName}` : '+ Create a character'}</button>
      {blank}
    </div>
  );
}

/** Shrink a tome title so its longest word fits on one line. */
/** Name size in px for a full-size tome (CSS shrinks it with the tome). */
function tomeNameSize(name: string): number {
  const longest = Math.max(...name.split(/\s+/).map((w) => w.length));
  return longest > 13 ? 17 : longest > 11 ? 19 : longest > 9 ? 21 : 24;
}

/** Most recent of opening or changing a character, for "Last opened" and the order of the tomes. */
export function lastSeen(c: Pick<Character, 'updatedAt' | 'openedAt'>): number {
  return Math.max(c.updatedAt, c.openedAt ?? 0);
}
