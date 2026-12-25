import { useCallback, useEffect, useRef, useState } from 'react';
import { conditionLook, cropRect, drawnConditions, healthStage, portraitView, PORTRAIT_PX, STAGE_INFO } from '../lib/portrait';
import { CLIP_MAX, clipCrop, clipUrl, cropStyle, isAnimatedImage, isBlackPicture, knownClipUrl, newClipId, portraitClip, saveClip, setPicture, videoStill } from '../lib/clips';
import { shownPortrait } from '../lib/defaultPortraits';
import { maxHp } from '../lib/rules';
import { HEALTH_STAGES, type Character, type Clip, type HealthStage, type Portrait } from '../lib/types';
import type { Edit } from './types';
import { scrimClose } from './outside';
import { ConditionMarks } from './ConditionMarks';
import { PictureHelp } from './PictureHelp';
import { useBack } from './back';

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** The moving picture of a clip. Calls `onPlay` once a frame of it is really there; until then it is see-through over the still. */
function ClipView({ clip, onPlay }: { clip: Clip; onPlay: (on: boolean) => void }) {
  const [url, setUrl] = useState(() => knownClipUrl(clip.id));
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void clipUrl(clip.id).then((u) => { if (live) setUrl(u); });
    return () => { live = false; onPlay(false); };
  }, [clip.id, onPlay]);
  const start = useCallback(() => { setOn(true); onPlay(true); }, [onPlay]);
  if (!url) return null;
  return (
    <span className={on ? 'clip-box on' : 'clip-box'} aria-hidden>
      {clip.video
        ? <Loop src={url} at={clip.at} style={cropStyle(clip.crop)} onPlay={start} />
        : <img src={url} alt="" draggable={false} style={cropStyle(clip.crop)} onLoad={start} />}
    </span>
  );
}

/** A silent looping video. React doesn't write the `muted` attribute, and phones only start silent videos by themselves. */
function Loop({ src, style, onPlay, at = 0 }: { src: string; style: React.CSSProperties; onPlay?: () => void; at?: number }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current!;
    v.muted = true;
    // Begin with the frame that the still picture shows
    if (at) v.currentTime = at;
    v.play().catch(() => { /* battery saver: the still frame stays */ });
    if (!onPlay) return;
    // "playing" can come before the first frame is drawn, which phones show as a black flash
    if ('requestVideoFrameCallback' in v) {
      const f = v.requestVideoFrameCallback(onPlay);
      return () => v.cancelVideoFrameCallback(f);
    }
    const el = v as HTMLVideoElement;
    el.addEventListener('playing', onPlay, { once: true });
    return () => el.removeEventListener('playing', onPlay);
  }, [src, at, onPlay]);
  return <video ref={video} src={src} muted loop playsInline autoPlay disablePictureInPicture style={style} />;
}

/** Pictures the characters page has made ready, so the portrait is there in the first frame of the sheet. */
const ready = new Map<string, HTMLImageElement>();

/** Load the portraits these characters will open with. */
export function warmPortraits(characters: Character[]): void {
  const wanted = new Set<string>();
  for (const c of characters) {
    const portrait = shownPortrait(c), stage = healthStage(c, maxHp(c));
    wanted.add(portraitView(portrait, stage).src);
    const clip = calm() ? null : portraitClip(portrait, stage);
    if (clip) void clipUrl(clip.id);
  }
  for (const src of ready.keys()) if (!wanted.has(src)) ready.delete(src);
  for (const src of wanted) {
    if (ready.has(src)) continue;
    const i = new Image();
    i.src = src;
    void i.decode().catch(() => { /* a damaged picture */ });
    ready.set(src, i);
  }
}

const checked = new Set<string>();

/**
 * Some videos were saved with a black still frame, which showed until the video started. Find a real one for those; each
 * clip is looked at once. `found` gets the change to make to that character's portrait.
 */
