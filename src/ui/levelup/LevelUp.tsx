import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyLevelUp, averageHp, chosenClass, choiceOptions, classOptions, cleanLevelDraft, epicBoonDue, expertiseCount, expertiseOptions, featOptions, featTaken,
  hpGain, invocationCount, invocationSwapOptions, lessonsPicked, lessonsSheet, lessonsTaken, spellSwapOptions, metaSwapOptions, levelInvocationOptions, masteryGain, masteryOptions, LEVEL_STEP_NAME, levelAskers, levelChanges, levelChoices, optionTaken, levelSpellGroups, levelStepIssues, levelSteps, multiclassProfs,
  multiclassSkills, newClassFeatures, newClassLevel, newLevelDraft, newSubclassFeatures, scoresAfter, spellGroupOptions, subclassChoices,
  subclassSpells, newSpeciesSpells, type LevelDraft, type LevelStep,
} from '../../lib/levelup';
import { ABILITIES, modifier, signed, SKILLS, totalLevel } from '../../lib/rules';
import { LEVEL_LABEL } from '../../lib/spells';
import { SRD, SRD_CREDIT } from '../../lib/srd';
import type { Ability, Character } from '../../lib/types';
import { noAnswers } from '../../lib/featPicks';
import { FeatAsk, RaisePick } from '../create/FeatAsk';
import { ChipPick, Rule } from '../create/parts';
import { bookLine, BookTag } from '../library/BookTag';
import { findInvocation, invocationText } from '../../lib/invocations';
import type { FeatAnswers } from '../../lib/featPicks';
import { newFeatPick } from '../../lib/originFeat';
import { OriginFeatPick } from './OriginFeatPick';

interface StepProps { c: Character; d: LevelDraft; set: (d: LevelDraft) => void }

