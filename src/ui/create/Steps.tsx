import { Icon } from '../icons';
import { useState } from 'react';
import {
  abilityBonuses, abilityName, askers, featNeed, speciesFeats, stepOptions, askTaken, draftSheet, magicInitiates, backgroundOf, chosenEquipment, classOf, classStepChoices, equipmentGroups, finalScores,
  fixedSkills, grantedSpells, groupOptions, itemName, newDraft, POINT_BUY_BUDGET, POINT_BUY_COST, pointBuySpent,
  castsAtFirst, proficiencyGroups, setMethod, skillName, speciesOf, speciesTraitChoices, lineageCasting, lineageAbilities, spellGroupOptions, spellGroups, srdFor, STANDARD_ARRAY,
  subraceOf, firstSubclass, firstSubclasses, type Draft,
} from '../../lib/creation';
import { ABILITIES, modifier, signed } from '../../lib/rules';
import type { Ability, Edition } from '../../lib/types';
import { bookLine } from '../library/BookTag';
import type { FeatAnswers } from '../../lib/featPicks';
import { FeatAsk, RaisePick } from './FeatAsk';
import { CardChoice, ChipPick, Rule } from './parts';
import { Cropper, PickImage } from '../Portrait';

export interface StepProps {
  d: Draft;
  set: (next: Draft) => void;
}

const ab = (a: Ability) => a.toUpperCase();
const bonusText = (b: Partial<Record<Ability, number>>) =>
  Object.entries(b).filter(([, v]) => v).map(([k, v]) => `${k.toUpperCase()} ${signed(v!)}`).join(', ');

const answer = (d: Draft, key: string, a: FeatAnswers): Draft => ({ ...d, asked: { ...d.asked, [key]: a } });
/** The scores raised by feats from books that this step gives. */
function FeatRaisePick({ d, set, from }: StepProps & { from: 'background' | 'species' | 'class' }) {
  return <>{askers(d).filter((x) => x.step === from).map((x) => <RaisePick key={x.key} c={draftSheet(d)} ask={x.ask} answers={d.asked?.[x.key]} onChange={(a) => set(answer(d, x.key, a))} />)}</>;
}

export function BasicsStep({ d, set }: StepProps) {
  const changeEdition = (edition: Edition) => {
    if (edition !== d.edition) set({ ...newDraft(edition), name: d.name, portrait: d.portrait, portraitClip: d.portraitClip });
  };
  const [file, setFile] = useState<File | null>(null);
  if (file) {
    return <div className="step"><b>Portrait</b><Cropper arch clips file={file} onCancel={() => setFile(null)} onDone={(url, clip) => { set({ ...d, portrait: url, portraitClip: clip }); setFile(null); }} /></div>;
  }
  return (
    <div className="step">
      <div className="row basics-top">
        <PickImage className={d.portrait ? 'portrait-pick has' : 'portrait-pick'} label={d.portrait ? 'Change portrait' : 'Add portrait'} onPick={setFile} clips>
          {d.portrait ? <img src={d.portrait} alt="" /> : <span><Icon name="camera" /><br />Add<br />portrait</span>}
        </PickImage>
        <label className="field grow"><span>Character name</span>
          <input className={d.name.length > 14 ? 'text big long' : 'text big'} value={d.name} placeholder="e.g. Brannoc Ironfoot" onChange={(e) => set({ ...d, name: e.target.value })} />
        </label>
      </div>
      {d.portrait && <button type="button" className="ghost small-btn" onClick={() => set({ ...d, portrait: undefined, portraitClip: undefined })}>Remove portrait</button>}
      <div className="field"><span>Rules</span>
        <div className="row wrap">
          {(['2024', '2014'] as Edition[]).map((e) => (
            <button key={e} type="button" className={d.edition === e ? 'chip on' : 'chip'} onClick={() => changeEdition(e)}>D&amp;D 5e {e}</button>
          ))}
        </div>
      </div>
      <p className="hint">
        {d.edition === '2024'
          ? 'In the 2024 rules your background gives your ability bonuses and an origin feat. Steps: class, background, species, abilities.'
          : 'In the 2014 rules your race gives your ability bonuses. Steps: race, class, background, abilities.'}
        {' '}Changing the rules starts the other steps over. The portrait is optional (a picture, a GIF or a short video); you can add or change it later by tapping the camera on the portrait.
      </p>
    </div>
  );
}