export async function mendStills(characters: Character[], found: (id: string, fix: (p: Portrait) => Portrait | null) => void): Promise<void> {
  for (const c of characters) {
    for (const target of ['main', ...HEALTH_STAGES] as const) {
      const p = c.portrait, clip = p?.clips?.[target], still = target === 'main' ? p?.main : p?.stages?.[target];
      if (!clip?.video || !still || checked.has(clip.id)) continue;
      checked.add(clip.id);
      if (!await isBlackPicture(still)) continue;
      const url = await clipUrl(clip.id);
      const frame = url ? await videoStill(url, clip.crop, PORTRAIT_PX) : null;
      if (!frame) continue;
      found(c.id, (now) => (now.clips?.[target]?.id === clip.id ? setPicture(now, target, frame.still, { ...clip, ...(frame.at ? { at: frame.at } : {}) }) : now));
    }
  }
}

interface Pic { id: number; key: string; src: string; clip: Clip | null; effect: string | null; ready: boolean; first: boolean }
const PIC_FADE = 900;

/**
 * The picture itself. When a health stage brings another picture or clip, the new one fades in over the old one as soon as
 * it is loaded; the old one keeps moving underneath until it is covered. The same picture only changes its effect.
 */
function Pictures({ src, clip, effect, style }: { src: string; clip: Clip | null; effect: string | null; style?: React.CSSProperties }) {
  const key = `${clip?.id ?? ''}|${src}`;
  const [pics, setPics] = useState<Pic[]>(() => [{ id: 0, key, src, clip, effect, ready: true, first: true }]);
  const top = pics[pics.length - 1];
  if (top.key !== key) setPics([...pics, { id: top.id + 1, key, src, clip, effect, ready: false, first: false }]);
  else if (top.effect !== effect) setPics([...pics.slice(0, -1), { ...top, effect }]);

  const show = useCallback((id: number) => setPics((ps) => ps.map((x) => (x.id === id && !x.ready ? { ...x, ready: true } : x))), []);
  // Once the newest picture covers the frame, the ones under it go
  const covered = top.ready && pics.length > 1 ? top.id : null;
  useEffect(() => {
    if (covered === null) return;
    const t = setTimeout(() => setPics((ps) => ps.filter((x) => x.id >= covered)), PIC_FADE + 50);
    return () => clearTimeout(t);
  }, [covered]);

  return (
    <span className="pics" style={style}>
      {pics.map((x) => <OnePic key={x.id} pic={x} onReady={show} />)}
    </span>
  );
}

function OnePic({ pic, onReady }: { pic: Pic; onReady: (id: number) => void }) {
  const [playing, setPlaying] = useState(false);
  const loaded = () => onReady(pic.id);
  return (
    <span className={['pic', pic.first ? '' : pic.ready ? 'in' : 'wait'].filter(Boolean).join(' ')} data-fx={pic.effect ?? undefined}>
      <img src={pic.src} alt="" decoding="sync" draggable={false} className={pic.clip && playing ? 'under' : undefined} onLoad={loaded} onError={loaded} />
      {pic.clip && <ClipView clip={pic.clip} onPlay={setPlaying} />}
    </span>
  );
}

/**
 * The character's photo, or the drawn portrait for their race, with its health effect.
 * `play` lets an animated portrait move (elsewhere, and with reduced motion, its still frame shows).
 * `conditions`: draw the conditions with their marks, only colour the picture (small pictures), or leave them out.
 * `react` plays damage or healing once per `n` (the sheet header).
 */
