import { useMemo, useState } from 'react';
import { buildCharacter, cleanDraft, stepIssues, stepName, steps, type Draft, type StepId } from '../../lib/creation';
import { ABILITIES, acBreakdown, attackDamage, attackToHit, initiative, modifier, saveBonus, signed, SKILLS, skillBonus } from '../../lib/rules';
import { SRD_CREDIT } from '../../lib/srd';
import type { Character } from '../../lib/types';
import { AbilitiesStep, BackgroundStep, BasicsStep, ClassStep, EquipmentStep, ProficienciesStep, SpeciesStep, SpellsStep, type StepProps } from './Steps';
import { useStepInView } from './useStepInView';
import { useBack } from '../back';

const VIEWS: Record<Exclude<StepId, 'review'>, (p: StepProps) => JSX.Element> = {
  basics: BasicsStep, class: ClassStep, species: SpeciesStep, background: BackgroundStep, abilities: AbilitiesStep,
  proficiencies: ProficienciesStep, equipment: EquipmentStep, spells: SpellsStep,
};

export function Wizard(props: {
  draft: Draft;
  step: StepId;
  onChange: (d: Draft, step: StepId) => void;
  onCancel: () => void;
  onDiscard: () => void;
  onCreate: (c: Character) => void;
}) {
  const { draft: d, onChange, onCancel, onCreate } = props;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const list = steps(d);
  const step = list.includes(props.step) ? props.step : list[0];
  const index = list.indexOf(step);
  const issues = stepIssues(d, step);
  // A step can be opened once every step before it is complete.
  const reachable = (i: number) => list.slice(0, i).every((s) => stepIssues(d, s).length === 0);
  const set = (next: Draft) => onChange(cleanDraft(next), step);
  const go = (s: StepId) => { onChange(d, s); window.scrollTo?.(0, 0); };
  // The phone's Back button goes to the step before, like the Back button on the page.
  useBack(() => go(list[index - 1]), index > 0);
  const stepper = useStepInView(step);
  const View = step === 'review' ? null : VIEWS[step];

  return (
    <div className="page wizard">
      <div className="wiz-head">
        <div className="row wiz-top">
          <button type="button" className="ghost wiz-back" onClick={onCancel} title="Your choices are kept" aria-label="Back to characters">‹<span className="wide-only"> Characters</span></button>
          <h2 className="grow">New character <span className={`badge ed${d.edition}`}>{d.edition}</span></h2>
          {!confirmDiscard && <button type="button" className="ghost small" onClick={() => setConfirmDiscard(true)}>Discard</button>}
        </div>
        {confirmDiscard && (
          <div className="row small wiz-discard">
            <span className="grow">Discard this character?</span>
            <button type="button" className="danger" onClick={props.onDiscard}>Discard</button>
            <button type="button" className="ghost" onClick={() => setConfirmDiscard(false)}>Keep</button>
          </div>
        )}
        <ol className="stepper" ref={stepper}>
          {list.map((s, i) => {
            const done = stepIssues(d, s).length === 0;
            return (
              <li key={s}>
                <button type="button" className={`${s === step ? 'on' : ''} ${done && i < index ? 'done' : ''}`} disabled={!reachable(i)} onClick={() => go(s)}>
                  <span className="n">{done && s !== step && i < index ? '✓' : i + 1}</span> {stepName(d, s)}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <h2 className="step-title">{stepName(d, step)}</h2>
      {View ? <View d={d} set={set} /> : <Review d={d} />}

      <div className="wiz-foot">
        {issues.length > 0 && <ul className="issues">{issues.map((x, i) => <li key={i}>{x}</li>)}</ul>}
        <div className="row">
          <button type="button" className="ghost" disabled={index === 0} onClick={() => go(list[index - 1])}>Back</button>
          <span className="grow" />
          {step === 'review'
            ? <button type="button" className="primary" disabled={issues.length > 0} onClick={() => onCreate(buildCharacter(d))}>Create character</button>
            : <button type="button" className="primary" disabled={issues.length > 0} onClick={() => go(list[index + 1])}>Next: {stepName(d, list[index + 1])}</button>}
        </div>
      </div>
    </div>
  );
}

function Review({ d }: { d: Draft }) {
  const ready = steps(d).filter((s) => s !== 'review').every((s) => stepIssues(d, s).length === 0);
  const c = useMemo(() => (ready ? buildCharacter(d) : null), [d, ready]);
  if (!c) return <p className="hint">Finish the earlier steps to see your character.</p>;
  const skills = SKILLS.filter((s) => c.skills[s.id]);
  return (
    <div className="step review">
      <section className="card">
        <h3>{c.name}</h3>
        <p className="sub-line">{c.species} · {c.classes[0].name} 1 · {c.background}</p>
        <div className="stats">
          <div className="stat"><span>HP</span><b>{c.hp.max}</b></div>
          <div className="stat"><span>AC</span><b>{c.ac}</b></div>
          <div className="stat"><span>Init</span><b>{signed(initiative(c))}</b></div>
          <div className="stat"><span>Speed</span><b>{c.speed}</b></div>
        </div>
        <p className="hint">AC: {acBreakdown(c).parts.map((x) => `${x.label} ${x.value}`).join(', ')}{c.defenses.resistances ? ` · Resistant to ${c.defenses.resistances}` : ''}</p>
        <div className="abilities">
          {ABILITIES.map((a) => (
            <div key={a.id} className="ability">
              <span className="ab-name">{a.id.toUpperCase()}</span>
              <b className="ab-mod">{signed(modifier(c.abilities[a.id]))}</b>
              <span>{c.abilities[a.id]}</span>
              <small className={c.saveProfs.includes(a.id) ? 'save on' : 'save'}>save {signed(saveBonus(c, a.id))}</small>
            </div>
          ))}
        </div>
      </section>
      <section className="card">
        <h3>Skills</h3>
        <p>{skills.map((s) => `${s.name} ${signed(skillBonus(c, s.id))}${c.skills[s.id] === 2 ? ' (expertise)' : ''}`).join(' · ')}</p>
        <p className="pre small">{c.otherProfs}</p>
      </section>
      {c.attacks.length > 0 && (
        <section className="card">
          <h3>Attacks</h3>
          <ul className="plain">{c.attacks.map((a) => <li key={a.id}><b>{a.name}</b> {signed(attackToHit(c, a.id))} to hit, {attackDamage(c, a.id)} {a.damageType}{a.mastery ? ` · ${a.mastery}` : ''}{a.proficient ? '' : ' (not proficient)'}</li>)}</ul>
        </section>
      )}
      {c.spells.length > 0 && (
        <section className="card">
          <h3>Spells</h3>
          <p><b>Cantrips:</b> {c.spells.filter((s) => s.level === 0).map((s) => s.name).join(', ') || '—'}</p>
          <p><b>Level 1:</b> {c.spells.filter((s) => s.level === 1).map((s) => `${s.name}${s.prepared ? '' : ' (in spellbook)'}`).join(', ') || '—'}</p>
        </section>
      )}
      <section className="card">
        <h3>Features</h3>
        <p>{c.features.map((f) => f.name).join(' · ')}</p>
      </section>
      <section className="card">
        <h3>Equipment</h3>
        <p>{c.items.map((i) => (i.qty > 1 ? `${i.name} ×${i.qty}` : i.name)).join(', ')}</p>
        <p><b>{c.coins.gp} GP{c.coins.sp ? ` ${c.coins.sp} SP` : ''}</b></p>
      </section>
      <p className="hint credit">{SRD_CREDIT}</p>
    </div>
  );
}
