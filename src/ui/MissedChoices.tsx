import { useState } from 'react';
import { choiceOptions, missedCantrips, missedChoices, missedExpertise, pickMissed, pickMissedExpertise, type MissedChoice } from '../lib/levelup';
import { SKILLS } from '../lib/rules';
import { SRD } from '../lib/srd';
import type { Character } from '../lib/types';
import { ChipPick } from './create/parts';
import { Section } from './fields';
import type { Replace } from './types';

/** Choices an older sheet still has to make, because Level up didn't ask for them before v1.102. */
export function MissedChoices({ c, replace }: { c: Character; replace: Replace }) {
  const missed = missedChoices(c);
  const expertise = missedExpertise(c);
  if (!missed.length && !expertise) return null;
  return (
    <Section title="Choices to make">
      <p className="hint">Level up didn’t ask for these before. Pick them once and they’re added to your sheet.</p>
      {missed.map((m) => <One key={`${m.cls.id}-${m.choice.id}-${m.count}`} c={c} m={m} replace={replace} />)}
      {expertise && <Expertise c={c} count={expertise.count} options={expertise.options} replace={replace} />}
    </Section>
  );
}

function One({ c, m, replace }: { c: Character; m: MissedChoice; replace: Replace }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [spells, setSpells] = useState<string[]>([]);
  const info = (o: string) => m.choice.options?.find((x) => x.name === o)?.desc ?? '';
  const extra = missedCantrips(c, m, picked);
  const ready = picked.length === m.count && (!extra || spells.length === Math.min(extra.count, extra.options.length));
  return (
    <div className="missed">
      <ChipPick label={`${m.choice.label} (${m.cls.name})`} count={m.count} options={choiceOptions(c, m.choice)} selected={picked}
        onChange={(v) => { setPicked(v); setSpells([]); }} detail={m.choice.kind === 'option' ? (o) => <p className="rule-text">{info(o)}</p> : undefined} />
      {extra && <ChipPick label="Cantrips" count={extra.count} options={extra.options} selected={spells} onChange={setSpells}
        name={(id) => SRD[c.edition].spells.find((s) => s.id === id)?.name ?? id} />}
      {ready && <button type="button" className="primary" onClick={() => replace(pickMissed(c, m, picked, spells))}>Add to sheet</button>}
    </div>
  );
}

function Expertise({ c, count, options, replace }: { c: Character; count: number; options: string[]; replace: Replace }) {
  const [picked, setPicked] = useState<string[]>([]);
  return (
    <div className="missed">
      <ChipPick label="Expertise (Ranger)" count={count} options={options} selected={picked} onChange={setPicked}
        name={(id) => SKILLS.find((s) => s.id === id)?.name ?? id} hint="Double your proficiency bonus for this skill." />
      {picked.length === count && <button type="button" className="primary" onClick={() => replace(pickMissedExpertise(c, picked))}>Add to sheet</button>}
    </div>
  );
}
