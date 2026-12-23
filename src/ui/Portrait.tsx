import { useEffect, useRef, useState } from 'react';
import { cropRect, healthStage, iconCondition, portraitMotion, portraitView, PORTRAIT_PX, STAGE_INFO, topCondition } from '../lib/portrait';
import { shownPortrait } from '../lib/defaultPortraits';
import { maxHp } from '../lib/rules';
import { HEALTH_STAGES, type Character, type HealthStage } from '../lib/types';
import type { Edit } from './types';
import { scrimClose } from './outside';

/**
 * The character's photo, or the drawn portrait for their race, with its health effect.
 * `live` (the sheet header only) adds the moving condition effects and plays `react` (damage / healing) once per `n`.
 */
export function PortraitImg({ c, className, icon = true, live = false, react }: {
  c: Character; className?: string; icon?: boolean; live?: boolean; react?: { kind: 'hit' | 'heal'; n: number } | null;
}) {
  const portrait = shownPortrait(c);
  const stage = healthStage(c, maxHp(c));
  const view = portraitView(portrait, stage);
  const fx = portrait.effects;
  const motion = live && fx ? portraitMotion(c.conditions, !!c.spellcasting?.concentration) : [];
  const cond = fx ? (live ? iconCondition(c.conditions) : topCondition(c.conditions)) : null;
  return (
    <span className={['portrait-img', className ?? '', ...motion].filter(Boolean).join(' ')} data-fx={view.effect ?? undefined} data-tint={icon ? cond?.tint : undefined}>
      <img src={view.src} alt="" draggable={false} />
      <i className="fx-vig" />
      {(view.effect === 'bloodied' || view.effect === 'critical' || view.effect === 'down') && (
        <svg key={view.effect} className="fx-cuts" viewBox="0 0 100 100" aria-hidden>
          <path className="cut" d="M26 28 L40 44 M30 26 L43 41" />
          {view.effect !== 'bloodied' && <><path className="cut" d="M64 60 L76 73" /><path className="crack" d="M52 0 L47 22 L55 34 L48 52 M55 34 L67 40" /></>}
        </svg>
      )}
      {view.effect === 'dead' && <span className="fx-skull" aria-hidden>💀</span>}
      {motion.includes('mv-poisoned') && <i className="mv-haze" aria-hidden />}
      {motion.includes('mv-charmed') && <span className="mv-hearts" aria-hidden><i>♥</i><i>♥</i><i>♥</i></span>}
      {react && <span key={react.n} className={`fx-react ${react.kind}`} aria-hidden>
        {react.kind === 'hit' && <svg viewBox="0 0 100 100"><g><circle cx="16" cy="30" r="5" /><circle cx="9" cy="40" r="2.5" /><circle cx="84" cy="66" r="6" /><circle cx="91" cy="56" r="2" /><circle cx="74" cy="84" r="3" /><circle cx="24" cy="80" r="2.5" /></g></svg>}
      </span>}
      {icon && cond && <span className="fx-cond" title={cond.name}>{cond.icon}</span>}
    </span>
  );
}

/** Square-crop a picked image file: drag to move, slider to zoom. `arch` also marks what the framed picture on the first page shows. Returns a small JPEG data URL. */
export function Cropper({ file, onDone, onCancel, arch = false }: { file: File; onDone: (dataUrl: string) => void; onCancel: () => void; arch?: boolean }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const FRAME = 240;

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setFailed(true);
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (failed) return <div className="cropper"><p className="hint">That file isn't a picture this browser can open. Try a JPG or PNG.</p><button type="button" onClick={onCancel}>Back</button></div>;
  if (!img) return <div className="cropper"><p className="hint">Loading picture…</p></div>;

  const w = img.naturalWidth, h = img.naturalHeight;
  const r = cropRect(w, h, zoom, pos.x, pos.y);
  const scale = FRAME / r.size;
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const spareX = (w - r.size) / 2, spareY = (h - r.size) / 2;
    const nx = spareX > 0 ? d.x - (e.clientX - d.px) / scale / spareX : 0;
    const ny = spareY > 0 ? d.y - (e.clientY - d.py) / scale / spareY : 0;
    setPos({ x: Math.max(-1, Math.min(1, nx)), y: Math.max(-1, Math.min(1, ny)) });
  };
  const save = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PORTRAIT_PX;
    const g = canvas.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, r.sx, r.sy, r.size, r.size, 0, 0, PORTRAIT_PX, PORTRAIT_PX);
    onDone(canvas.toDataURL('image/jpeg', 0.85));
  };

  return (
    <div className="cropper">
      <div className="crop-frame" style={{ width: FRAME, height: FRAME }}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); drag.current = { px: e.clientX, py: e.clientY, ...pos }; }}
        onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        <img src={img.src} alt="" draggable={false} style={{ width: w * scale, height: h * scale, left: -r.sx * scale, top: -r.sy * scale }} />
        <span className="crop-hole" />
        {arch && <span className="crop-arch" />}
      </div>
      <p className="muted small center-text">Drag to move · slider to zoom{arch && <span className="arch-note"><br />Keep the face inside the dashed frame</span>}</p>
      <input type="range" className="crop-zoom" min={1} max={4} step={0.01} value={zoom} aria-label="Zoom" onChange={(e) => setZoom(Number(e.target.value))} />
      <div className="row">
        <button type="button" className="grow" onClick={onCancel}>Cancel</button>
        <button type="button" className="primary grow2" onClick={save}>Use this</button>
      </div>
    </div>
  );
}

