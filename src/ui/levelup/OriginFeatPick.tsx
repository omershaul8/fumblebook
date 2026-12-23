import { featLists, featSkills, featSpells, isMagicInitiate, isSkilled, lessonAsk, LESSONS, MI_ABILITIES, newFeatPick, originFeatOptions, type FeatPick, type Taken } from '../../lib/originFeat';
import { ABILITIES, SKILLS } from '../../lib/rules';
import { SRD } from '../../lib/srd';
import type { Ability, Character } from '../../lib/types';
import { FeatAsk } from '../create/FeatAsk';
import { ChipPick } from '../create/parts';

/** The Origin feat from Lessons of the First Ones, with whatever that feat asks for. */
export function OriginFeatPick({ c, pick, taken, onChange }: { c: Character; pick: FeatPick; taken?: Taken; onChange: (p: FeatPick) => void }) {
  const srd = SRD[c.edition];
  const feat = (id: string) => srd.feats.find((f) => f.id === id);
  const spells = (key: 'cantrips' | 'spell', label: string, count: number, level: 0 | 1) => (
    <ChipPick label={label} count={count} options={featSpells(c, pick, level, taken)} selected={pick[key]} name={(id) => srd.spells.find((s) => s.id === id)?.name ?? id}
      detail={(id) => <p className="rule-text">{srd.spells.find((s) => s.id === id)?.desc}</p>} onChange={(v) => onChange({ ...pick, [key]: v })} />
  );
  const ask = lessonAsk(c, pick);
  return (
    <>
      <ChipPick label={`${LESSONS}: Origin feat`} count={1} options={originFeatOptions(c, taken)} name={(id) => feat(id)?.name ?? id} book={(id) => feat(id)?.book}
        selected={pick.featId ? [pick.featId] : []} onChange={(v) => onChange(newFeatPick(v[0] ?? null))} detail={(id) => <p className="rule-text">{feat(id)?.desc}</p>} />
      {isSkilled(pick.featId) && (
        <ChipPick label="Skilled: skills" count={3} options={featSkills(c, taken)} name={(id) => SKILLS.find((s) => s.id === id)?.name ?? id} selected={pick.skills} onChange={(v) => onChange({ ...pick, skills: v })} />
      )}
      {ask && <FeatAsk c={c} ask={ask} answers={pick.answers} taken={taken} onChange={(answers) => onChange({ ...pick, answers })} />}
      {isMagicInitiate(pick.featId) && (
        <>
          <ChipPick label="Magic Initiate: spell list" count={1} options={featLists(c)} selected={pick.list ? [pick.list] : []} onChange={(v) => onChange({ ...pick, list: v[0] ?? null, cantrips: [], spell: [] })} />
          <ChipPick label="Magic Initiate: spellcasting ability" count={1} options={MI_ABILITIES} name={(a) => ABILITIES.find((x) => x.id === a)?.name ?? a}
            selected={pick.ability ? [pick.ability] : []} onChange={(v) => onChange({ ...pick, ability: (v[0] as Ability) ?? null })} />
          {pick.list && spells('cantrips', `${pick.list} cantrips`, 2, 0)}
          {pick.list && spells('spell', `${pick.list} level 1 spell`, 1, 1)}
        </>
      )}
    </>
  );
}
