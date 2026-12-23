import { asksAbility, askedExpertise, askedOptions, askedSpellOptions, castAbilities, innerAsks, innerRaises, noAnswers, openPicks, ownAsks, raiseCount, raised, raiseOptions, type Asking, type FeatAnswers, type Taken } from '../../lib/featPicks';
import { ABILITIES, SKILLS } from '../../lib/rules';
import { LEVEL_LABEL } from '../../lib/spells';
import { SRD } from '../../lib/srd';
import type { Ability, Character } from '../../lib/types';
import { Check } from '../fields';
import { ChipPick } from './parts';

const abilityName = (a: string) => ABILITIES.find((x) => x.id === a)?.name ?? a;

/** Requirements only the player can tell, such as "Eberron Campaign", each with a box to tick. */
export function NeedTicks({ asks, confirmed, onChange }: { asks: string[]; confirmed?: string[]; onChange: (v: string[]) => void }) {
  if (!asks.length) return null;
  return (
    <div className="need-ticks">
      <p className="hint">The app can’t check {asks.length > 1 ? 'these requirements' : 'this requirement'}. Tick {asks.length > 1 ? 'them' : 'it'} if your character meets {asks.length > 1 ? 'them' : 'it'}.</p>
      {asks.map((t) => <Check key={t} label={t} checked={!!confirmed?.includes(t)} onChange={(v) => onChange(v ? [...(confirmed ?? []), t] : (confirmed ?? []).filter((x) => x !== t))} />)}
    </div>
  );
}

/** What a feat itself needs and the scores it raises, when there is something to choose. */
export function RaisePick(props: { c: Character; ask: Asking; answers?: FeatAnswers | null; scores?: Record<Ability, number>; onChange: (a: FeatAnswers) => void }) {
  const a = props.answers ?? noAnswers();
  return (
    <>
      <NeedTicks asks={ownAsks(props.c, props.ask)} confirmed={a.confirmed} onChange={(confirmed) => props.onChange({ ...a, confirmed })} />
      <Scores {...props} />
    </>
  );
}
function Scores({ ask, answers, scores, onChange }: { ask: Asking; answers?: FeatAnswers | null; scores?: Record<Ability, number>; onChange: (a: FeatAnswers) => void }) {
  const options = raiseOptions(ask, scores);
  if (!options.length) return null;
  const count = raiseCount(ask, scores);
  const by = ask.raiseBy ?? 1;
  const name = (a: string) => (scores ? `${a.toUpperCase()} ${scores[a as Ability]}` : abilityName(a));
  if (options.length <= count) return <p className="hint">{ask.name} raises {options.map(abilityName).join(', ')} by {by}.</p>;
  return <ChipPick label={count > 1 ? `Raise ${count} scores by ${by}` : `Raise by ${by}`} count={count} options={options} name={name} selected={raised(ask, answers, scores)} onChange={(v) => onChange({ ...(answers ?? noAnswers()), raise: v as Ability[] })} />;
}

/** Everything else a feat or species trait from a book asks for: skills, languages, options, Expertise and spells. */
export function FeatAsk({ c, ask, answers, taken, scores, onChange }: { c: Character; ask: Asking; answers?: FeatAnswers | null; taken?: Taken; scores?: Record<Ability, number>; onChange: (a: FeatAnswers) => void }) {
  const a = answers ?? noAnswers();
  const srd = SRD[c.edition];
  // Also what the options picked in it ask for.
  const open = openPicks(ask, a);
  const spell = (id: string) => srd.spells.find((s) => s.id === id);
  const choose = (id: string, v: string[]) => onChange({ ...a, choices: { ...a.choices, [id]: v } });
  return (
    <>
      {open.choices.map((ch) => {
        const mine = a.choices[ch.id] ?? [];
        if (ch.kind === 'text') return Array.from({ length: ch.count }, (_, i) => (
          <label key={`${ch.id}-${i}`} className="field"><span>{ch.label}{ch.count > 1 ? ` ${i + 1}` : ''}</span>
            <input className="text" value={mine[i] ?? ''} placeholder="Type your choice" onChange={(e) => choose(ch.id, Array.from({ length: ch.count }, (_x, j) => (j === i ? e.target.value : mine[j] ?? '')))} />
          </label>
        ));
        return <ChipPick key={ch.id} label={ch.label} count={ch.count} options={askedOptions(c, ask, a, ch, taken)} selected={mine} onChange={(v) => choose(ch.id, v)}
          hint={ch.kind === 'training' ? 'Any mix of skills and tools.' : undefined} heading={ch.kind === 'training' ? (n) => (ch.options?.find((o) => o.name === n)?.skill ? 'Skills' : 'Tools') : undefined}
          detail={ch.options?.some((o) => o.desc) ? (n) => <p className="rule-text">{ch.options?.find((o) => o.name === n)?.desc}</p> : undefined} />;
      })}
      {innerRaises(ask, a, scores).map((x) => (
        <div key={x.name}>
          <p className="label-caps">{x.name}</p>
          <Scores ask={{ name: x.name, ...x.raise }} answers={{ ...noAnswers(), raise: x.picked }} scores={x.scores} onChange={(v) => onChange({ ...a, raises: { ...a.raises, [x.name]: v.raise } })} />
        </div>
      ))}
      <NeedTicks asks={innerAsks(c, ask, a)} confirmed={a.confirmed} onChange={(confirmed) => onChange({ ...a, confirmed })} />
      {open.expertise > 0 && (
        <ChipPick label={`${ask.name}: Expertise`} count={open.expertise} options={askedExpertise(c, ask, a, taken)} name={(id) => SKILLS.find((s) => s.id === id)?.name ?? id}
          selected={a.expertise} onChange={(v) => onChange({ ...a, expertise: v })} hint="Double your proficiency bonus for these skills." />
      )}
      {asksAbility(ask, a) && (
        <ChipPick label={`${ask.name}: spellcasting ability`} count={1} options={castAbilities} name={abilityName} selected={a.ability ? [a.ability] : []} onChange={(v) => onChange({ ...a, ability: (v[0] as Ability) ?? null })} />
      )}
      {open.spells.map((p) => (
        <ChipPick key={p.key} label={p.label} count={p.count} options={askedSpellOptions(c, ask, a, p, taken)} selected={a.spells[p.key] ?? []} book={(id) => spell(id)?.book}
          name={(id) => { const s = spell(id); return s ? `${s.name}${s.level && (p.maxLevel ?? 1) > 1 ? ` · ${LEVEL_LABEL[s.level]}` : ''}` : id; }}
          detail={(id) => <p className="rule-text">{spell(id)?.desc}</p>} onChange={(v) => onChange({ ...a, spells: { ...a.spells, [p.key]: v } })} />
      ))}
    </>
  );
}