/** A button that opens the file picker for images. */
export function PickImage({ onPick, className, children, label }: { onPick: (f: File) => void; className?: string; children: React.ReactNode; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} aria-label={label} onClick={() => input.current?.click()}>{children}</button>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }} />
    </>
  );
}

/** Bottom sheet: main photo, one optional photo per health stage, effects switch, remove. */
export function PortraitSheet({ c, edit, onClose }: { c: Character; edit: Edit; onClose: () => void }) {
  const [cropping, setCropping] = useState<{ file: File; target: 'main' | HealthStage } | null>(null);
  const [slot, setSlot] = useState<HealthStage | null>(null);
  const [confirm, setConfirm] = useState(false);
  const p = c.portrait;

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const done = (url: string) => {
    const target = cropping!.target;
    edit((d) => {
      if (target === 'main') d.portrait = { main: url, stages: d.portrait?.stages ?? {}, effects: d.portrait?.effects ?? true };
      else if (d.portrait) d.portrait.stages = { ...(d.portrait.stages ?? {}), [target]: url };
    });
    setCropping(null);
    setSlot(null);
  };

  return (
    <div className="scrim" {...scrimClose(onClose)}>
      <div className="pad portrait-sheet" role="dialog" aria-modal="true" aria-label="Portrait">
        <div className="grab" />
        <div className="row"><h3 className="grow sheet-title">{cropping ? (cropping.target === 'main' ? 'Portrait' : `${STAGE_INFO[cropping.target].name} picture`) : 'Portrait'}</h3><button type="button" className="mini" onClick={onClose} aria-label="Close">×</button></div>
        {cropping ? <Cropper arch file={cropping.file} onDone={done} onCancel={() => setCropping(null)} /> : (
          <>
            <div className="row portrait-main">
              <PortraitImg c={c} className="big" />
              <div className="grow col-gap">
                <PickImage className="primary" label="Choose photo" onPick={(file) => setCropping({ file, target: 'main' })}>{p ? 'Change photo…' : 'Choose photo…'}</PickImage>
                {p && (confirm
                  ? <div className="row"><button type="button" className="danger grow" onClick={() => { edit((d) => { d.portrait = null; }); setConfirm(false); }}>Remove all</button><button type="button" className="ghost" onClick={() => setConfirm(false)}>Keep</button></div>
                  : <button type="button" className="ghost danger-text" onClick={() => setConfirm(true)}>Remove portrait</button>)}
              </div>
            </div>
            {!p && <p className="hint">This is the drawn portrait for {c.species.trim() ? 'your race' : 'a character without a race'}. To use your own, pick a picture from your device, then drag and zoom it into place. It's shrunk to a small square, so saves stay light.</p>}
            {p && (
              <>
                <p className="label-caps">Health stages</p>
                <div className="stage-slots">
                  {HEALTH_STAGES.map((s) => {
                    const own = p.stages?.[s];
                    const preview = { ...c, hp: stageHp(c, s), deathSaves: { successes: 0, failures: 0 } };
                    return (
                      <button key={s} type="button" className={slot === s ? 'stage-slot on' : 'stage-slot'} onClick={() => setSlot(slot === s ? null : s)} aria-expanded={slot === s}>
                        <PortraitImg c={preview} className={own ? 'thumb own' : 'thumb'} icon={false} />
                        <b>{STAGE_INFO[s].name}</b>
                        <span>{STAGE_INFO[s].range}</span>
                        <small className={own ? 'own' : ''}>{own ? 'Your picture' : p.effects && s !== 'healthy' ? 'Auto effect' : 'Main photo'}</small>
                      </button>
                    );
                  })}
                </div>
                {slot && (
                  <div className="row slot-actions">
                    <span className="grow small">{STAGE_INFO[slot].name}:</span>
                    <PickImage className="small-btn" label={`Choose ${STAGE_INFO[slot].name} picture`} onPick={(file) => setCropping({ file, target: slot })}>{p.stages?.[slot] ? 'Replace picture…' : 'Use my own picture…'}</PickImage>
                    {p.stages?.[slot] && <button type="button" className="small-btn ghost" onClick={() => { edit((d) => { if (d.portrait?.stages) delete d.portrait.stages[slot]; }); setSlot(null); }}>Use automatic</button>}
                  </div>
                )}
                <button type="button" role="switch" aria-checked={p.effects} className="toggle-row" onClick={() => edit((d) => { if (d.portrait) d.portrait.effects = !d.portrait.effects; })}>
                  <span className={p.effects ? 'toggle on' : 'toggle'} /><span>Show health effects (red edge, cuts, grey when down, condition icon)</span>
                </button>
              </>
            )}
            <button type="button" className="wide" onClick={onClose}>Done</button>
          </>
        )}
      </div>
    </div>
  );
}

/** HP that puts a preview in the given stage. */
function stageHp(c: Character, s: HealthStage): Character['hp'] {
  const max = Math.max(4, maxHp(c));
  const current = { healthy: max, hurt: Math.ceil(max * 0.8), bloodied: Math.floor(max * 0.5), critical: Math.floor(max * 0.2), down: 0 }[s];
  // `max` is the character's own; what items add on top is counted when it is shown.
  return { max: max - (maxHp(c) - c.hp.max), current, temp: 0 };
}
