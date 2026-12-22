import { describe, expect, it } from 'vitest';
import { groupNotes, migrateNotes, newNote, preview, type Note } from './notes';

const note = (p: Partial<Note>): Note => ({ id: Math.random().toString(), title: 't', cat: 'other', text: '', pinned: false, createdAt: 0, updatedAt: 0, ...p });

describe('notes', () => {
  it('moves the old text boxes over and skips empty ones', () => {
    const out = migrateNotes({ backstory: 'Born in a barn', session: '', npcs: 'Marta', quests: '  ' }, 5);
    expect(out.map((n) => [n.title, n.cat, n.pinned])).toEqual([['Backstory', 'backstory', true], ['NPCs', 'npc', false]]);
    expect(migrateNotes(undefined)).toEqual([]);
  });
  it('numbers new session notes', () => {
    const t = Date.UTC(2026, 11, 20, 12);
    expect(newNote('session', [note({ cat: 'session' })], t).title).toBe('Session 2 · 20 Dec');
    expect(newNote('npc', [], t).title).toBe('');
  });
  it('groups by category with pinned first, done quests last, and searches', () => {
    const j = [
      note({ title: 'Back', cat: 'backstory', pinned: true }),
      note({ title: 'Old quest', cat: 'quest', done: true, updatedAt: 9 }),
      note({ title: 'New quest', cat: 'quest', updatedAt: 1 }),
      note({ title: 'Marta', cat: 'npc', text: 'innkeeper at the Goose' }),
    ];
    const g = groupNotes(j);
    expect(g.pinned.map((n) => n.title)).toEqual(['Back']);
    expect(g.groups.map((x) => x.cat)).toEqual(['quest', 'npc']);
    expect(g.groups[0].notes.map((n) => n.title)).toEqual(['New quest', 'Old quest']);
    expect(groupNotes(j, 'goose').groups.map((x) => x.notes[0].title)).toEqual(['Marta']);
    expect(preview(note({ text: '\n  First line\nsecond' }))).toBe('First line');
  });
});
