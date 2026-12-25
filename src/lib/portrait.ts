import type { Character, HealthStage, Portrait } from './types';

export type ShownStage = HealthStage | 'dead';

/** Which health stage the portrait shows: by HP share, and dead after three failed death saves. */
export function healthStage(c: Pick<Character, 'hp' | 'deathSaves'>, max = c.hp.max): ShownStage {
  const { current } = c.hp;
  if (current <= 0) return c.deathSaves.failures >= 3 ? 'dead' : 'down';
  const f = max > 0 ? current / max : 1;
  if (f <= 0.25) return 'critical';
  if (f <= 0.5) return 'bloodied';
  if (f < 1) return 'hurt';
  return 'healthy';
}

export const STAGE_INFO: Record<HealthStage, { name: string; range: string }> = {
  healthy: { name: 'Healthy', range: '100%' },
  hurt: { name: 'Hurt', range: 'below 100%' },
  bloodied: { name: 'Bloodied', range: '≤ 50%' },
  critical: { name: 'Critical', range: '≤ 25%' },
  down: { name: 'Down', range: '0 HP' },
};

/**
 * The picture to show and which effect to draw on it. Your own stage photo is shown as it is;
 * otherwise the main photo gets the stage's effect (if effects are on). Dead uses the Down picture, always darkened.
 */
export function portraitView(p: Portrait, stage: ShownStage): { src: string; effect: ShownStage | null } {
  const key: HealthStage = stage === 'dead' ? 'down' : stage;
  const own = p.stages?.[key];
  if (stage === 'dead') return { src: own ?? p.main, effect: p.effects ? 'dead' : null };
  if (own) return { src: own, effect: null };
  return { src: p.main, effect: p.effects && stage !== 'healthy' ? stage : null };
}

/** How a condition changes the picture itself; what is left out stays as it is. `sat`, `bright` and `contrast` multiply. */
interface ConditionLook { sat?: number; bright?: number; contrast?: number; sepia?: number; hue?: number; blur?: number; fade?: number; turn?: number }

const CONDITION_LOOKS: Record<string, ConditionLook> = {
  Blinded: { bright: 0.8, blur: 0.8 },
  Charmed: { sat: 1.1 },
  Deafened: { sat: 0.8 },
  Frightened: { sat: 0.5, bright: 0.85, contrast: 1.1 },
  Grappled: {},
  Incapacitated: { sat: 0.6, bright: 0.9 },
  Invisible: { fade: 0.38 },
  Paralyzed: { sat: 0.6, bright: 0.9, contrast: 1.1 },
  Petrified: { sat: 0, contrast: 1.1, sepia: 0.18 },
  Poisoned: { sepia: 0.35, hue: 45 },
  Prone: { turn: 90 },
  Restrained: {},
  Stunned: { sat: 0.85 },
  Unconscious: { sat: 0.55, bright: 0.65 },
};

/** Conditions that already mean another one: only the stronger one is drawn. */
const COVERS: Record<string, string[]> = {
  Petrified: ['Incapacitated', 'Paralyzed', 'Poisoned', 'Frightened'],
  Unconscious: ['Incapacitated', 'Stunned', 'Blinded'],
  Paralyzed: ['Incapacitated'],
  Stunned: ['Incapacitated'],
  Restrained: ['Grappled'],
};

/** The conditions drawn on the portrait, each with its own mark. A dead character shows only the skull. */
export function drawnConditions(conditions: string[], stage: ShownStage): string[] {
  if (stage === 'dead') return [];
  const covered = new Set(conditions.flatMap((n) => COVERS[n] ?? []));
  return conditions.filter((n) => n in CONDITION_LOOKS && !covered.has(n));
}

/**
 * The picture's colours, see-through and turn for the drawn conditions together. The filter always has the same functions
 * in the same order, so the browser can blend from one state to the next. It never gets too dark to make out.
 */
export function conditionLook(drawn: string[]): { filter: string; opacity: number; rotate: string } {
  const looks = drawn.map((n) => CONDITION_LOOKS[n]);
  const times = (k: 'sat' | 'bright' | 'contrast', least: number) => Math.round(Math.max(least, looks.reduce((x, l) => x * (l[k] ?? 1), 1)) * 100) / 100;
  const most = (k: 'sepia' | 'hue' | 'blur' | 'turn') => Math.max(0, ...looks.map((l) => l[k] ?? 0));
  return {
    filter: `saturate(${times('sat', 0)}) brightness(${times('bright', 0.5)}) contrast(${Math.min(1.15, times('contrast', 1))}) sepia(${most('sepia')}) hue-rotate(${most('hue')}deg) blur(${most('blur')}cqh)`,
    opacity: Math.min(1, ...looks.map((l) => l.fade ?? 1)),
    rotate: `${most('turn')}deg`,
  };
}

/**
 * The square of the source image to keep. zoom 1 = the largest square that fits (shorter side);
 * x/y move it across the spare room, from -1 (left/top) to 1 (right/bottom).
 */
export function cropRect(w: number, h: number, zoom: number, x: number, y: number): { sx: number; sy: number; size: number } {
  const size = Math.min(w, h) / Math.max(1, zoom);
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const sx = ((w - size) / 2) * (1 + clamp(x));
  const sy = ((h - size) / 2) * (1 + clamp(y));
  return { sx, sy, size };
}

/** Side of the saved square image in pixels (about 30–60 KB as JPEG); sharp enough for the framed picture on a phone. */
export const PORTRAIT_PX = 512;

/** What a change of current HP looks like on the portrait: damage, healing, or nothing. */
export function hpReaction(before: number, after: number): 'hit' | 'heal' | null {
  return after < before ? 'hit' : after > before ? 'heal' : null;
}

/** Heartbeat length in seconds while Critical: faster as HP falls (about 0.6 s near 0, 1.1 s at a quarter). */
export function heartbeat(current: number, max: number): number {
  const f = max > 0 ? Math.max(0, Math.min(0.25, current / max)) : 0.25;
  return Math.round((0.6 + f * 2) * 100) / 100;
}

/** The concentration spell as written round the portrait's arch: long names get smaller letters, very long ones are cut. */
export function archName(spell: string): { text: string; size: number } {
  const name = spell.trim();
  const text = name.length > 36 ? `${name.slice(0, 35).trimEnd()}…` : name;
  // A letter is about 0.55 of the font size wide; the ✦ on each side and their spaces count as four letters
  return { text, size: Math.min(15, Math.round((215 / (0.55 * (text.length + 4))) * 10) / 10) };
}