export function PortraitImg({ c, className, conditions = 'marks', play = false, react }: {
  c: Character; className?: string; conditions?: 'marks' | 'colour' | 'none'; play?: boolean; react?: { kind: 'hit' | 'heal'; n: number } | null;
}) {
  const portrait = shownPortrait(c);
  const stage = healthStage(c, maxHp(c));
  const view = portraitView(portrait, stage);
  const drawn = portrait.effects && conditions !== 'none' ? drawnConditions(c.conditions, stage) : [];
  const clip = play && !calm() && !drawn.includes('Petrified') ? portraitClip(portrait, stage) : null;
  return (
    <span className={['portrait-img', className ?? '', ...drawn.map((n) => `is-${n.toLowerCase()}`)].filter(Boolean).join(' ')} data-fx={view.effect ?? undefined}>
      <Pictures src={view.src} clip={clip} effect={view.effect} style={play || drawn.length ? conditionLook(drawn) : undefined} />
      <i className="fx-vig" />
      {/* Always there where the picture is live, so marks can fade out as well as in */}
      {(play || view.effect) && <>
        <svg className="fx-cuts" viewBox="0 0 100 100" aria-hidden>
          {['M26 28 L40 44', 'M30 26 L43 41'].map((d) => <path key={d} className="cut" pathLength={1} d={d} />)}
          <path className="cut deep" pathLength={1} d="M64 60 L76 73" />
          {['M52 0 L47 22 L55 34 L48 52', 'M55 34 L67 40'].map((d) => <path key={d} className="crack deep" pathLength={1} d={d} />)}
        </svg>
        <span className="fx-skull" aria-hidden>💀</span>
      </>}
      {conditions === 'marks' && <ConditionMarks names={drawn} />}
      {react && <span key={react.n} className={`fx-react ${react.kind}`} aria-hidden>
        {react.kind === 'hit' && <svg viewBox="0 0 100 100"><g><circle cx="16" cy="30" r="5" /><circle cx="9" cy="40" r="2.5" /><circle cx="84" cy="66" r="6" /><circle cx="91" cy="56" r="2" /><circle cx="74" cy="84" r="3" /><circle cx="24" cy="80" r="2.5" /></g></svg>}
      </span>}
    </span>
  );
}

type Media = { el: HTMLImageElement | HTMLVideoElement; url: string; w: number; h: number; moving: boolean };

/** Open a picked file as a picture or (when `clips` are allowed) a video or moving picture. */
async function openMedia(file: File, url: string, clips: boolean): Promise<Media> {
  if (file.type.startsWith('video/')) {
    if (!clips) throw new Error('video');
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    await new Promise<void>((done, fail) => { v.onloadeddata = () => done(); v.onerror = () => fail(new Error('video')); v.src = url; v.load(); });
    if (!v.videoWidth) throw new Error('video');
    return { el: v, url, w: v.videoWidth, h: v.videoHeight, moving: true };
  }
  const i = new Image();
  await new Promise<void>((done, fail) => { i.onload = () => done(); i.onerror = () => fail(new Error('picture')); i.src = url; });
  const moving = clips && isAnimatedImage(new Uint8Array(await file.arrayBuffer()));
  return { el: i, url, w: i.naturalWidth, h: i.naturalHeight, moving };
}

/**
 * Square-crop a picked file: drag to move, slider to zoom. `arch` also marks what the framed picture on the first page
 * shows. Returns a small JPEG data URL and, with `clips`, the moving version of a GIF or video (`kept` is false when this
 * browser couldn't store it).
 */
