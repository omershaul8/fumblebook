import type { Character, HealthStage, Portrait } from './types';

export type ShownStage = HealthStage | 'dead';

/** Which health stage the portrait shows: by HP share, and dead after three failed death saves. */
export function healthStage(c: Pick<Character, 'hp' | 'deathSaves'>): ShownStage {
  const { current, max } = c.hp;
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

/** Conditions in order of how much they matter, with an icon; the first one the character has is shown on the photo. */
export const CONDITION_ICONS: { name: string; icon: string; tint?: string }[] = [
  { name: 'Unconscious', icon: '💤' }, { name: 'Petrified', icon: '🪨', tint: 'stone' }, { name: 'Paralyzed', icon: '⚡' },
  { name: 'Stunned', icon: '💫' }, { name: 'Incapacitated', icon: '😵' }, { name: 'Restrained', icon: '⛓️' },
  { name: 'Frightened', icon: '😱' }, { name: 'Charmed', icon: '💖', tint: 'pink' }, { name: 'Poisoned', icon: '🤢', tint: 'green' },
  { name: 'Grappled', icon: '✊' }, { name: 'Blinded', icon: '🙈' }, { name: 'Deafened', icon: '🙉' }, { name: 'Prone', icon: '🛌' },
  { name: 'Invisible', icon: '👻', tint: 'faint' },
];

export function topCondition(conditions: string[]): (typeof CONDITION_ICONS)[number] | null {
  return CONDITION_ICONS.find((x) => conditions.includes(x.name)) ?? null;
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

/** Side of the saved square image in pixels (about 15–30 KB as JPEG). */
export const PORTRAIT_PX = 320;
