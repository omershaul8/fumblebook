// Animated portraits: the picked GIF or video is kept as it is in this browser's larger storage (IndexedDB), because
// it is far too big for the characters' own storage. A character only keeps the clip's id, its crop and a still frame.
import { del, get, keys, set } from 'idb-keyval';
import type { Character, Clip, ClipCrop, Portrait } from './types';
import type { ShownStage } from './portrait';

const PREFIX = 'palimpsest.clip.';
const ID = /clip-[a-z0-9]+-[a-z0-9]+/g;

/** Largest file that can be used as an animated portrait. */
export const CLIP_MAX = 10 * 1024 * 1024;

/** Clips picked while this page is open, so they also play where storage is blocked. */
const memory = new Map<string, Blob>();
const urls = new Map<string, string>();

export const newClipId = (now = Date.now()): string => `clip-${now.toString(36)}-${Math.random().toString(36).slice(2, 8) || '0'}`;
/** When a clip was picked, from its id. */
export const clipTime = (id: string): number => parseInt(id.split('-')[1] ?? '', 36) || 0;

/** Does this picture file move? Looks at the file itself, since a GIF or WebP can also be a still picture. */
export function isAnimatedImage(b: Uint8Array): boolean {
  const text = (at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
  if (text(0, 3) === 'GIF') return gifFrames(b) > 1;
  if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') return text(12, 4) === 'VP8X' && (b[20] & 2) !== 0;
  if (text(1, 3) === 'PNG') {
    // An animated PNG says so (acTL) before its first picture data (IDAT).
    for (let at = 8; at + 8 <= b.length;) {
      const kind = text(at + 4, 4);
      if (kind === 'acTL') return true;
      if (kind === 'IDAT') return false;
      at += 12 + ((b[at] << 24 | b[at + 1] << 16 | b[at + 2] << 8 | b[at + 3]) >>> 0);
    }
    return false;
  }
  return text(4, 8) === 'ftypavis';
}

/** Number of pictures in a GIF (stops counting at two). */
function gifFrames(b: Uint8Array): number {
  const table = (flags: number) => (flags & 0x80 ? 3 * 2 ** ((flags & 7) + 1) : 0);
  let at = 13 + table(b[10] ?? 0);
  let n = 0;
  const skipBlocks = () => { while (at < b.length && b[at] !== 0) at += b[at] + 1; at += 1; };
  while (at < b.length && n < 2) {
    if (b[at] === 0x21) { at += 2; skipBlocks(); }
    else if (b[at] === 0x2c) { n += 1; at += 10 + table(b[at + 9] ?? 0) + 1; skipBlocks(); }
    else break;
  }
  return n;
}

/** The kept square as shares of the picture's width and height, so it fits at any size. */
export const clipCrop = (w: number, h: number, r: { sx: number; sy: number; size: number }): ClipCrop =>
  ({ x: r.sx / w, y: r.sy / h, w: r.size / w, h: r.size / h });

/** Where to put the whole picture so that a square box shows only the kept part. */
export const cropStyle = (c: ClipCrop) =>
  ({ width: `${100 / c.w}%`, height: `${100 / c.h}%`, left: `${(-100 * c.x) / c.w}%`, top: `${(-100 * c.y) / c.h}%` });

/** The clip that plays for a health stage: the stage's own, or the main one unless the stage has its own still picture. */
export function portraitClip(p: Portrait, stage: ShownStage): Clip | null {
  if (stage === 'dead') return null;
  if (p.stages?.[stage]) return p.clips?.[stage] ?? null;
  return p.clips?.main ?? null;
}

/** Put a new picture in one place of the portrait, with its clip if it moves (a still picture removes the old clip). */
export function setPicture(p: Portrait | null | undefined, target: 'main' | keyof NonNullable<Portrait['stages']>, still: string, clip?: Clip | null): Portrait | null {
  if (!p && target !== 'main') return null;
  const clips = { ...(p?.clips ?? {}) };
  if (clip) clips[target] = clip; else delete clips[target];
  const next: Portrait = target === 'main'
    ? { main: still, stages: p?.stages ?? {}, effects: p?.effects ?? true }
    : { ...p!, stages: { ...(p!.stages ?? {}), [target]: still } };
  delete next.clips;
  return Object.keys(clips).length ? { ...next, clips } : next;
}

/** Every clip id mentioned in some saved text. */
export const clipIds = (text: string): string[] => [...new Set(text.match(ID) ?? [])];

/** Keep a clip. Returns false when it only lasts until the page closes. */
export async function saveClip(id: string, clip: Blob): Promise<boolean> {
  memory.set(id, clip);
  try { await set(PREFIX + id, clip); return true; } catch { return false; }
}

async function readClip(id: string): Promise<Blob | null> {
  const here = memory.get(id);
  if (here) return here;
  try { return (await get<Blob>(PREFIX + id)) ?? null; } catch { return null; }
}

/** An address the page can play the clip from, or null when this browser doesn't have it. */
export async function clipUrl(id: string): Promise<string | null> {
  const known = urls.get(id);
  if (known) return known;
  const clip = await readClip(id);
  if (!clip) return null;
  // Asked twice at once: both get the same address.
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(clip));
  return urls.get(id)!;
}

