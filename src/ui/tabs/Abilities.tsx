import { ABILITIES, checkBonus, modifier, passive, saveBonus, signed, SKILLS, skillBonus } from '../../lib/rules';
import type { Ability, ProfLevel } from '../../lib/types';
import { Area, Check, NumInput, Section, TextInput } from '../fields';
import type { TabProps } from '../types';
import { Popover, usePopover } from '../Popover';
import { RollButton, useDice } from '../dice/Dice';
import type { Character } from '../../lib/types';

const KINDS = [['armor', 'Armor'], ['weapon', 'Weapons'], ['tool', 'Tools'], ['language', 'Languages']] as const;

/** Armor, weapon, tool and language proficiencies as chips; tap one to see where it came from. */
function OtherProfs(props: { sources: Record<string, string[]>; open: (k: string, e: React.MouseEvent<HTMLElement>) => void; openKey: string | null }) {
  return (
    <div className="other-profs">
      {KINDS.map(([kind, label]) => {
        const keys = Object.keys(props.sources).filter((k) => k.startsWith(`${kind}:`));
        if (!keys.length) return null;
        return (
          <div key={kind} className="row wrap">
            <span className="small muted kind">{label}</span>
            {keys.map((k) => (
              <button key={k} type="button" className={props.openKey === k ? 'chip on' : 'chip'} onClick={(e) => props.open(k, e)}>
                {k.slice(kind.length + 1)}{props.sources[`expertise:${k.slice(kind.length + 1)}`] ? ' ◉' : ''}
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** What a proficiency popover says. */
function SourceText({ c, k }: { c: Character; k: string }) {
  const src = c.profSources ?? {};
  const name = k.slice(k.indexOf(':') + 1);
  const from = src[k] ?? [];
  const expertise = src[`expertise:${name}`] ?? [];
  if (!from.length) return <p>Not proficient.</p>;
  return (
    <>
      <p><b>Proficient</b> from {from.join(', ')}.</p>
      {expertise.length > 0 && <p><b>Expertise</b> from {expertise.join(', ')}.</p>}
    </>
  );
}

const PROF_MARK = ['○', '●', '◉'];
const PROF_NAME = ['Not proficient', 'Proficient', 'Expertise'];

export function AbilitiesTab({ c, edit }: TabProps) {
  const locked = !!c.locked;
  const pop = usePopover<string>();
  const { roll } = useDice();
  return (
    <>

      <Section title="Ability scores">
        <div className="abilities">
          {ABILITIES.map((a) => (
            <div key={a.id} className="ability" data-ab={a.id}>
              <RollButton className="ab-roll" label={`${a.name} check`} onTap={() => roll({ kind: 'check', label: `${a.name} check`, bonus: checkBonus(c, a.id, 0), ability: a.id })}>
                <span className="ab-name">{a.id.toUpperCase()}</span>
                <b className="ab-mod">{signed(modifier(c.abilities[a.id]))}</b>
              </RollButton>
              {locked
                ? <span className="ab-score">{c.abilities[a.id]}</span>
                : <NumInput value={c.abilities[a.id]} min={1} max={30} width={44} label={a.name} onChange={(v) => edit((d) => { d.abilities[a.id] = v; })} />}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Saving throws">
        <ul className="checks">
          {ABILITIES.map((a) => {
            const prof = c.saveProfs.includes(a.id);
            return (
              <li key={a.id}>
                {locked ? (
                  <RollButton className="prof-row" onTap={() => roll({ kind: 'save', label: `${a.name} save`, bonus: saveBonus(c, a.id), ability: a.id })}
                    onLong={(el) => pop.openAt(`save:${a.id}`, el)} expanded={pop.key === `save:${a.id}`}>
                    <span className="prof">{PROF_MARK[prof ? 1 : 0]}</span><b>{signed(saveBonus(c, a.id))}</b> {a.name}
                  </RollButton>
                ) : (
                  <>
                    <button type="button" className="prof" title={prof ? 'Proficient' : 'Not proficient'}
                      onClick={() => edit((d) => { d.saveProfs = prof ? d.saveProfs.filter((x) => x !== a.id) : [...d.saveProfs, a.id as Ability]; })}>
                      {PROF_MARK[prof ? 1 : 0]}
                    </button>
                    <RollButton className="prof-row" onTap={() => roll({ kind: 'save', label: `${a.name} save`, bonus: saveBonus(c, a.id), ability: a.id })}>
                      <b>{signed(saveBonus(c, a.id))}</b> {a.name}
                    </RollButton>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Skills" actions={locked ? undefined : <Check label="Jack of All Trades" checked={c.jackOfAllTrades} onChange={(v) => edit((d) => { d.jackOfAllTrades = v; })} />}>
        {!locked && <p className="hint">Tap the circle: proficient, then expertise, then off.</p>}
        <ul className="checks skills">
          {SKILLS.map((s) => {
            const p = (c.skills[s.id] ?? 0) as ProfLevel;
            return (
              <li key={s.id}>
                {locked ? (
                  <RollButton className="prof-row" onTap={() => roll({ kind: 'check', label: `${s.name} check`, bonus: skillBonus(c, s.id), ability: s.ability, skill: s.id })}
                    onLong={(el) => pop.openAt(`skill:${s.id}`, el)} expanded={pop.key === `skill:${s.id}`}>
                    <span className="prof">{PROF_MARK[p]}</span><b>{signed(skillBonus(c, s.id))}</b> {s.name} <small>({s.ability.toUpperCase()})</small>
                  </RollButton>
                ) : (
                  <>
                    <button type="button" className="prof" title={PROF_NAME[p]} onClick={() => edit((d) => { d.skills[s.id] = ((p + 1) % 3) as ProfLevel; })}>{PROF_MARK[p]}</button>
                    <RollButton className="prof-row" onTap={() => roll({ kind: 'check', label: `${s.name} check`, bonus: skillBonus(c, s.id), ability: s.ability, skill: s.id })}>
                      <b>{signed(skillBonus(c, s.id))}</b> {s.name} <small>({s.ability.toUpperCase()})</small>
                    </RollButton>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <div className="passives">
          Passive Perception&nbsp;<b>{passive(c, 'perception')}</b> · Investigation&nbsp;<b>{passive(c, 'investigation')}</b> · Insight&nbsp;<b>{passive(c, 'insight')}</b>
        </div>
      </Section>

      <Section title="Other proficiencies">
        {locked && c.profSources
          ? <OtherProfs sources={c.profSources} open={pop.open} openKey={pop.key} />
          : locked ? <p className="pre">{c.otherProfs}</p> : <Area label="Armor, weapons, tools, languages" value={c.otherProfs} onChange={(v) => edit((d) => { d.otherProfs = v; })} rows={3} />}
      </Section>
      {pop.key && pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close}>
          <SourceText c={c} k={pop.key} />
        </Popover>
      )}
    </>
  );
}

/** Rules, species, background and class. Lives on the Features page. */
export function CharacterSection({ c, edit }: Pick<TabProps, 'c' | 'edit'>) {
    return c.locked ? (
        <Section title="Character">
          <dl className="facts">
            <dt>Rules</dt><dd>D&amp;D 5e {c.edition}</dd>
            <dt>{c.edition === '2014' ? 'Race' : 'Species'}</dt><dd>{c.species}</dd>
            <dt>Background</dt><dd>{c.background}</dd>
            <dt>Class</dt><dd>{c.classes.map((k) => `${k.name} ${k.level} (d${k.hitDie})`).join(' / ')}</dd>
          </dl>
          <p className="hint">Set by the creator and by Level up.</p>
        </Section>
      ) : (
      <Section title="Character">
        <div className="grid2">
          <label className="field"><span>Rules</span>
            <select value={c.edition} onChange={(e) => edit((d) => { d.edition = e.target.value as '2014' | '2024'; })}>
              <option value="2024">D&amp;D 5e 2024</option>
              <option value="2014">D&amp;D 5e 2014</option>
            </select>
          </label>
          <label className="field"><span>Species</span><TextInput value={c.species} onChange={(v) => edit((d) => { d.species = v; })} label="Species" /></label>
          <label className="field"><span>Background</span><TextInput value={c.background} onChange={(v) => edit((d) => { d.background = v; })} label="Background" /></label>
        </div>
        <table className="list">
          <thead><tr><th>Class</th><th>Level</th><th>Hit die</th><th aria-label="Remove" /></tr></thead>
          <tbody>
            {c.classes.map((k, i) => (
              <tr key={i}>
                <td><TextInput value={k.name} onChange={(v) => edit((d) => { d.classes[i].name = v; })} label="Class" /></td>
                <td><NumInput value={k.level} min={1} max={20} width={44} label="Level" onChange={(v) => edit((d) => { d.classes[i].level = v; })} /></td>
                <td>
                  <select value={k.hitDie} aria-label="Hit die" onChange={(e) => edit((d) => { d.classes[i].hitDie = Number(e.target.value); })}>
                    {[6, 8, 10, 12].map((h) => <option key={h} value={h}>d{h}</option>)}
                  </select>
                </td>
                <td>{c.classes.length > 1 && <button type="button" className="mini" aria-label="Remove class" onClick={() => edit((d) => { d.classes.splice(i, 1); })}>×</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="add" onClick={() => edit((d) => { d.classes.push({ name: '', level: 1, hitDie: 8, hitDiceUsed: 0 }); })}>+ Multiclass</button>
      </Section>
      );
}