export function Cropper({ file, onDone, onCancel, arch = false, clips = false }: { file: File; onDone: (dataUrl: string, clip?: Clip, kept?: boolean) => void; onCancel: () => void; arch?: boolean; clips?: boolean }) {
  const [media, setMedia] = useState<Media | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const FRAME = 240;

  useEffect(() => {
    let live = true;
    const url = URL.createObjectURL(file);
    openMedia(file, url, clips).then((m) => {
      if (!live) return;
      if (m.moving && file.size > CLIP_MAX) setFailed(`This animation is ${(file.size / 1024 / 1024).toFixed(1)} MB, and the most that fits is ${CLIP_MAX / 1024 / 1024} MB. Make it shorter or smaller (512 × 512 is enough); a GIF gets much smaller as an MP4.`);
      else setMedia(m);
    }, () => {
      if (live) setFailed(file.type.startsWith('video/') ? (clips ? "This browser can't open that video. Try an MP4 or WebM." : 'Only a still picture fits here. Try a JPG or PNG.') : "That file isn't a picture this browser can open. Try a JPG or PNG.");
    });
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [file, clips]);

  if (failed) return <div className="cropper"><p className="hint" role="alert">{failed}</p><button type="button" onClick={onCancel}>Back</button></div>;
  if (!media) return <div className="cropper"><p className="hint">Loading picture…</p></div>;

  const { w, h } = media;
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
  const save = async () => {
    setSaving(true);
    const crop = clipCrop(w, h, r);
    const video = media.el instanceof HTMLVideoElement;
    const frame = video ? await videoStill(media.url, crop, PORTRAIT_PX) : null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PORTRAIT_PX;
    const g = canvas.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(media.el, r.sx, r.sy, r.size, r.size, 0, 0, PORTRAIT_PX, PORTRAIT_PX);
    const still = frame?.still ?? canvas.toDataURL('image/jpeg', 0.85);
    if (!media.moving) { onDone(still); return; }
    const clip: Clip = { id: newClipId(), video, crop, ...(frame?.at ? { at: frame.at } : {}) };
    // A copy of the bytes: a picked file can stop being readable once the phone's file picker lets go of it
    const kept = await saveClip(clip.id, new Blob([await file.arrayBuffer()], { type: file.type }));
    onDone(still, clip, kept);
  };
  const place = { width: w * scale, height: h * scale, left: -r.sx * scale, top: -r.sy * scale };

  return (
    <div className="cropper">
      <div className="crop-frame" style={{ width: FRAME, height: FRAME }}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); drag.current = { px: e.clientX, py: e.clientY, ...pos }; }}
        onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        {media.el instanceof HTMLVideoElement ? <Loop src={media.url} style={place} /> : <img src={media.url} alt="" draggable={false} style={place} />}
        <span className="crop-hole" />
        {arch && <span className="crop-arch" />}
      </div>
      <p className="muted small center-text">Drag to move · slider to zoom{arch && <span className="arch-note"><br />Keep the face inside the dashed frame</span>}</p>
      <input type="range" className="crop-zoom" min={1} max={4} step={0.01} value={zoom} aria-label="Zoom" onChange={(e) => setZoom(Number(e.target.value))} />
      <div className="row">
        <button type="button" className="grow" onClick={onCancel}>Cancel</button>
        <button type="button" className="primary grow2" disabled={saving} onClick={() => void save().catch(() => { setSaving(false); setFailed('That file could not be read. Pick it again.'); })}>{saving ? 'Saving…' : 'Use this'}</button>
      </div>
    </div>
  );
}

/** A button that opens the file picker for images, and videos where `clips` can be used. */
export function PickImage({ onPick, className, children, label, clips = false }: { onPick: (f: File) => void; className?: string; children: React.ReactNode; label: string; clips?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} aria-label={label} onClick={() => input.current?.click()}>{children}</button>
      <input ref={input} type="file" accept={clips ? 'image/*,video/*' : 'image/*'} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }} />
    </>
  );
}

