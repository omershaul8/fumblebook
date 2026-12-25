import { useEffect, useMemo, useState } from 'react';
import {
  asSpirit, avatarFor, blockInit, blockMod, blockSave, blockSkill, damageFollower, emptyBlock, endedSummons, findMonsters,
  fromMonster, healFollower, KIND_NAMES, monsterTypes, newFollower, newHireling, setFollowerTemp, setSteedLanguage, SPIRITS, spiritTypes, spokenLanguages, steedLanguage, srdMonster, summon,
  summonSpells, type Monster, type SummonSpell,
} from '../../lib/followers';
import { pressKey, type PadKey } from '../../lib/hpPad';
import { ABILITIES, CONDITIONS, signed, SKILLS } from '../../lib/rules';
import { FOLLOWER_KINDS, type BlockAction, type BlockEntry, type Character, type Edition, type Follower, type FollowerKind, type StatBlock } from '../../lib/types';
import { RollButton, useDice } from '../dice/Dice';
import { Area, NumInput, TextInput } from '../fields';
import { Icon } from '../icons';
import { Cropper, PickImage } from '../Portrait';
import type { Edit, TabProps } from '../types';
import { BookTag, SourceFilter } from '../library/BookTag';
import { scrimClose } from '../outside';
import { useBack } from '../back';

type FEdit = (fn: (f: Follower) => void) => void;

function Avatar({ f, className = 'ally-av' }: { f: Follower; className?: string }) {
  return f.photo
    ? <span className={`${className} photo`} aria-hidden><img src={f.photo} alt="" /></span>
    : <span className={className} aria-hidden>{avatarFor(f)}</span>;
}

const hpFrac = (f: Follower) => (f.hp.max > 0 ? Math.max(0, Math.min(1, f.hp.current / f.hp.max)) : 0);