export function ClassStep({ d, set }: StepProps) {
  const srd = srdFor(d);
  const cls = classOf(d);
  return (
    <div className="step">
      <CardChoice items={srd.classes} selected={d.classId}
        onSelect={(id) => set({ ...d, classId: id, subclassId: null, classChoices: {}, equipment: Object.fromEntries(Object.entries(d.equipment).filter(([k]) => !k.startsWith('class-'))) })}
        sub={(c) => `d${c.hitDie} · ${c.saves.map(ab).join('/')}${c.spellcasting ? ' · Spells' : ''}`} />
      {cls && (
        <section className="card">
          <h3>{cls.name}</h3>
          {cls.book && <p className="hint">From {bookLine(cls)}</p>}
          <dl className="facts">
            <dt>Hit points</dt><dd>d{cls.hitDie} per level · {cls.hitDie} + CON at level 1</dd>
            <dt>Saving throws</dt><dd>{cls.saves.map(abilityName).join(', ')}</dd>
            {cls.armor.length > 0 && <><dt>Armor</dt><dd>{cls.armor.join(', ')}</dd></>}
            <dt>Weapons</dt><dd>{cls.weapons.join(', ')}</dd>
            {cls.tools.length > 0 && <><dt>Tools</dt><dd>{cls.tools.join(', ')}</dd></>}
            <dt>Skills</dt><dd>Choose {cls.skillChoice.choose} from {cls.skillChoice.from.length === 18 ? 'any skill' : cls.skillChoice.from.map(skillName).join(', ')}</dd>
            {cls.spellcasting && !castsAtFirst(cls) && <><dt>Spellcasting</dt><dd>{abilityName(cls.spellcasting.ability)} · from level 2</dd></>}
            {cls.spellcasting && castsAtFirst(cls) && <><dt>Spellcasting</dt><dd>{abilityName(cls.spellcasting.ability)}{cls.spellcasting.cantrips ? ` · ${cls.spellcasting.cantrips} cantrips` : ''} · {cls.spellcasting.slots1} {cls.spellcasting.pact ? 'pact slot' : 'level 1 slots'}</dd></>}
            {cls.subclass && firstSubclasses(d).length < 2 && <><dt>Subclass</dt><dd>{cls.subclass.name} ({cls.book ? 'the only one in your books' : 'the one in the free rules'})</dd></>}
          </dl>
          {firstSubclasses(d).length > 1 && (
            <>
              <h4>Subclass</h4>
              <CardChoice items={firstSubclasses(d)} selected={firstSubclass(d)?.id ?? null} onSelect={(id) => set({ ...d, subclassId: id })} />
            </>
          )}
          <h4>Level 1 features</h4>
          <ul className="rules">
            {cls.features.map((f) => <Rule key={f.name} {...f} />)}
            {cls.subclass?.features.map((f) => <Rule key={f.name} {...f} />)}
          </ul>
          {classStepChoices(d).map((c) => c.kind === 'text' ? (
            <label key={c.id} className="field"><span>{c.label}</span>
              <input className="text" value={d.classChoices[c.id]?.[0] ?? ''} placeholder="Type your choice" onChange={(e) => set({ ...d, classChoices: { ...d.classChoices, [c.id]: [e.target.value] } })} />
            </label>
          ) : (
            <ChipPick key={c.id} label={c.label} count={c.count} options={stepOptions(d, c)} selected={d.classChoices[c.id] ?? []}
              onChange={(v) => set({ ...d, classChoices: { ...d.classChoices, [c.id]: v } })}
              detail={(o) => c.options?.find((x) => x.name === o)?.desc || null} />
          ))}
          <FeatRaisePick d={d} set={set} from="class" />
        </section>
      )}
    </div>
  );
}