/** Step-by-step level up for a character made with the creator. */
export function LevelUp({ c, onCancel, onDone }: { c: Character; onCancel: () => void; onDone: (next: Character) => void }) {
  const [d, setD] = useState<LevelDraft>(() => cleanLevelDraft(c, newLevelDraft(c)));
  const [step, setStep] = useState<LevelStep>('class');
  const list = levelSteps(c, d);
  const current = list.includes(step) ? step : list[0];
  const index = list.indexOf(current);
  const issues = levelStepIssues(c, d, current);
  const reachable = (i: number) => list.slice(0, i).every((s) => levelStepIssues(c, d, s).length === 0);
  const set = (next: LevelDraft) => setD(cleanLevelDraft(c, next));
  const go = (s: LevelStep) => { setStep(s); window.scrollTo?.(0, 0); };
  const cls = chosenClass(c, d);
  const level = newClassLevel(c, d);
  const props = { c, d, set };
  const stepper = useRef<HTMLOListElement>(null);
  // Keep the current step in view on narrow screens (the step row scrolls sideways).
  useEffect(() => { stepper.current?.querySelector<HTMLElement>('button.on')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); }, [current]);

  return (
    <div className="page wizard levelup">
      <div className="wiz-head">
        <div className="row">
          <button type="button" className="ghost" onClick={onCancel}>‹ Sheet</button>
          <h2 className="grow lv-title">Level up <small className="muted">{c.name} · {totalLevel(c)} → {totalLevel(c) + 1}</small></h2>
        </div>
        <div className="lv-bars" aria-hidden>{list.map((s, i) => <i key={s} className={i < index ? 'd' : i === index ? 'n' : ''} />)}</div>
        <ol className="stepper" ref={stepper}>
          {list.map((s, i) => (
            <li key={s}>
              <button type="button" className={`${s === current ? 'on' : ''} ${i < index ? 'done' : ''}`} disabled={!reachable(i)} onClick={() => go(s)}>
                <span className="n">{i < index ? '✓' : i + 1}</span> {LEVEL_STEP_NAME[s]}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <h2 className="step-title">{current === 'class' ? 'Which class gains the level?' : current === 'review' ? `Review ${cls?.name ?? ''} ${level}` : current === 'features' ? 'Subclass & features' : current === 'asi' ? (epicBoonDue(c, d) ? 'Epic Boon or feat' : 'Ability Score Improvement') : LEVEL_STEP_NAME[current]}</h2>
      {current === 'class' && <ClassStep {...props} />}
      {current === 'hp' && <HpStep {...props} />}
      {current === 'features' && <FeaturesStep {...props} />}
      {current === 'asi' && <AsiStep {...props} />}
      {current === 'spells' && <SpellsStep {...props} />}
      {current === 'review' && <Review {...props} />}

      <div className="wiz-foot">
        {issues.length > 0 && <ul className="issues">{issues.map((x) => <li key={x}>{x}</li>)}</ul>}
        <div className="row">
          {index === 0
            ? <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
            : <button type="button" className="ghost" onClick={() => go(list[index - 1])}>Back</button>}
          <span className="grow" />
          {current === 'review'
            ? <button type="button" className="primary" disabled={issues.length > 0} onClick={() => onDone(applyLevelUp(c, d))}>Level up!</button>
            : <button type="button" className="primary" disabled={issues.length > 0} onClick={() => go(list[index + 1])}>Next: {LEVEL_STEP_NAME[list[index + 1]]}</button>}
        </div>
      </div>
    </div>
  );
}

function ClassStep({ c, d, set }: StepProps) {
  const opts = classOptions(c);
  const mine = opts.filter((o) => o.current);
  const others = opts.filter((o) => !o.current);
  const card = (o: (typeof opts)[number]) => {
    const row = o.cls.levels[o.level - 1];
    const gets = o.current
      ? [row?.asi && 'Ability Score Improvement', row?.epicBoon && 'Epic Boon', o.level === o.cls.subclassLevel && 'subclass', ...(row?.features ?? []).map((f) => f.name), row && o.cls.spellcasting && (row.cantrips > (o.cls.levels[o.level - 2]?.cantrips ?? 0) || row.slots.join() !== o.cls.levels[o.level - 2]?.slots.join()) && 'new spells'].filter(Boolean)
      : o.cls.multiclass.profs.length ? [`Gets: ${o.cls.multiclass.profs.join(', ').replace(/Tool: /g, '')}`] : [];
    return (
      <button key={o.cls.id} type="button" className={`lv-card ${d.classId === o.cls.id ? 'on' : ''} ${o.ok ? '' : 'off'}`} disabled={!o.ok}
        aria-pressed={d.classId === o.cls.id} onClick={() => set({ ...newLevelDraft(c), classId: o.cls.id, hp: d.hp })}>
        <span className="row">
          <b className="grow">{o.cls.name} {o.current ? `${o.level - 1} → ${o.level}` : 1}</b>
          <BookTag book={o.cls.book} />
          <span className="tag teal">d{o.cls.hitDie}</span>
          {!o.current && <span className={o.ok ? 'tag' : 'tag bad'}>{o.need}</span>}
        </span>
        {gets.length > 0 && <small>{gets.join(' · ')}</small>}
      </button>
    );
  };
  return (
    <div className="step">
      {mine.map(card)}
      <p className="hint">Or start a new class (multiclass). You need the scores listed, and those of your current class.</p>
      {others.map(card)}
    </div>
  );
}

function HpStep({ c, d, set }: StepProps) {
  const cls = chosenClass(c, d);
  if (!cls) return null;
  const g = hpGain(c, d);
  const roll = () => set({ ...d, hp: { mode: 'roll', roll: 1 + Math.floor(Math.random() * cls.hitDie) } });
  return (
    <div className="step">
      <div className="seg" role="group" aria-label="Hit points">
        <button type="button" className={d.hp.mode === 'average' ? 'on' : ''} onClick={() => set({ ...d, hp: { mode: 'average', roll: null } })}>Take average ({averageHp(cls.hitDie)})</button>
        <button type="button" className={d.hp.mode === 'roll' ? 'on' : ''} onClick={() => set({ ...d, hp: { mode: 'roll', roll: null } })}>Roll d{cls.hitDie}</button>
      </div>
      <section className="card center">
        <small className="muted">Hit die</small>
        {d.hp.mode === 'average'
          ? <b className="lv-big">{averageHp(cls.hitDie)}</b>
          : (
            <div className="row center">
              <input className="lv-roll" type="number" inputMode="numeric" min={1} max={cls.hitDie} value={d.hp.roll ?? ''} placeholder="?" aria-label={`Your d${cls.hitDie} roll`}
                onChange={(e) => set({ ...d, hp: { mode: 'roll', roll: e.target.value === '' ? null : Number(e.target.value) } })} />
              <button type="button" onClick={roll}>🎲 Roll for me</button>
            </div>
          )}
        <small className="muted">{signed(g.con)} CON modifier{g.bonus ? ` · ${signed(g.bonus)} other bonuses` : ''}</small>
      </section>
      <section className="card lv-total">
        <span className="grow">Max HP</span>
        <b>{c.hp.max} → <span className="plus">{c.hp.max + (d.hp.mode === 'roll' && !d.hp.roll ? 0 : g.total)}</span></b>
      </section>
      {d.hp.mode === 'roll' && <p className="hint">Type what you rolled on your d{cls.hitDie}, or tap Roll for me. You always gain at least 1.</p>}
    </div>
  );
}

const skillName = (id: string) => SKILLS.find((s) => s.id === id)?.name ?? id;

function FeaturesStep({ c, d, set }: StepProps) {
  const cls = chosenClass(c, d)!;
  const level = newClassLevel(c, d);
  const subs = subclassChoices(c, d);
  const features = newClassFeatures(c, d);
  const subFeatures = newSubclassFeatures(c, d);
  const choices = levelChoices(c, d);
  const ex = expertiseCount(c, d);
  const inv = invocationCount(c, d);
  const mg = masteryGain(c, d);
  const ms = multiclassSkills(c, d);
  const profs = multiclassProfs(c, d);
  const granted = subclassSpells(c, d);
  const sw = metaSwapOptions(c, d);
  const isw = invocationSwapOptions(c, d);
  const species = newSpeciesSpells(c, d);
  const srd = SRD[c.edition];
  return (
    <div className="step">
      {subs.length > 0 && (
        <>
          {subs.map((s) => (
            <button key={s.id} type="button" className={d.subclassId === s.id ? 'lv-card on' : 'lv-card'} aria-pressed={d.subclassId === s.id} onClick={() => set({ ...d, subclassId: s.id })}>
              <span className="row"><b className="grow">{s.name}</b>{s.book ? <BookTag book={s.book} /> : <span className="tag purple">SRD subclass</span>}</span>
              {s.desc && <small>{s.desc}</small>}
            </button>
          ))}
          <p className="hint">More subclasses come from books you import under Settings › Library.</p>
        </>
      )}
      {(features.length > 0 || subFeatures.length > 0 || profs.length > 0 || granted.length > 0 || species.length > 0) && (
        <section className="card">
          <h3>You gain</h3>
          <ul className="plain rules">
            {features.map((f) => <Rule key={f.name} name={f.name} desc={f.desc} />)}
            {subFeatures.map((f) => <Rule key={f.name} name={`${f.name} (${(subs.find((s) => s.id === d.subclassId) ?? { name: c.classes.find((k) => k.classId === cls.id)?.subclass ?? '' }).name} ${f.level})`} desc={f.desc} />)}
            {profs.length > 0 && <li><b>Proficiencies:</b> {profs.join(', ').replace(/Tool: /g, '')}</li>}
            {granted.length > 0 && <li><b>Always-prepared spells:</b> {granted.map((id) => srd.spells.find((s) => s.id === id)?.name ?? id).join(', ')}</li>}
            {species.length > 0 && <li><b>{c.species} spells:</b> {species.map((id) => srd.spells.find((s) => s.id === id)?.name ?? id).join(', ')} (once per long rest without a slot)</li>}
          </ul>
        </section>
      )}
      {(choices.length > 0 || ex > 0 || inv > 0 || mg > 0 || ms || sw || isw) && (
        <section className="card">
          <h3>Choices</h3>
          {ms && <ChipPick label={`${cls.name} skill`} count={ms.choose} options={ms.from} name={skillName} selected={d.skills} onChange={(v) => set({ ...d, skills: v })} />}
          {choices.map((ch) => ch.kind === 'text'
            ? <TextPicks key={ch.id} label={ch.label} count={ch.count} values={d.choices[ch.id] ?? []} onChange={(v) => set({ ...d, choices: { ...d.choices, [ch.id]: v } })} />
            : <ChipPick key={ch.id} label={ch.label} count={ch.count} options={choiceOptions(c, ch)} selected={d.choices[ch.id] ?? []}
                onChange={(v) => set({ ...d, choices: { ...d.choices, [ch.id]: v } })} detail={ch.options?.some((x) => x.desc) ? (o) => <p className="rule-text">{ch.options?.find((x) => x.name === o)?.desc}</p> : undefined} />)}
          {levelAskers(c, d).map(({ key, ask }) => {
            const p = { ask, answers: d.asked?.[key], onChange: (a: FeatAnswers) => set({ ...d, asked: { ...d.asked, [key]: a } }) };
            return <Fragment key={key}><RaisePick {...p} scores={c.abilities} /><FeatAsk {...p} c={c} taken={optionTaken(c, d, key)} /></Fragment>;
          })}
          {ex > 0 && <ChipPick label="Expertise" count={ex} options={expertiseOptions(c, d)} name={skillName} selected={d.expertise} onChange={(v) => set({ ...d, expertise: v })} hint="Double your proficiency bonus for these skills." />}
          {inv > 0 && <ChipPick label="Eldritch Invocations" count={inv} options={levelInvocationOptions(c, d).map((x) => x.name)} selected={d.invocations} book={(o) => findInvocation(c.edition, o)?.book}
            onChange={(v) => set({ ...d, invocations: v })} hint="Only invocations you qualify for are listed. Tap i for the rules."
            detail={(o) => { const x = findInvocation(c.edition, o); return x && <p className="rule-text">{invocationText(x)}</p>; }} />}
          {mg > 0 && <ChipPick label="Weapon Mastery" count={mg} options={masteryOptions(c, d).map((w) => w.id)} selected={d.masteries ?? []}
            name={(id) => { const w = srd.weapons.find((x) => x.id === id); return w ? `${w.name} (${w.mastery})` : id; }}
            onChange={(v) => set({ ...d, masteries: v })} hint="Use the mastery property of one more kind of weapon." />}
          {isw && (
            <Swap title="Swap an invocation (optional)" from={isw.from.map((f) => [f.id, f.name])} to={isw.to.map((x) => [x.name, x.name])} value={d.invSwap}
              onChange={(v) => set({ ...d, invSwap: v })} hint="Whenever you gain a Warlock level you can replace one invocation with another you qualify for."
              about={(n) => { const x = findInvocation(c.edition, n); return x ? invocationText(x) : ''; }} />
          )}
          {lessonsPicked(d) && <OriginFeatPick c={lessonsSheet(c, d)} pick={d.lessons ?? newFeatPick()} taken={lessonsTaken(c, d)} onChange={(p) => set({ ...d, lessons: p })} />}
          {sw && (
            <Swap title="Swap a Metamagic option (optional)" from={sw.from.map((n) => [n, n])} to={sw.to.map((n) => [n, n])} value={d.metaSwap}
              onChange={(v) => set({ ...d, metaSwap: v })} hint="Whenever you gain a Sorcerer level you can replace one Metamagic option with one you don’t know." />
          )}
        </section>
      )}
      {level === 1 && <p className="hint">Multiclassing: you get this class’s level 1 features, but not its saving throws or full starting proficiencies.</p>}
    </div>
  );
}

/** Optional swap when gaining a level: forget one thing, learn another. */
function Swap(props: {
  title: string; hint: string; from: [string, string][]; to: [string, string][]; value?: { from: string; to: string } | null;
  onChange: (v: { from: string; to: string } | null) => void; about?: (to: string) => string;
}) {
  const { value } = props;
  const text = value?.to ? props.about?.(value.to) : '';
  return (
    <div className="meta-swap">
      <p className="label-caps">{props.title}</p>
      <div className="row wrap">
        <label className="field"><span>Forget</span>
          <select value={value?.from ?? ''} onChange={(e) => props.onChange(e.target.value ? { from: e.target.value, to: value?.to ?? '' } : null)}>
            <option value="">Keep them all</option>
            {props.from.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {value?.from && (
          <label className="field"><span>Learn instead</span>
            <select value={value.to} onChange={(e) => props.onChange({ from: value.from, to: e.target.value })}>
              <option value="">Pick one</option>
              {props.to.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
      </div>
      {text && <p className="rule-text">{text}</p>}
      <p className="hint">{props.hint}</p>
    </div>
  );
}

function TextPicks(props: { label: string; count: number; values: string[]; onChange: (v: string[]) => void; hint?: string }) {
  const vals = Array.from({ length: props.count }, (_, i) => props.values[i] ?? '');
  return (
    <div className="pick">
      <div className="pick-head"><b>{props.label}</b><span className="count">{vals.filter((v) => v.trim()).length} / {props.count}</span></div>
      {props.hint && <p className="hint">{props.hint}</p>}
      {vals.map((v, i) => (
        <input key={i} className="field" value={v} placeholder={`${props.label} ${i + 1}`} aria-label={`${props.label} ${i + 1}`}
          onChange={(e) => props.onChange(vals.map((x, j) => (j === i ? e.target.value : x)))} />
      ))}
    </div>
  );
}

function AsiStep({ c, d, set }: StepProps) {
  const { mode, abilities } = d.asi;
  const after = scoresAfter(c, d);
  const feats = featOptions(c, d);
  const chosen = feats.find((f) => f.feat.id === d.asi.featId);
  const setAsi = (a: Partial<LevelDraft['asi']>) => set({ ...d, asi: { ...d.asi, ...a } });
  const tap = (a: Ability) => {
    if (mode === 'two') setAsi({ abilities: [a] });
    else if (abilities.includes(a)) setAsi({ abilities: abilities.filter((x) => x !== a) });
    else setAsi({ abilities: [...abilities, a].slice(-2) });
  };
  const caster = c.spellcasting.ability;
  return (
    <div className="step">
      <div className="seg" role="group" aria-label="Improvement">
        {(['two', 'split', 'feat'] as const).map((m) => (
          <button key={m} type="button" className={mode === m ? 'on' : ''} onClick={() => setAsi({ mode: m, abilities: [] })}>
            {m === 'two' ? '+2 to one' : m === 'split' ? '+1 to two' : epicBoonDue(c, d) ? 'Boon or feat' : 'Feat'}
          </button>
        ))}
      </div>
      {mode !== 'feat' && (
        <>
          <div className="lv-scores">
            {ABILITIES.map((a) => {
              const full = c.abilities[a.id] >= 20;
              return (
                <button key={a.id} type="button" className={after[a.id] !== c.abilities[a.id] ? 'up' : ''} disabled={full} onClick={() => tap(a.id)} aria-label={`${a.name} ${c.abilities[a.id]}`}>
                  <small>{a.id.toUpperCase()}</small><b>{after[a.id]}</b>
                </button>
              );
            })}
          </div>
          <p className="hint">
            {mode === 'two' ? 'Tap a score to raise it by 2' : 'Tap two scores to raise each by 1'} (max 20).
            {ABILITIES.filter((a) => after[a.id] !== c.abilities[a.id]).map((a) => ` ${a.id.toUpperCase()} ${c.abilities[a.id]} → ${after[a.id]}${modifier(after[a.id]) !== modifier(c.abilities[a.id]) ? ` (modifier ${signed(modifier(after[a.id]))})` : ''}.`).join('')}
            {caster && after[caster] !== c.abilities[caster] && modifier(after[caster]) !== modifier(c.abilities[caster]) ? ' Your spell save DC and attack go up by 1.' : ''}
          </p>
        </>
      )}
      {mode === 'feat' && (
        <>
          {feats.map(({ feat, ok, need }) => (
            <button key={feat.id} type="button" className={`lv-card ${d.asi.featId === feat.id ? 'on' : ''} ${ok ? '' : 'off'}`} disabled={!ok} aria-pressed={d.asi.featId === feat.id}
              onClick={() => setAsi({ featId: feat.id, answers: d.asi.featId === feat.id ? d.asi.answers : noAnswers() })}>
              <span className="row"><b className="grow">{feat.name}</b><BookTag book={feat.book} />{feat.type === 'epic-boon' && <span className="tag gold">Epic Boon</span>}{!ok && <span className="tag bad">needs {need}</span>}</span>
              <small className="clamp">{feat.desc}</small>
            </button>
          ))}
          {chosen && <RaisePick ask={chosen.feat} answers={d.asi.answers} scores={c.abilities} onChange={(answers) => setAsi({ answers })} />}
          {chosen && <FeatAsk c={c} ask={chosen.feat} answers={d.asi.answers} taken={featTaken(c, d)} onChange={(answers) => setAsi({ answers })} />}
          {chosen && <section className="card"><p className="rule-text">{chosen.feat.desc}</p></section>}
          <p className="hint">More feats come from books you import under Settings › Library.</p>
        </>
      )}
    </div>
  );
}

function SpellsStep({ c, d, set }: StepProps) {
  const srd = SRD[c.edition];
  const spell = (id: string) => srd.spells.find((s) => s.id === id);
  const sw = spellSwapOptions(c, d);
  const named = (name: string, lv: number) => `${name} · ${LEVEL_LABEL[lv]}`;
  return (
    <div className="step">
      {levelSpellGroups(c, d).map((g) => (
        <section key={g.key} className="card">
          <ChipPick label={`${g.label}: pick ${g.count}`} count={g.count} hint={g.hint}
            options={[...(d.spells[g.key] ?? []), ...spellGroupOptions(c, d, g).filter((o) => !(d.spells[g.key] ?? []).includes(o))].sort((a, b) => g.options.indexOf(a) - g.options.indexOf(b))}
            selected={d.spells[g.key] ?? []} book={(id) => spell(id)?.book}
            name={(id) => { const s = spell(id); return s ? `${s.name}${s.level ? ` · ${LEVEL_LABEL[s.level]}` : ''}` : id; }}
            detail={(id) => { const s = spell(id); return s ? <><p className="small muted">{LEVEL_LABEL[s.level]} {s.school} · {s.castingTime} · {s.range} · {s.duration}</p><p className="rule-text">{s.desc}</p>{s.book && <p className="hint">{bookLine(s)}</p>}</> : null; }}
            onChange={(v) => set({ ...d, spells: { ...d.spells, [g.key]: v } })} />
        </section>
      ))}
      {sw && (
        <section className="card">
          <Swap title="Swap a spell (optional)" from={sw.from.map((s) => [s.id, named(s.name, s.level)])} to={sw.to.map((id) => { const s = spell(id)!; return [id, named(s.name, s.level)]; })}
            value={d.spellSwap} onChange={(v) => set({ ...d, spellSwap: v })} about={(id) => spell(id)?.desc ?? ''}
            hint={`Whenever you gain a ${sw.cls} level you can replace one ${sw.cls} spell with another of level ${sw.max === 1 ? '1' : `1 to ${sw.max}`}.`} />
        </section>
      )}
    </div>
  );
}

function Review({ c, d }: StepProps) {
  const ready = levelSteps(c, d).filter((s) => s !== 'review').every((s) => levelStepIssues(c, d, s).length === 0);
  const next = useMemo(() => (ready ? applyLevelUp(c, d) : null), [c, d, ready]);
  if (!next) return <p className="hint">Finish the earlier steps to see what changes.</p>;
  return (
    <div className="step">
      <section className="card lv-review">
        {levelChanges(c, next).map((x) => (
          <div key={x.label} className="li">
            <span>{x.label}</span>
            <span>{x.from !== undefined && x.from !== x.to ? <>{x.from} → </> : null}<span className="plus">{x.to}</span></span>
          </div>
        ))}
      </section>
      <p className="hint">After leveling, the Level up menu on the sheet offers “Undo” until you level again.</p>
      <p className="hint credit">{SRD_CREDIT}</p>
    </div>
  );
}