function subline(f: Follower): string {
  if (!f.block) return [KIND_NAMES[f.kind], f.role, f.pay].filter(Boolean).join(' · ');
  const base = f.srdId || f.spell ? f.block.name : '';
  const spell = f.spell ? `${f.spell.name}${f.spell.level ? ` (${ordinal(f.spell.level)})` : ''}` : KIND_NAMES[f.kind].toLowerCase();
  const fly = /fly (\d+)/.exec(f.block.speed);
  return [base !== f.name ? base : '', spell, `AC ${f.block.ac}`, fly ? `fly ${fly[1]} ft` : ''].filter(Boolean).join(' · ');
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

export function AlliesTab({ c, edit }: TabProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [hpFor, setHpFor] = useState<string | null>(null);
  const list = c.followers ?? [];
  const ended = endedSummons(c);
  const editF = (id: string): FEdit => (fn) => edit((d) => { const f = d.followers?.find((x) => x.id === id); if (f) fn(f); });
  const hpF = list.find((f) => f.id === hpFor);

  return (
    <>
      {ended.length > 0 && (
        <div className="conc-banner" role="status">
          <span className="conc-dot" aria-hidden>◉</span>
          <div className="grow"><span className="muted small">Concentration ended</span><b>{ended.map((f) => f.name).join(', ')} {ended.length === 1 ? 'vanishes' : 'vanish'}</b></div>
          <button type="button" className="danger" onClick={() => edit((d) => { const gone = new Set(ended.map((f) => f.id)); d.followers = (d.followers ?? []).filter((f) => !gone.has(f.id)); })}>Dismiss</button>
          <button type="button" className="ghost" onClick={() => edit((d) => { for (const f of d.followers ?? []) if (ended.some((e) => e.id === f.id) && f.spell) f.spell.concentration = false; })}>Keep</button>
        </div>
      )}
      <section className="card">
        <div className="card-head">
          <h3>Allies</h3>
          <button type="button" className="chip add" onClick={() => setAdding(true)}>+ Follower</button>
        </div>
        {list.length === 0 && <EmptyAllies onAdd={() => setAdding(true)} />}
        <ul className="plain allies">
          {list.map((f) => openId === f.id
            ? <li key={f.id}><FollowerCard f={f} edition={c.edition} languages={spokenLanguages(c)} editF={editF(f.id)} onClose={() => setOpenId(null)} onHp={() => setHpFor(f.id)}
                onRemove={() => { edit((d) => { d.followers = (d.followers ?? []).filter((x) => x.id !== f.id); }); setOpenId(null); }} /></li>
            : (
              <li key={f.id}>
                <button type="button" className="ally-row" onClick={() => setOpenId(f.id)}>
                  <Avatar f={f} />
                  <span className="grow ally-info">
                    <span className="row"><b className="grow ally-name">{f.name}</b>{f.spell?.concentration && <span className="tag purple">concentration</span>}</span>
                    <small>{subline(f)}</small>
                    {f.block && <span className={hpFrac(f) <= 0.25 ? 'char-hp low' : 'char-hp'}><i style={{ width: `${hpFrac(f) * 100}%` }} /></span>}
                  </span>
                  {f.block && <span className="ally-hp"><b>{f.hp.current}</b><small>of {f.hp.max}{f.hp.temp ? ` +${f.hp.temp}` : ''}</small></span>}
                </button>
              </li>
            ))}
        </ul>
      </section>
      {adding && <AddFollowerSheet c={c} edit={edit} onClose={() => setAdding(false)} onAdded={(id) => { setOpenId(id); setAdding(false); }} />}
      {hpF && <FollowerHp f={hpF} editF={editF(hpF.id)} onClose={() => setHpFor(null)} />}
    </>
  );
}

// ---------- the full card ----------

function FollowerCard({ f, edition, languages, editF, onClose, onHp, onRemove }: { f: Follower; edition: Edition; languages: string[]; editF: FEdit; onClose: () => void; onHp: () => void; onRemove: () => void }) {
  const { roll } = useDice();
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const b = f.block;
  const who = { conditions: f.conditions };
  const label = (s: string) => `${f.name}: ${s}`;

  if (photoFile) {
    return <div className="card ally-card"><b className="ally-name">Picture for {f.name}</b><Cropper file={photoFile} onCancel={() => setPhotoFile(null)} onDone={(url) => { editF((x) => { x.photo = url; }); setPhotoFile(null); }} /></div>;
  }
  if (editing && b) return <CustomForm initial={f} onCancel={() => setEditing(false)} onSave={(next) => { editF((x) => { x.name = next.name; x.kind = next.kind; x.block = next.block; x.hp.max = next.hp.max; x.hp.current = Math.min(x.hp.current, next.hp.max); }); setEditing(false); }} />;

  return (
    <div className="card ally-card">
      <div className="row">
        <span className="ally-pick">
          <PickImage className="ally-av-btn" label={f.photo ? `Change ${f.name}'s picture` : `Add a picture for ${f.name}`} onPick={setPhotoFile}><Avatar f={f} /></PickImage>
          <span className="ally-cam" aria-hidden><Icon name="camera" size={12} /></span>
        </span>
        <div className="grow ally-info">
          <b className="ally-name">{f.name}</b>
          <small>{b ? [b.name !== f.name ? b.name : '', `${b.size} ${b.type}`, KIND_NAMES[f.kind].toLowerCase() + (f.spell ? ` (${f.spell.name}${f.spell.level ? `, ${ordinal(f.spell.level)}` : ''})` : '')].filter(Boolean).join(' · ') : subline(f)}</small>
        </div>
        <button type="button" className="mini" onClick={onClose} aria-label="Close">×</button>
      </div>

      {b && (
        <>
          <div className="ally-stats">
            <div className="stat"><b>{b.ac}</b><span>AC{b.acNote ? '*' : ''}</span></div>
            <button type="button" className="stat" onClick={onHp} aria-label="Change hit points"><b>{f.hp.current}/{f.hp.max}{f.hp.temp ? <small className="temp"> +{f.hp.temp}</small> : null}</b><span>HP · tap</span></button>
            <RollButton className="stat" label={label('Initiative')} onTap={() => roll({ kind: 'initiative', label: label('Initiative'), bonus: blockInit(b), ability: 'dex', who })}><b>{signed(blockInit(b))}</b><span>Init</span></RollButton>
          </div>
          {spiritTypes(edition, f).length > 0 && (
            <div className="row wrap chips" role="group" aria-label="Creature type">
              <span className="muted small">Creature type</span>
              {spiritTypes(edition, f).map((t) => { const on = b.type === t.toLowerCase(); return <button key={t} type="button" className={on ? 'chip on' : 'chip'} aria-pressed={on} onClick={() => editF((x) => { Object.assign(x, asSpirit(edition, x, t)); })}>{t}</button>; })}
            </div>
          )}
          {steedLanguage(f) !== null && (
            <div className="row wrap chips" role="group" aria-label="Language it understands">
              <span className="muted small">Understands</span>
              {languages.map((l) => { const on = steedLanguage(f) === l; return <button key={l} type="button" className={on ? 'chip on' : 'chip'} aria-pressed={on} onClick={() => editF((x) => { Object.assign(x, setSteedLanguage(x, on ? '' : l)); })}>{l}</button>; })}
              {!languages.length && <span className="small">one language you speak (add yours under Other proficiencies)</span>}
            </div>
          )}
          <p className="small"><span className="muted">Speed</span> {b.speed}</p>
          <div className="ally-abilities">
            {ABILITIES.map((a) => (
              <RollButton key={a.id} className="ally-ab" label={label(`${a.name} check`)} onTap={() => roll({ kind: 'check', label: label(`${a.name} check`), bonus: blockMod(b, a.id), ability: a.id, who })}>
                <span>{a.id.toUpperCase()}</span><b>{signed(blockMod(b, a.id))}</b><small>{b.scores[ABILITIES.indexOf(a)]}</small>
              </RollButton>
            ))}
          </div>
          <div className="row wrap chips">
            <span className="muted small">Saves</span>
            {ABILITIES.map((a) => (
              <RollButton key={a.id} className={b.saves?.[a.id] !== undefined ? 'chip on' : 'chip'} label={label(`${a.name} save`)} onTap={() => roll({ kind: 'save', label: label(`${a.name} save`), bonus: blockSave(b, a.id), ability: a.id, who })}>
                {a.id.toUpperCase()} {signed(blockSave(b, a.id))}
              </RollButton>
            ))}
          </div>
          {b.skills && Object.keys(b.skills).length > 0 && (
            <div className="row wrap chips">
              <span className="muted small">Skills</span>
              {Object.keys(b.skills).map((id) => {
                const s = SKILLS.find((k) => k.id === id);
                const name = s?.name ?? id;
                return <RollButton key={id} className="chip on" label={label(name)} onTap={() => roll({ kind: 'check', label: label(name), bonus: blockSkill(b, id), ability: s?.ability, who })}>{name} {signed(blockSkill(b, id))}</RollButton>;
              })}
            </div>
          )}
          <dl className="ally-facts">
            {b.acNote && <><dt>Armor</dt><dd>{b.acNote}</dd></>}
            {b.vul && <><dt>Vulnerable</dt><dd>{b.vul}</dd></>}
            {b.res && <><dt>Resistant</dt><dd>{b.res}</dd></>}
            {b.imm && <><dt>Immune</dt><dd>{b.imm}</dd></>}
            {b.condImm && <><dt>Condition immune</dt><dd>{b.condImm}</dd></>}
            {b.senses && <><dt>Senses</dt><dd>{b.senses}</dd></>}
            {b.languages && <><dt>Languages</dt><dd>{b.languages}</dd></>}
            <dt>CR</dt><dd>{b.cr}{b.pb ? ` · proficiency +${b.pb}` : ''}</dd>
          </dl>

          <Actions title="Actions" list={b.actions} f={f} open />
          {b.bonus && b.bonus.length > 0 && <Actions title="Bonus actions" list={b.bonus} f={f} open />}
          {b.reactions && b.reactions.length > 0 && <Actions title="Reactions" list={b.reactions} f={f} />}
          {b.traits.length > 0 && <Actions title="Traits" list={b.traits} f={f} />}
          {b.legendary && b.legendary.length > 0 && <Actions title="Legendary actions" list={b.legendary} f={f} />}
        </>
      )}

      {!b && (
        <div className="row wrap">
          <TextInput label="Job" value={f.role ?? ''} onChange={(v) => editF((x) => { x.role = v; })} placeholder="Guard, porter…" />
          <TextInput label="Pay" value={f.pay ?? ''} onChange={(v) => editF((x) => { x.pay = v; })} placeholder="2 sp/day" />
        </div>
      )}

      <div className="row wrap chips">
        <span className="muted small">Conditions</span>
        {f.conditions.map((k) => <button key={k} type="button" className="chip cond" onClick={() => editF((x) => { x.conditions = x.conditions.filter((y) => y !== k); })} aria-label={`Remove ${k}`}>{k} ×</button>)}
        <select className="chip-select" value="" aria-label="Add condition" onChange={(e) => { const v = e.target.value; if (v) editF((x) => { x.conditions = [...x.conditions, v]; }); }}>
          <option value="">+ Condition</option>
          {CONDITIONS.filter((k) => !f.conditions.includes(k)).map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>

      <div className="row wrap">
        <TextInput label="Name" value={f.name} onChange={(v) => editF((x) => { x.name = v; })} />
        <label className="field"><span>Role</span>
          <select value={f.kind} onChange={(e) => editF((x) => { x.kind = e.target.value as FollowerKind; })}>
            {FOLLOWER_KINDS.map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}
          </select>
        </label>
      </div>
      <Area label="Notes" rows={2} value={f.notes} onChange={(v) => editF((x) => { x.notes = v; })} />

      <div className="row">
        {b && !f.srdId && !f.spell && <button type="button" className="ghost" onClick={() => setEditing(true)}>Edit stats</button>}
        {f.photo && <button type="button" className="ghost" onClick={() => editF((x) => { delete x.photo; })}>Remove picture</button>}
        <span className="grow" />
        {confirm ? (
          <>
            <span className="muted small">Remove {f.name}?</span>
            <button type="button" className="danger" onClick={onRemove}>Remove</button>
            <button type="button" className="ghost" onClick={() => setConfirm(false)}>Cancel</button>
          </>
        ) : <button type="button" className="ghost" onClick={() => setConfirm(true)}>Remove</button>}
      </div>
    </div>
  );
}

/** A list of stat block entries; attacks roll to hit (and damage), damage and healing roll dice. */
function Actions({ title, list, f, open }: { title: string; list: (BlockEntry | BlockAction)[]; f: Follower; open?: boolean }) {
  const { roll } = useDice();
  const who = { conditions: f.conditions };
  return (
    <details className="ally-block" open={open}>
      <summary>{title}</summary>
      <ul className="plain">
        {list.map((a, i) => {
          const x = a as BlockAction;
          const label = `${f.name}: ${x.n}`;
          return (
            <li key={i} className="ally-action">
              <div className="row">
                <b className="grow">{x.n}</b>
                {x.atk !== undefined && (
                  <RollButton className="atk-hit" label={`Roll ${label}`} onTap={() => roll({ kind: 'attack', label, bonus: x.atk, damage: x.dmg, damageType: x.type, who })}>{signed(x.atk)}</RollButton>
                )}
                {x.dc !== undefined && <span className="tag gold">DC {x.dc}</span>}
                {x.dmg && (
                  <RollButton className="atk-dmg" label={`Roll ${label} ${x.type === 'healing' ? 'healing' : 'damage'}`} onTap={() => roll({ kind: 'damage', label: x.type === 'healing' ? `${label} healing` : label, damage: x.dmg, damageType: x.type })}>{x.dmg} {x.type}</RollButton>
                )}
              </div>
              <p className="small muted">{x.d}</p>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

// ---------- hit points pad ----------

const KEYS: { key: PadKey | 'temp'; label: string }[] = [
  ...'123456789'.split('').map((k) => ({ key: k as PadKey, label: k })),
  { key: 'temp', label: 'Temp' }, { key: '0', label: '0' }, { key: 'back', label: '⌫' },
];

function FollowerHp({ f, editF, onClose }: { f: Follower; editF: FEdit; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const n = Number(amount);
  const ready = amount !== '' && n > 0;
  const apply = (fn: (x: Follower) => Follower) => { editF((x) => { Object.assign(x, fn(x)); }); setAmount(''); };
  useBack(onClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) setAmount((a) => pressKey(a, e.key as PadKey));
      else if (e.key === 'Backspace') setAmount((a) => pressKey(a, 'back'));
      else if (e.key === 'Escape') onClose();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="scrim hp-scrim" onClick={onClose}>
      <div className="pad hp-pad" role="dialog" aria-label={`${f.name} hit points`} onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <p className="pad-now">{f.name}: {f.hp.current} / {f.hp.max} HP · Temp {f.hp.temp}</p>
        <div className={amount ? 'pad-amt' : 'pad-amt empty'} aria-live="polite">{amount || '0'}</div>
        <div className="keys">
          {KEYS.map(({ key, label }) => key === 'temp'
            ? <button key={key} type="button" className="key temp" disabled={!ready} onClick={() => apply((x) => setFollowerTemp(x, n))}>{label}</button>
            : <button key={key} type="button" className="key" onClick={() => setAmount((a) => pressKey(a, key))} aria-label={key === 'back' ? 'Delete digit' : label}>{label}</button>)}
        </div>
        <div className="pad-go">
          <button type="button" className="hurt" disabled={!ready} onClick={() => apply((x) => damageFollower(x, n))}>Damage</button>
          <button type="button" className="heal" disabled={!ready} onClick={() => apply((x) => healFollower(x, n))}>Heal</button>
        </div>
        {f.hp.current === 0 && <p className="hint center-text">{f.name} is at 0 HP. Summons and familiars disappear; others are dying or knocked out.</p>}
        <div className="pad-fine">
          <label>Current <NumInput value={f.hp.current} min={0} max={f.hp.max} label="Current HP" onChange={(v) => editF((x) => { x.hp.current = v; })} /></label>
          <label>Max <NumInput value={f.hp.max} min={1} label="Max HP" onChange={(v) => editF((x) => { x.hp.max = v; x.hp.current = Math.min(x.hp.current, v); })} /></label>
          <button type="button" className="ghost" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

// ---------- adding ----------

type Mode = 'spell' | 'creature' | 'custom' | 'hireling';
const CR_STEPS = [0, 0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30];
const crLabel = (n: number) => (n === 0.125 ? '1/8' : n === 0.25 ? '1/4' : n === 0.5 ? '1/2' : String(n));

function AddFollowerSheet({ c, edit, onClose, onAdded }: { c: Character; edit: Edit; onClose: () => void; onAdded: (id: string) => void }) {
  const spells = summonSpells(c.edition);
  const [mode, setMode] = useState<Mode>(spells.length ? 'spell' : 'creature');
  const add = (f: Follower) => {
    edit((d) => {
      d.followers = [...(d.followers ?? []), f];
      // Casting a concentration summon starts concentrating on it (ending any other concentration).
      if (f.spell?.concentration) d.spellcasting.concentration = f.spell.name;
    });
    onAdded(f.id);
  };

  useBack(onClose);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  return (
    <div className="scrim" {...scrimClose(onClose)}>
      <div className="pad add-sheet" role="dialog" aria-modal="true" aria-label="Add follower">
        <div className="grab" />
        <div className="row"><h3 className="grow sheet-title">Add follower</h3><button type="button" className="mini" onClick={onClose} aria-label="Close">×</button></div>
        <div className="seg" role="tablist">
          {([['spell', 'From a spell'], ['creature', 'Creature'], ['custom', 'Custom'], ['hireling', 'Hireling']] as const).map(([k, name]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{name}</button>
          ))}
        </div>
        {mode === 'spell' && <FromSpell c={c} spells={spells} onAdd={add} />}
        {mode === 'creature' && <FromCreature c={c} onAdd={add} />}
        {mode === 'custom' && <div className="add-scroll"><CustomForm onCancel={onClose} onSave={add} /></div>}
        {mode === 'hireling' && <HirelingForm onAdd={add} />}
      </div>
    </div>
  );
}

function FromSpell({ c, spells, onAdd }: { c: Character; spells: SummonSpell[]; onAdd: (f: Follower) => void }) {
  const known = new Set(c.spells.map((s) => s.name.toLowerCase()));
  const [id, setId] = useState(spells.find((s) => known.has(s.name.toLowerCase()))?.id ?? spells[0]?.id);
  const s = spells.find((x) => x.id === id)!;
  const [level, setLevel] = useState(s?.level ?? 1);
  const [spirit, setSpirit] = useState(SPIRITS[1]);
  useEffect(() => { if (s) setLevel(s.level); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <p className="hint">No summoning spells in the {c.edition} SRD.</p>;
  return (
    <div className="add-scroll">
      <div className="row wrap filter-chips">
        {spells.map((x) => <button key={x.id} type="button" className={x.id === id ? 'chip on' : 'chip'} onClick={() => setId(x.id)}>{x.name}{known.has(x.name.toLowerCase()) ? ' ★' : ''}</button>)}
      </div>
      <p className="hint">{s.name}: level {s.level}{s.concentration ? ', concentration' : ''}. {s.scaling ? 'The stat block grows with the slot level.' : 'Pick a form.'}{known.has(s.name.toLowerCase()) ? '' : ' (Not on your spell list.)'}</p>
      {s.scaling && (
        <>
          <label className="field"><span>Slot level</span>
            <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
              {Array.from({ length: 10 - s.level }, (_, i) => s.level + i).map((l) => <option key={l} value={l}>{ordinal(l)}</option>)}
            </select>
          </label>
          <p className="muted small">{s.scaling === 'steed' ? 'Choose the steed\'s creature type:' : 'Choose the Breath Weapon damage type:'}</p>
          <div className="row wrap">
            {s.variants!.map((v) => <button key={v} type="button" className="primary" onClick={() => onAdd(summon(c, s, level, v)!)}>{v}</button>)}
          </div>
        </>
      )}
      {s.types && (
        <div className="row wrap chips" role="group" aria-label="Creature type">
          <span className="muted small">It’s a spirit in animal form:</span>
          {s.types.map((t) => <button key={t} type="button" className={spirit === t ? 'chip on' : 'chip'} aria-pressed={spirit === t} onClick={() => setSpirit(t)}>{t}</button>)}
        </div>
      )}
      {s.forms && (
        <ul className="catalog">
          {s.forms.map((fid) => {
            const m = srdMonster(c.edition, fid)!;
            return (
              <li key={fid}>
                <button type="button" className="cat-row" onClick={() => onAdd(summon(c, s, s.level, fid, spirit)!)}>
                  <span className="ally-av sm" aria-hidden>{avatarFor({ srdId: fid, block: m })}</span>
                  <span className="grow"><span className="cat-name">{m.name}</span><small>{m.size}{s.types ? '' : ` ${m.type}`} · AC {m.ac} · {m.hp} HP · {m.speed}</small></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FromCreature({ c, onAdd }: { c: Character; onAdd: (f: Follower) => void }) {
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [maxCr, setMaxCr] = useState<number | ''>('');
  const [kind, setKind] = useState<FollowerKind>('companion');
  const [book, setBook] = useState<string | null>(null);
  const types = useMemo(() => monsterTypes(c.edition), [c.edition]);
  const shown: Monster[] = findMonsters(c.edition, { q, type: type || undefined, maxCr: maxCr === '' ? undefined : maxCr, book });
  return (
    <>
      <input className="search" type="search" placeholder="Search creatures" aria-label="Search creatures" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="row creature-filters">
        <select className="grow" aria-label="Creature type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Any type</option>
          {types.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
        </select>
        <select className="grow" aria-label="Highest challenge rating" value={maxCr} onChange={(e) => setMaxCr(e.target.value === '' ? '' : Number(e.target.value))}>
          <option value="">Any CR</option>
          {CR_STEPS.map((n) => <option key={n} value={n}>CR {crLabel(n)} or less</option>)}
        </select>
        <select className="grow" aria-label="Add as" value={kind} onChange={(e) => setKind(e.target.value as FollowerKind)}>
          {FOLLOWER_KINDS.filter((k) => k !== 'hireling').map((k) => <option key={k} value={k}>As {KIND_NAMES[k].toLowerCase()}</option>)}
        </select>
      </div>
      <SourceFilter edition={c.edition} value={book} onChange={setBook} />
      <ul className="catalog">
        {shown.length === 0 && <li className="hint">Nothing matches. Try the Custom tab.</li>}
        {shown.slice(0, 200).map((m) => (
          <li key={m.id}>
            <button type="button" className="cat-row" onClick={() => onAdd(fromMonster(m, kind))}>
              <span className="ally-av sm" aria-hidden>{avatarFor({ srdId: m.id, block: m })}</span>
              <span className="grow"><span className="cat-name">{m.name}</span><small>{m.size} {m.type} · AC {m.ac} · {m.hp} HP</small></span>
              <BookTag book={m.book} />
              <span className="tag gold">CR {m.cr}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="hint">{shown.length} {shown.length === 1 ? 'creature' : 'creatures'} for the {c.edition} rules{shown.length > 200 ? ' (first 200 shown, search to narrow)' : ''}. Tap one to add it.</p>
    </>
  );
}

const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'];
const TYPES = ['aberration', 'beast', 'celestial', 'construct', 'dragon', 'elemental', 'fey', 'fiend', 'giant', 'humanoid', 'monstrosity', 'ooze', 'plant', 'undead'];

interface AttackRow { n: string; atk: number; dmg: string; type: string }
const PARTS = { traits: 'Trait', actions: 'Action', bonus: 'Bonus action', reactions: 'Reaction' } as const;
type Part = keyof typeof PARTS;
const NEW_ATTACK: AttackRow = { n: '', atk: 2, dmg: '1d6', type: 'bludgeoning' };
interface OtherRow extends BlockAction { part: Part }

/** Hand-made stat block: the basics, any number of attacks, and traits and other actions as text. */
function CustomForm({ initial, onSave, onCancel }: { initial?: Follower; onSave: (f: Follower) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [kind, setKind] = useState<FollowerKind>(initial?.kind ?? 'companion');
  const [b, setB] = useState<StatBlock>(() => structuredClone(initial?.block ?? emptyBlock()));
  const [attacks, setAttacks] = useState<AttackRow[]>(() => {
    const have = b.actions.filter((a) => a.atk !== undefined).map((a) => ({ n: a.n, atk: a.atk!, dmg: a.dmg ?? '', type: a.type ?? '' }));
    return have.length || initial ? have : [NEW_ATTACK];
  });
  const [others, setOthers] = useState<OtherRow[]>(() => (Object.keys(PARTS) as Part[]).flatMap((part) => (b[part] ?? []).filter((a) => (a as BlockAction).atk === undefined).map((a) => ({ ...a, part }))));
  const setAttack = (i: number, p: Partial<AttackRow>) => setAttacks((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const setOther = (i: number, p: Partial<OtherRow>) => setOthers((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const set = (p: Partial<StatBlock>) => setB((x) => ({ ...x, ...p }));
  const save = () => {
    const rows = (part: Part) => others.filter((o) => o.part === part && o.n.trim()).map(({ part: _p, ...o }) => ({ ...o, n: o.n.trim() }));
    const hits = attacks.filter((a) => a.n.trim()).map((a) => ({ n: a.n.trim(), d: `Attack: ${signed(a.atk)} to hit. Hit: ${a.dmg} ${a.type} damage.`, atk: a.atk, dmg: a.dmg, type: a.type }));
    const block: StatBlock = { ...b, name: name.trim() || 'Creature', actions: [...hits, ...rows('actions')], bonus: rows('bonus'), reactions: rows('reactions'), traits: rows('traits'), pb: b.pb || 2 };
    onSave(initial ? { ...initial, name: name.trim() || block.name, kind, block, hp: { ...initial.hp, max: block.hp } } : newFollower(block, kind, { name: name.trim() || block.name }));
  };
  return (
    <div className="ally-form">
      <div className="row wrap">
        <label className="field grow"><span>Name</span><TextInput label="Name" value={name} onChange={setName} placeholder="Shadow, the wolf" /></label>
        <label className="field"><span>Role</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as FollowerKind)}>
            {FOLLOWER_KINDS.filter((k) => k !== 'hireling').map((k) => <option key={k} value={k}>{KIND_NAMES[k]}</option>)}
          </select>
        </label>
      </div>
      <div className="row wrap ally-size">
        <label className="field"><span>Size</span><select value={b.size} onChange={(e) => set({ size: e.target.value })}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="field"><span>Type</span><select value={b.type} onChange={(e) => set({ type: e.target.value })}>{TYPES.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="field"><span>AC</span><NumInput value={b.ac} min={1} max={30} label="AC" onChange={(v) => set({ ac: v })} /></label>
        <label className="field"><span>HP</span><NumInput value={b.hp} min={1} max={999} label="HP" onChange={(v) => set({ hp: v })} /></label>
      </div>
      <label className="field"><span>Speed</span><TextInput label="Speed" value={b.speed} onChange={(v) => set({ speed: v })} placeholder="30 ft., fly 60 ft." /></label>
      <div className="ally-abilities">
        {ABILITIES.map((a, i) => (
          <label key={a.id} className="ally-ab"><span>{a.id.toUpperCase()}</span>
            <NumInput value={b.scores[i]} min={1} max={30} width={44} label={a.name} onChange={(v) => setB((x) => { const scores = [...x.scores]; scores[i] = v; return { ...x, scores }; })} />
          </label>
        ))}
      </div>
      <p className="muted small">Attacks</p>
      {attacks.map((a, i) => (
        <div key={i} className="row wrap ally-part">
          <label className="field grow"><span>Attack</span><TextInput label={`Attack ${i + 1}`} value={a.n} onChange={(v) => setAttack(i, { n: v })} placeholder="Bite" /></label>
          <label className="field"><span>To hit</span><NumInput value={a.atk} min={-5} max={20} label={`To hit ${i + 1}`} onChange={(v) => setAttack(i, { atk: v })} /></label>
          <label className="field"><span>Damage</span><TextInput label="Damage" value={a.dmg} onChange={(v) => setAttack(i, { dmg: v })} placeholder="1d6+2" /></label>
          <label className="field"><span>Damage type</span><TextInput label="Damage type" value={a.type} onChange={(v) => setAttack(i, { type: v })} placeholder="piercing" /></label>
          <button type="button" className="mini" aria-label={`Remove attack ${i + 1}`} onClick={() => setAttacks((l) => l.filter((_x, k) => k !== i))}>×</button>
        </div>
      ))}
      <div className="row"><button type="button" className="add" onClick={() => setAttacks((l) => [...l, NEW_ATTACK])}>+ Attack</button></div>
      <p className="muted small">Traits and other actions</p>
      {others.map((o, i) => (
        <div key={i} className="ally-part">
          <div className="row wrap">
            <TextInput label="Name" value={o.n} onChange={(v) => setOther(i, { n: v })} placeholder="Keen Smell" />
            <label className="field"><span>Kind</span><select value={o.part} onChange={(e) => setOther(i, { part: e.target.value as Part })}>{(Object.keys(PARTS) as Part[]).map((p) => <option key={p} value={p}>{PARTS[p]}</option>)}</select></label>
            <button type="button" className="mini" aria-label={`Remove ${o.n || 'entry'}`} onClick={() => setOthers((l) => l.filter((_x, k) => k !== i))}>×</button>
          </div>
          <Area label="What it does" rows={2} value={o.d} onChange={(v) => setOther(i, { d: v })} />
        </div>
      ))}
      <div className="row"><button type="button" className="add" onClick={() => setOthers((l) => [...l, { n: '', d: '', part: 'traits' }])}>+ Trait or action</button></div>
      <label className="field"><span>Senses</span><TextInput label="Senses" value={b.senses} onChange={(v) => set({ senses: v })} placeholder="darkvision 60 ft." /></label>
      <div className="row">
        <span className="grow" />
        <button type="button" className="ghost" onClick={onCancel}>Cancel</button>
        <button type="button" className="primary" onClick={save}>{initial ? 'Save' : 'Add'}</button>
      </div>
    </div>
  );
}

function HirelingForm({ onAdd }: { onAdd: (f: Follower) => void }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [pay, setPay] = useState('');
  return (
    <div className="ally-form">
      <p className="hint">Hirelings have no stat block: just who they are, their job and their pay. Need stats? Add them as a creature (Guard, Scout, Commoner…) instead.</p>
      <label className="field"><span>Name</span><TextInput label="Name" value={name} onChange={setName} placeholder="Bram" /></label>
      <label className="field"><span>Job</span><TextInput label="Job" value={role} onChange={setRole} placeholder="Torchbearer, guard, porter…" /></label>
      <label className="field"><span>Pay</span><TextInput label="Pay" value={pay} onChange={setPay} placeholder="2 sp/day" /></label>
      <button type="button" className="primary" onClick={() => onAdd(newHireling(name.trim(), role.trim(), pay.trim()))}>Add hireling</button>
    </div>
  );
}

/** A trail of inked paw prints and a clear way to add the first follower. */
function EmptyAllies({ onAdd }: { onAdd: () => void }) {
  const paw = (x: number, y: number, r: number) => (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <ellipse cx="0" cy="6" rx="7" ry="6" />
      <circle cx="-8" cy="-4" r="2.8" /><circle cx="-3" cy="-9" r="2.8" /><circle cx="3" cy="-9" r="2.8" /><circle cx="8" cy="-4" r="2.8" />
    </g>
  );
  return (
    <div className="allies-empty">
      <svg className="paws" viewBox="0 0 220 90" aria-hidden>{paw(24, 70, 70)}{paw(70, 46, 60)}{paw(118, 62, 75)}{paw(164, 34, 60)}{paw(204, 50, 75)}</svg>
      <p className="allies-empty-title">No companions yet</p>
      <p className="hint center-text">Familiars, steeds, summoned spirits, beasts and hirelings who travel with you.</p>
      <button type="button" className="primary allies-empty-add" onClick={onAdd}>+ Add a follower</button>
      <p className="hint center-text small">From a spell, any SRD creature, or one of your own.</p>
    </div>
  );
}
