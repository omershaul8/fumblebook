import { Area, Section } from '../fields';
import type { TabProps } from '../types';

export function NotesTab({ c, edit }: TabProps) {
  return (
    <Section title="Notes">
      <Area label="Backstory" value={c.notes.backstory} onChange={(v) => edit((d) => { d.notes.backstory = v; })} />
      <Area label="Session log" value={c.notes.session} onChange={(v) => edit((d) => { d.notes.session = v; })} />
      <Area label="NPCs" value={c.notes.npcs} onChange={(v) => edit((d) => { d.notes.npcs = v; })} />
      <Area label="Quests" value={c.notes.quests} onChange={(v) => edit((d) => { d.notes.quests = v; })} />
    </Section>
  );
}
