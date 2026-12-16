import { useState } from 'react';
import { newCharacter, newId } from '../lib/character';
import { classSummary } from '../lib/rules';
import type { Character, Edition } from '../lib/types';

export function CharacterList(props: {
  characters: Character[];
  onOpen: (id: string) => void;
  onSave: (list: Character[]) => void;
}) {
  const { characters, onOpen, onSave } = props;
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [edition, setEdition] = useState<Edition>('2024');
  const sorted = [...characters].sort((a, b) => b.updatedAt - a.updatedAt);

  const create = () => {
    const c = newCharacter(edition);
    onSave([...characters, c]);
    onOpen(c.id);
  };

  return (
    <div className="page">
      <div className="row new-char">
        <select value={edition} aria-label="Rules for the new character" onChange={(e) => setEdition(e.target.value as Edition)}>
          <option value="2024">5e 2024 rules</option>
          <option value="2014">5e 2014 rules</option>
        </select>
        <button type="button" className="primary" onClick={create}>+ New character</button>
      </div>
      {sorted.length === 0 && <p className="empty">No characters yet. Create one to get started.</p>}
      <ul className="char-list">
        {sorted.map((c) => (
          <li key={c.id} className="char-card">
            <button type="button" className="char-open" onClick={() => onOpen(c.id)}>
              <span className="char-name">{c.name || 'Unnamed'} <span className={`badge ed${c.edition}`}>{c.edition}</span></span>
              <span className="char-sub">{[c.species, classSummary(c)].filter(Boolean).join(' · ')}</span>
              <span className="char-hp">HP {c.hp.current}/{c.hp.max}{c.hp.temp ? ` (+${c.hp.temp})` : ''}</span>
            </button>
            <div className="char-actions">
              {confirmDelete === c.id ? (
                <>
                  <span>Delete {c.name || 'this character'}?</span>
                  <button type="button" className="danger" onClick={() => { onSave(characters.filter((x) => x.id !== c.id)); setConfirmDelete(null); }}>Delete</button>
                  <button type="button" className="ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <button type="button" className="ghost" onClick={() => onSave([...characters, { ...structuredClone(c), id: newId(), name: `${c.name} (copy)`, updatedAt: Date.now() }])}>Duplicate</button>
                  <button type="button" className="ghost" onClick={() => setConfirmDelete(c.id)}>Delete</button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