export function SpeciesStep({ d, set }: StepProps) {
  const srd = srdFor(d);
  const sp = speciesOf(d);
  const sub = subraceOf(d);
  const word = d.edition === '2014' ? 'race' : 'species';
  return (
    <div className="step">
      <CardChoice items={srd.species} selected={d.speciesId}
        onSelect={(id) => set({ ...d, speciesId: id, subraceId: null, traitChoices: {}, bonusChoice: [], speciesFeat: null })}
        sub={(s) => [d.edition === '2014' ? bonusText(s.bonuses) : '', `${s.speed} ft`].filter(Boolean).join(' · ')} />
      {sp && (
        <section className="card">
          <h3>{sp.name}</h3>
          {sp.book && <p className="hint">From {bookLine(sp)}</p>}
          <dl className="facts">
            <dt>Size</dt><dd>{sp.size}</dd>
            <dt>Speed</dt><dd>{sub?.speedOverride ?? sp.speedOverride ?? sp.speed} ft</dd>
            {d.edition === '2014' && <><dt>Ability bonuses</dt><dd>{bonusText({ ...sp.bonuses }) || '—'}{sp.bonusChoice ? `, +1 to ${sp.bonusChoice.choose} others` : ''}</dd></>}
            {sp.languages.length > 0 && <><dt>Languages</dt><dd>{sp.languages.join(', ')}{sp.languageChoice ? `, +${sp.languageChoice} of your choice` : ''}</dd></>}
          </dl>
          {sp.subraces.length > 0 && (
            <>
              <h4>{d.edition === '2014' ? 'Subrace' : 'Lineage'}</h4>
              <CardChoice items={sp.subraces} selected={d.subraceId} onSelect={(id) => set({ ...d, subraceId: id })}
                sub={(s) => (d.edition === '2014' ? bonusText(s.bonuses) : '')} />
            </>
          )}
          <h4>Traits</h4>
          <ul className="rules">
            {sp.traits.map((t) => <Rule key={t.name} {...t} />)}
            {sub?.traits.map((t) => <Rule key={t.name} {...t} />)}
          </ul>
          {speciesTraitChoices(d).map((c) => (
            <ChipPick key={c.id} label={c.label} count={c.count} options={stepOptions(d, c)} selected={d.traitChoices[c.id] ?? []}
              onChange={(v) => set({ ...d, traitChoices: { ...d.traitChoices, [c.id]: v } })} detail={(o) => c.options?.find((x) => x.name === o)?.desc || null} />
          ))}
          {lineageCasting(d) && (
            <ChipPick label="Spellcasting ability for lineage spells" count={1} options={lineageAbilities(d)} name={(a) => abilityName(a as Ability)}
              selected={d.featAbility.lineage ? [d.featAbility.lineage] : []} onChange={(v) => set({ ...d, featAbility: { ...d.featAbility, lineage: (v[0] as Ability) ?? null } })}
              hint={`Your ${sub?.name.replace(/^.*?: /, '') ?? 'lineage'} spells use this ability.`} />
          )}
          {sp.bonusChoice && (
            <ChipPick label={`+${sp.bonusChoice.amount} to two abilities`} count={sp.bonusChoice.choose} options={sp.bonusChoice.from} name={(a) => abilityName(a as Ability)}
              selected={d.bonusChoice} onChange={(v) => set({ ...d, bonusChoice: v as Ability[] })} />
          )}
          {sp.featChoice && (
            <ChipPick label={d.edition === '2014' ? 'Feat' : 'Versatile: origin feat'} count={1} options={speciesFeats(d).map((f) => f.id)} name={(id) => srd.feats.find((f) => f.id === id)?.name ?? id}
              selected={d.speciesFeat ? [d.speciesFeat] : []} onChange={(v) => set({ ...d, speciesFeat: v[0] ?? null })}
              detail={(id) => srd.feats.find((f) => f.id === id)?.desc} book={(id) => srd.feats.find((f) => f.id === id)?.book} hint={d.edition === '2024' ? 'Skilled is recommended.' : undefined} />
          )}
          {sp.featChoice && featNeed(d, d.speciesFeat) && <p className="hint">Needs {featNeed(d, d.speciesFeat)} on the Abilities step.</p>}
          <FeatRaisePick d={d} set={set} from="species" />
        </section>
      )}
      {!sp && <p className="hint">Pick a {word} to see its traits.</p>}
    </div>
  );
}

