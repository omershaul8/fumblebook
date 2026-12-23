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

/** Side of the saved square image in pixels (about 30–60 KB as JPEG); sharp enough for the framed picture on a phone. */
export const PORTRAIT_PX = 512;

/** Conditions that move the portrait itself (with effects on); these replace the small corner icon. */
export const MOVING_CONDITIONS = ['Invisible', 'Frightened', 'Poisoned', 'Charmed', 'Stunned'] as const;

/** Class names for the moving condition effects, plus a turning ring while concentrating. */
export function portraitMotion(conditions: string[], concentrating: boolean): string[] {
  const out = MOVING_CONDITIONS.filter((n) => conditions.includes(n)).map((n) => `mv-${n.toLowerCase()}`);
  if (concentrating) out.push('mv-concentrating');
  return out;
}

/** The corner icon when conditions move the picture: the top condition that has no moving effect. */
export function iconCondition(conditions: string[]): (typeof CONDITION_ICONS)[number] | null {
  return topCondition(conditions.filter((n) => !(MOVING_CONDITIONS as readonly string[]).includes(n)));
}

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