/** The clip's address when it was already looked up, so it can start in the first frame of a page. */
export const knownClipUrl = (id: string): string | null => urls.get(id) ?? null;

/** Is a picture (RGBA pixels) just black, like the first moment of many videos? */
export function isBlack(px: ArrayLike<number>): boolean {
  let bright = 0;
  for (let i = 0; i < px.length; i += 4) if (Math.max(px[i], px[i + 1], px[i + 2]) > 40) bright += 1;
  return bright < px.length / 4 / 50;
}

/** The seconds to try for a video's still frame: the start, then further in when that is black. */
export const stillTimes = (length: number): number[] =>
  [0, 0.25, 0.75, 1.5, 3].filter((t) => t === 0 || !Number.isFinite(length) || t < length - 0.1);

const small = (g: CanvasImageSource, x = 0, y = 0, w = 1, h = 1): boolean => {
  const k = document.createElement('canvas');
  k.width = k.height = 24;
  const ctx = k.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(g, x, y, w, h, 0, 0, 24, 24);
  return isBlack(ctx.getImageData(0, 0, 24, 24).data);
};

/** Is this saved still picture black? */
export async function isBlackPicture(src: string): Promise<boolean> {
  const i = new Image();
  i.src = src;
  try { await i.decode(); } catch { return false; }
  return small(i, 0, 0, i.naturalWidth, i.naturalHeight);
}

const within = <T>(p: Promise<T>, ms: number): Promise<T | null> => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
const event = (v: HTMLVideoElement, name: string): Promise<true> => new Promise((done) => v.addEventListener(name, () => done(true), { once: true }));

/**
 * The still frame of a video: its first frame that isn't black. Phones hand out a black picture for a video that never
 * played, so it plays for a moment first. Null when there is nothing to see.
 */
export async function videoStill(url: string, crop: ClipCrop, px: number): Promise<{ still: string; at: number } | null> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  const loaded = event(v, 'loadeddata');
  v.src = url;
  v.load();
  try {
    if (!await within(loaded, 5000)) return null;
    await within(v.play().catch(() => {}), 1500);
    v.pause();
    const box = [crop.x * v.videoWidth, crop.y * v.videoHeight, crop.w * v.videoWidth, crop.h * v.videoHeight] as const;
    for (const at of stillTimes(v.duration)) {
      const there = event(v, 'seeked');
      v.currentTime = at;
      await within(there, 2000);
      await new Promise((r) => setTimeout(r, 60)); // the frame itself can arrive just after the seek
      if (small(v, ...box)) continue;
      const k = document.createElement('canvas');
      k.width = k.height = px;
      const g = k.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(v, ...box, 0, 0, px, px);
      return { still: k.toDataURL('image/jpeg', 0.85), at };
    }
    return null;
  } finally {
    v.removeAttribute('src');
    v.load();
  }
}

/**
 * Delete clips that no saved text mentions any more. `saved` is everything the app keeps (characters, creator draft).
 * Clips picked in the last day stay, so one that another open tab is just adding is never lost.
 */
export async function pruneClips(saved: string, now = Date.now()): Promise<void> {
  try {
    const used = new Set(clipIds(saved));
    for (const k of await keys()) {
      if (typeof k !== 'string' || !k.startsWith(PREFIX)) continue;
      const id = k.slice(PREFIX.length);
      if (!used.has(id) && now - clipTime(id) > 24 * 3600_000) await del(k);
    }
  } catch { /* storage may be blocked */ }
}

/** The characters' clips as text, for a backup file. */
export async function clipsForBackup(characters: Character[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of clipIds(JSON.stringify(characters.map((c) => c.portrait ?? null)))) {
    const clip = await readClip(id);
    if (clip) out[id] = await toDataUrl(clip);
  }
  return out;
}

/** Clips inside a backup file. Returns how many were put back and kept. */
export async function clipsFromBackup(raw: unknown): Promise<number> {
  if (!raw || typeof raw !== 'object') return 0;
  let n = 0;
  for (const [id, data] of Object.entries(raw)) {
    const m = typeof data === 'string' ? /^data:((?:image|video)\/[\w.+-]+);base64,/.exec(data) : null;
    if (!m || clipIds(id)[0] !== id) continue;
    try {
      const bytes = Uint8Array.from(atob(data.slice(m[0].length)), (ch) => ch.charCodeAt(0));
      if (await saveClip(id, new Blob([bytes], { type: m[1] }))) n += 1;
    } catch { /* a damaged clip leaves the still picture */ }
  }
  return n;
}

const toDataUrl = (b: Blob): Promise<string> => new Promise((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).replace(/^data:([^;,]+)[^,]*,/, 'data:$1;base64,'));
  r.onerror = () => fail(r.error);
  r.readAsDataURL(b);
});