export function BackgroundStep({ d, set }: StepProps) {
  const srd = srdFor(d);
  const bg = backgroundOf(d);
  const feat = bg?.feat ? srd.feats.find((f) => f.id === bg.feat!.id) : null;
  return (
    <div className="step">
      <CardChoice items={srd.backgrounds} selected={d.backgroundId}
        onSelect={(id) => set({ ...d, backgroundId: id, bgPlus1: null, bgPlus2: null, equipment: Object.fromEntries(Object.entries(d.equipment).filter(([k]) => !k.startsWith('bg-'))) })}
        sub={(b) => (b.skillChoice ? `${b.skillChoice.choose} skills of your choice` : b.skills.map(skillName).join(', '))} />
      {d.edition === '2014' && <p className="hint">The free 2014 rules include only the Acolyte. Add more by importing a book under Settings › Library.</p>}
      {bg && (
        <section className="card">
          <h3>{bg.name}</h3>
          {bg.book && <p className="hint">From {bookLine(bg)}</p>}
          <dl className="facts">
            <dt>Skills</dt><dd>{bg.skillChoice ? `Choose ${bg.skillChoice.choose} from ${bg.skillChoice.from.map(skillName).join(', ')}` : bg.skills.map(skillName).join(', ')}</dd>
            {bg.tools.length > 0 && <><dt>Tools</dt><dd>{bg.tools.join(', ')}</dd></>}
            {bg.toolChoice && <><dt>Tools</dt><dd>{bg.toolChoice.desc}</dd></>}
            {bg.languageChoice > 0 && <><dt>Languages</dt><dd>{bg.languageChoice} of your choice</dd></>}
            {bg.feat && <><dt>Origin feat</dt><dd>{bg.feat.name}{bg.feat.note ? ` (${bg.feat.note})` : ''}</dd></>}
          </dl>
          {feat && <ul className="rules"><Rule name={feat.name} desc={feat.desc} /></ul>}
          <FeatRaisePick d={d} set={set} from="background" />
          {bg.feature && <ul className="rules"><Rule {...bg.feature} /></ul>}
          {d.edition === '2024' && (
            <>
              <h4>Ability scores: {bg.abilityOptions.map(abilityName).join(', ')}</h4>
              <div className="row wrap">
                <button type="button" className={d.bgMode === '2-1' ? 'chip on' : 'chip'} onClick={() => set({ ...d, bgMode: '2-1' })}>+2 and +1</button>
                <button type="button" className={d.bgMode === '1-1-1' ? 'chip on' : 'chip'} onClick={() => set({ ...d, bgMode: '1-1-1' })}>+1 to all three</button>
              </div>
              {d.bgMode === '2-1' && (
                <>
                  <ChipPick label="+2" count={1} options={bg.abilityOptions} name={(a) => abilityName(a as Ability)} selected={d.bgPlus2 ? [d.bgPlus2] : []}
                    onChange={(v) => set({ ...d, bgPlus2: (v[0] as Ability) ?? null, bgPlus1: d.bgPlus1 === v[0] ? null : d.bgPlus1 })} />
                  <ChipPick label="+1" count={1} options={bg.abilityOptions.filter((a) => a !== d.bgPlus2)} name={(a) => abilityName(a as Ability)} selected={d.bgPlus1 ? [d.bgPlus1] : []}
                    onChange={(v) => set({ ...d, bgPlus1: (v[0] as Ability) ?? null })} />
                </>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}

export function AbilitiesStep({ d, set }: StepProps) {
  const bonus = abilityBonuses(d);
  const final = finalScores(d);
  const spent = pointBuySpent(d);
  const used = ABILITIES.map((a) => d.base[a.id]);
  const setBase = (a: Ability, v: number | null) => set({ ...d, base: { ...d.base, [a]: v } });
  const cls = classOf(d);
  return (
    <div className="step">
      <div className="row wrap">
        {([['standard', 'Standard array'], ['pointbuy', 'Point buy'], ['manual', 'Rolled']] as const).map(([m, label]) => (
          <button key={m} type="button" className={d.method === m ? 'chip on' : 'chip'} onClick={() => d.method !== m && set(setMethod(d, m))}>{label}</button>
        ))}
      </div>
      <p className="hint">
        {d.method === 'standard' && `Give each of ${STANDARD_ARRAY.join(', ')} to one ability.`}
        {d.method === 'pointbuy' && <>Spend up to {POINT_BUY_BUDGET} points; scores go from 8 to 15. <b className={spent > POINT_BUY_BUDGET ? 'warn' : ''}>{POINT_BUY_BUDGET - spent} left.</b></>}
        {d.method === 'manual' && 'Roll 4d6 and drop the lowest die, six times, then type each total into an ability.'}
        {cls && ` ${cls.name}s usually put their best score in ${cls.spellcasting && castsAtFirst(cls) ? abilityName(cls.spellcasting.ability) : cls.saves.map(abilityName).join(' or ')}.`}
      </p>
      <table className="scores">
        <thead><tr><th>Ability</th><th>Base</th><th>Bonus</th><th>Score</th><th>Mod</th></tr></thead>
        <tbody>
          {ABILITIES.map((a) => {
            const v = d.base[a.id];
            return (
              <tr key={a.id}>
                <td>{a.name}</td>
                <td>
                  {d.method === 'standard' && (
                    <select value={v ?? ''} aria-label={`${a.name} score`} onChange={(e) => setBase(a.id, e.target.value ? Number(e.target.value) : null)}>
                      <option value="">–</option>
                      {STANDARD_ARRAY.filter((n) => n === v || used.filter((u) => u === n).length < STANDARD_ARRAY.filter((s) => s === n).length).map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  )}
                  {d.method === 'pointbuy' && (
                    <span className="pb">
                      <button type="button" className="mini" disabled={(v ?? 8) <= 8} onClick={() => setBase(a.id, (v ?? 8) - 1)} aria-label={`Lower ${a.name}`}>−</button>
                      <b>{v ?? 8}</b>
                      <button type="button" className="mini" disabled={(v ?? 8) >= 15 || spent - (POINT_BUY_COST[v ?? 8] ?? 0) + (POINT_BUY_COST[(v ?? 8) + 1] ?? 99) > POINT_BUY_BUDGET} onClick={() => setBase(a.id, (v ?? 8) + 1)} aria-label={`Raise ${a.name}`}>+</button>
                    </span>
                  )}
                  {d.method === 'manual' && (
                    <input className="num" inputMode="numeric" aria-label={`${a.name} score`} value={v ?? ''} onChange={(e) => { const n = parseInt(e.target.value, 10); setBase(a.id, Number.isFinite(n) ? n : null); }} />
                  )}
                </td>
                <td>{bonus[a.id] ? signed(bonus[a.id]) : ''}</td>
                <td><b>{v === null ? '–' : final[a.id]}</b></td>
                <td>{v === null ? '' : signed(modifier(final[a.id]))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="hint">Bonuses come from your {d.edition === '2014' ? 'race' : 'background'}. Scores can't go above 20.</p>
    </div>
  );
}

export function ProficienciesStep({ d, set }: StepProps) {
  const srd = srdFor(d);
  const fixed = fixedSkills(d);
  const groups = proficiencyGroups(d);
  const weaponName = (id: string) => { const w = srd.weapons.find((x) => x.id === id); return w ? `${w.name} (${w.mastery})` : id; };
  return (
    <div className="step">
      {fixed.length > 0 && (
        <p className="hint">Already proficient: {fixed.map((f) => `${skillName(f.skill)} (${f.from})`).join(', ')}.</p>
      )}
      {groups.map((g) => (
        <ChipPick key={g.key} label={g.label} count={g.count} options={groupOptions(d, g)} selected={d.picks[g.key] ?? []} hint={g.hint}
          name={g.kind === 'skill' || g.kind === 'expertise' ? skillName : g.kind === 'mastery' ? weaponName : undefined}
          onChange={(v) => set({ ...d, picks: { ...d.picks, [g.key]: v } })} />
      ))}
      {askers(d).map(({ key, ask }) => <FeatAsk key={key} c={draftSheet(d)} ask={ask} answers={d.asked?.[key]} taken={askTaken(d, key)} onChange={(a) => set(answer(d, key, a))} />)}
      {groups.length === 0 && !askers(d).length && <p className="hint">Nothing to choose here.</p>}
    </div>
  );
}

export function EquipmentStep({ d, set }: StepProps) {
  const groups = equipmentGroups(d);
  const eq = chosenEquipment(d);
  return (
    <div className="step">
      {groups.map(({ key, source, group }) => {
        const sel = d.equipment[key] ?? { option: group.options.length === 1 ? 0 : -1, picks: [] };
        const opt = group.options[sel.option];
        const update = (next: { option: number; picks: string[][] }) => set({ ...d, equipment: { ...d.equipment, [key]: next } });
        return (
          <section key={key} className="card">
            <h3>{source}{group.desc && group.desc !== 'You also get' ? `: ${group.desc}` : ''}</h3>
            {group.options.length > 1 ? (
              <div className="options">
                {group.options.map((o, i) => (
                  <label key={i} className={sel.option === i ? 'option on' : 'option'}>
                    <input type="radio" name={key} checked={sel.option === i} onChange={() => update({ option: i, picks: [] })} />
                    <span>{o.label || 'Nothing'}</span>
                  </label>
                ))}
              </div>
            ) : (
              <p>{group.options[0].label || group.options[0].items.map((i) => (i.qty > 1 ? `${i.qty} × ${i.name}` : i.name)).join(', ')}{group.options[0].gold && !group.options[0].label ? `, ${group.options[0].gold} GP` : ''}</p>
            )}
            {opt?.picks.map((p, pi) => (
              <div key={pi} className="row wrap">
                <span className="small">{p.label}:</span>
                {Array.from({ length: p.count }, (_, k) => (
                  <select key={k} value={sel.picks[pi]?.[k] ?? ''} aria-label={`${p.label} ${k + 1}`} onChange={(e) => {
                    const picks = opt.picks.map((_x, j) => [...(sel.picks[j] ?? [])]);
                    picks[pi][k] = e.target.value;
                    picks[pi] = picks[pi].filter(Boolean);
                    update({ option: sel.option, picks });
                  }}>
                    <option value="">Choose…</option>
                    {p.from.map((id) => <option key={id} value={id}>{itemName(d, id)}</option>)}
                  </select>
                ))}
              </div>
            ))}
          </section>
        );
      })}
      <p className="hint">You'll start with {eq.items.length} kinds of items and {eq.gold} GP. Packs are unpacked into your inventory.</p>
    </div>
  );
}

export function SpellsStep({ d, set }: StepProps) {
  const srd = srdFor(d);
  const spell = (id: string) => srd.spells.find((s) => s.id === id);
  const granted = grantedSpells(d);
  return (
    <div className="step">
      {granted.length > 0 && <p className="hint">You also get: {granted.map((g) => `${spell(g.id)?.name ?? g.id} (${g.from})`).join(', ')}.</p>}
      {spellGroups(d).map((g) => (
        <ChipPick key={g.key} label={g.label} count={g.count} options={spellGroupOptions(d, g)} selected={d.spellPicks[g.key] ?? []} hint={g.hint} book={(id) => spell(id)?.book}
          name={(id) => { const s = spell(id); return s ? `${s.name}${s.concentration ? ' ©' : ''}${s.ritual ? ' ®' : ''}` : id; }}
          onChange={(v) => set({ ...d, spellPicks: { ...d.spellPicks, [g.key]: v } })}
          detail={(id) => { const s = spell(id); return s && (
            <>
              <b>{s.name}</b> <small>{s.level === 0 ? `${s.school} cantrip` : `Level ${s.level} ${s.school.toLowerCase()}`}</small>
              <div className="small">{s.castingTime} · {s.range} · {s.components} · {s.duration}</div>
              <p className="rule-text">{s.desc}</p>
              {s.book && <p className="hint">{bookLine(s)}</p>}
            </>
          ); }} />
      ))}
      {magicInitiates(d).map((f) => f.source).map((src) => (
        <ChipPick key={src} label="Magic Initiate spellcasting ability" count={1} options={['int', 'wis', 'cha']} name={(a) => abilityName(a as Ability)}
          selected={d.featAbility[src] ? [d.featAbility[src]!] : []} onChange={(v) => set({ ...d, featAbility: { ...d.featAbility, [src]: (v[0] as Ability) ?? null } })} />
      ))}
      <p className="hint">© concentration · ® ritual. Tap “i” for a spell's details.</p>
    </div>
  );
}