/** Bottom sheet: main photo, one optional photo per health stage, effects switch, remove. */
export function PortraitSheet({ c, edit, onClose }: { c: Character; edit: Edit; onClose: () => void }) {
  const [cropping, setCropping] = useState<{ file: File; target: 'main' | HealthStage } | null>(null);
  const [slot, setSlot] = useState<HealthStage | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [lost, setLost] = useState(false);
  const [help, setHelp] = useState(false);
  const p = c.portrait;

  useBack(onClose);
  useEffect(() => {
    if (help) return; // Escape closes the help first
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose, help]);

  const helpButton = <button type="button" className="help-btn" aria-haspopup="dialog" onClick={() => setHelp(true)}><span aria-hidden>?</span>What works best</button>;

  const done = (url: string, clip?: Clip, kept = true) => {
    const target = cropping!.target;
    edit((d) => { d.portrait = setPicture(d.portrait, target, url, clip); });
    setLost(!kept);
    setCropping(null);
    setSlot(null);
  };

  return (
    <div className="scrim" {...scrimClose(onClose)}>
      <div className="pad portrait-sheet" role="dialog" aria-modal="true" aria-label="Portrait">
        <div className="grab" />
        <div className="row"><h3 className="grow sheet-title">{cropping ? (cropping.target === 'main' ? 'Portrait' : `${STAGE_INFO[cropping.target].name} picture`) : 'Portrait'}</h3><button type="button" className="mini" onClick={onClose} aria-label="Close">×</button></div>
        {cropping ? <Cropper arch clips file={cropping.file} onDone={done} onCancel={() => setCropping(null)} /> : (
          <>
            <div className="row portrait-main">
              <PortraitImg c={c} className="big" play />
              <div className="grow col-gap">
                <PickImage clips className="primary" label="Choose photo" onPick={(file) => setCropping({ file, target: 'main' })}>{p ? 'Change photo…' : 'Choose photo…'}</PickImage>
                {p && (confirm
                  ? <div className="row"><button type="button" className="danger grow" onClick={() => { edit((d) => { d.portrait = null; }); setConfirm(false); }}>Remove all</button><button type="button" className="ghost" onClick={() => setConfirm(false)}>Keep</button></div>
                  : <button type="button" className="ghost danger-text" onClick={() => setConfirm(true)}>Remove portrait</button>)}
              </div>
            </div>
            {lost && <p className="warn">This browser couldn't store the animation, so it only plays until the page closes. The still frame is saved.</p>}
            {!p && <p className="hint">This is the drawn portrait for {c.species.trim() ? 'your race' : 'a character without a race'}. To use your own, pick a picture, a GIF or a short video (up to 10 MB) from your device, then drag and zoom it into place.</p>}
            {!p && <div className="row">{helpButton}</div>}
            {p && (
              <>
                <div className="row stages-head"><p className="label-caps grow">Health stages</p>{helpButton}</div>
                <div className="stage-slots">
                  {HEALTH_STAGES.map((s) => {
                    const own = p.stages?.[s];
                    const preview = { ...c, hp: stageHp(c, s), deathSaves: { successes: 0, failures: 0 } };
                    return (
                      <button key={s} type="button" className={slot === s ? 'stage-slot on' : 'stage-slot'} onClick={() => setSlot(slot === s ? null : s)} aria-expanded={slot === s}>
                        <PortraitImg c={preview} className={own ? 'thumb own' : 'thumb'} conditions="none" />
                        <b>{STAGE_INFO[s].name}</b>
                        <span>{STAGE_INFO[s].range}</span>
                        <small className={own ? 'own' : ''}>{own ? (p.clips?.[s] ? 'Your clip' : 'Your picture') : p.effects && s !== 'healthy' ? 'Auto effect' : 'Main photo'}</small>
                      </button>
                    );
                  })}
                </div>
                {slot && (
                  <div className="row slot-actions">
                    <span className="grow small">{STAGE_INFO[slot].name}:</span>
                    <PickImage clips className="small-btn" label={`Choose ${STAGE_INFO[slot].name} picture`} onPick={(file) => setCropping({ file, target: slot })}>{p.stages?.[slot] ? 'Replace picture…' : 'Use my own picture…'}</PickImage>
                    {p.stages?.[slot] && <button type="button" className="small-btn ghost" onClick={() => { edit((d) => { if (d.portrait?.stages) delete d.portrait.stages[slot]; if (d.portrait?.clips) delete d.portrait.clips[slot]; }); setSlot(null); }}>Use automatic</button>}
                  </div>
                )}
                <button type="button" role="switch" aria-checked={p.effects} className="toggle-row" onClick={() => edit((d) => { if (d.portrait) d.portrait.effects = !d.portrait.effects; })}>
                  <span className={p.effects ? 'toggle on' : 'toggle'} /><span>Show health effects (red edge, cuts, grey when down, conditions)</span>
                </button>
              </>
            )}
            <button type="button" className="wide" onClick={onClose}>Done</button>
          </>
        )}
      </div>
      {help && <PictureHelp c={c} onClose={() => setHelp(false)} />}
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
