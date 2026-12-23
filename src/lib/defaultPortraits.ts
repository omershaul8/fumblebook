import type { Character, Portrait } from './types';

/**
 * Simple drawn portraits, one per race, for characters without a picture of their own (v1.131).
 * Each is a small square SVG (200 × 200); the framed portrait shows the middle, x 34 to 166.
 */
export const FACES = ['human', 'elf', 'half-elf', 'dwarf', 'halfling', 'gnome', 'orc', 'goliath', 'tiefling', 'dragonborn', 'hooded'] as const;
export type Face = (typeof FACES)[number];

/** Which face fits a race as it is written on the sheet ("Wood Elf", "Half-Orc", "Tiefling (Infernal)"); a hooded stranger for races it doesn't know. */
export function faceFor(species: string): Face {
  const s = species.toLowerCase();
  if (/half[- ]?elf/.test(s)) return 'half-elf';
  if (/dragon|drakon|kobold|lizard/.test(s)) return 'dragonborn';
  if (/tiefling/.test(s)) return 'tiefling';
  if (/\borc\b|half[- ]?orc/.test(s)) return 'orc';
  if (/goliath/.test(s)) return 'goliath';
  if (/halfling/.test(s)) return 'halfling';
  if (/gnome/.test(s)) return 'gnome';
  if (/dwarf|duergar/.test(s)) return 'dwarf';
  if (/\belf\b|\bdrow\b|eladrin/.test(s)) return 'elf';
  if (/human/.test(s)) return 'human';
  return 'hooded';
}

const INK = '#2b1a0e';
const line = (d: string, w = 1.8) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}"/>`;
const shape = (d: string, fill: string, w = 2) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}"/>`;
/** Drawn once as given and once mirrored left to right. */
const both = (svg: string) => `${svg}<g transform="matrix(-1 0 0 1 200 0)">${svg}</g>`;

const HEAD = 'M73 80C73 54 86 45 100 45S127 54 127 80C127 104 113 125 100 126 87 125 73 104 73 80Z';
const WIDE = 'M69 80C69 54 84 45 100 45S131 54 131 80C131 104 118 124 100 125 82 124 69 104 69 80Z';
const JAW = 'M70 78C70 52 84 43 100 43S130 52 130 78C131 96 130 108 122 118 114 127 86 127 78 118 70 108 69 96 70 78Z';

const ROUND_EAR = 'M74 80C67 74 63 80 66 88 68 95 72 98 76 97Z';
const SHORT_POINT = 'M75 78C68 72 60 68 56 66 57 78 64 94 76 98Z';
const LONG_POINT = 'M76 80C66 70 52 58 42 54 45 72 58 94 77 98Z';

/** Eyes, brows, nose and mouth in ink; `y` moves them down a rounder face. */
function features(o: { iris: string; y?: number; brow?: string; nose?: string; mouth?: string; white?: string; browW?: number }): string {
  const eye = `<path d="M80 86Q88 79 96 87 88 92 80 86Z" fill="${o.white ?? '#f4ead4'}"/><circle cx="88.500" cy="85.800" r="3.700" fill="${o.iris}"/><circle cx="88.500" cy="85.800" r="1.700" fill="#160c06"/><circle cx="87.300" cy="84.400" r=".9" fill="#fff"/>${line('M79 86.500Q87 78 96.500 87.500', 2.200)}`;
  return `<g transform="translate(0 ${o.y ?? 0})">${both(eye + line(o.brow ?? 'M78 77Q86 71 95 76', o.browW ?? 2.600))}${line(o.nose ?? 'M97 88C97 96 93 101 95 104Q100 107 105 104', 1.600)}${line(o.mouth ?? 'M90 113Q100 116.500 110 113', 2)}${line('M95 119Q100 120.500 105 119', 1)}</g>`;
}

interface Look { bg: string; cloak: string; trim: string; skin: string; shade: string; head: string; back?: string; front: string; neck?: string; body?: string }

const CLOAK = 'M26 216C28 168 58 156 80 146L100 162 120 146C142 156 172 168 174 216Z';
const BROAD = 'M14 216C16 160 50 148 78 140L100 160 122 140C150 148 184 160 186 216Z';
const NECK = 'M85 112V148L100 162 115 148V112Z';
const THICK = 'M80 108V146L100 162 120 146V108Z';

const LOOKS: Record<Face, Look> = {
  human: {
    bg: '#8d6a43', cloak: '#6d2b22', trim: '#c79a45', skin: '#d9a67c', shade: '#a86f49', head: HEAD,
    back: both(shape(ROUND_EAR, '#cf9a70')) + shape('M70 96C62 60 74 36 100 35S138 60 130 96C134 104 132 112 128 116L72 116C68 112 66 104 70 96Z', '#4a2d1a'),
    front: features({ iris: '#5b3a1e' }) + shape('M72 84C70 66 76 56 92 54 104 60 120 60 127 84 134 56 122 35 100 35S66 54 72 84Z', '#4a2d1a') + line('M80 50Q92 42 106 46M118 50Q126 58 128 70', 1.2),
  },
  elf: {
    bg: '#66724a', cloak: '#2f4a33', trim: '#d2b566', skin: '#e3bd94', shade: '#b0805a', head: 'M75 80C75 54 87 46 100 46S125 54 125 80C125 100 111 125 100 128 89 125 75 100 75 80Z',
    back: shape('M72 70C62 100 64 130 58 156L84 150 80 100ZM128 70C138 100 136 130 142 156L116 150 120 100Z', '#c9a35a') + both(shape(LONG_POINT, '#dcb189') + line('M70 88C62 78 54 68 49 63', 1.2)),
    front: features({ iris: '#3f7a4a', brow: 'M77 78Q85 69 95 75', nose: 'M98 88C98 97 95 101 96.500 104Q100 106 103.500 104' }) + shape('M74 82C74 66 84 58 100 50 116 58 126 66 126 82 134 52 120 36 100 36S66 52 74 82Z', '#c9a35a') + line('M100 50V37M86 54Q80 62 78 72M114 54Q120 62 122 72', 1.2) + `<path d="M84 60Q100 68 116 60" fill="none" stroke="#e8cf86" stroke-width="2.400"/><circle cx="100" cy="64.500" r="3" fill="#3f8f7a" stroke="${INK}"/>`,
  },
  'half-elf': {
    bg: '#5d6a78', cloak: '#2c4159', trim: '#bfc6cc', skin: '#d3a27a', shade: '#9f6f4c', head: HEAD,
    back: shape('M70 74C62 98 64 116 66 130L134 130C136 116 138 98 130 74Z', '#6b3a1c') + both(shape(SHORT_POINT, '#c9956c') + line('M71 90C66 82 62 76 60 73', 1.2)),
    front: features({ iris: '#4c7088' }) + shape('M72 86C70 70 80 62 84 52 96 62 116 62 128 86 136 54 122 36 100 36S64 52 72 86Z', '#6b3a1c') + line('M84 52Q94 44 108 46M118 54Q126 62 128 72', 1.2),
  },
  dwarf: {
    bg: '#7a5230', cloak: '#54585c', trim: '#c08a3a', skin: '#d29a74', shade: '#9c6340', head: WIDE, neck: THICK, body: BROAD,
    back: both(shape(ROUND_EAR, '#c58b64')) + shape('M66 90C58 56 74 34 100 34S142 56 134 90L132 112H68Z', '#93451c'),
    front: features({ iris: '#4f5f3a', brow: 'M76 78Q86 71 96 78', browW: 5, nose: 'M96 88C95 95 90 99 92 104Q100 109 108 104C110 99 105 95 104 88', mouth: 'M0 0' })
      + shape('M68 82C70 96 76 104 84 106 92 102 108 102 116 106 124 104 130 96 132 82 140 118 134 152 118 172 112 182 104 186 100 192 96 186 88 182 82 172 66 152 60 118 68 82Z', '#a8511f')
      + shape('M100 107C92 102 80 106 74 116 86 120 95 118 100 113 105 118 114 120 126 116 120 106 108 102 100 107Z', '#b9602a')
      + line('M84 126Q86 150 92 168M116 126Q114 150 108 168M100 122V182M74 118Q74 138 80 154M126 118Q126 138 120 154', 1.2)
      + shape('M92 160H108V169H92Z', '#d2a54c', 1.6) + shape('M70 82C68 62 80 54 100 54S132 62 130 82C140 52 124 33 100 33S60 52 70 82Z', '#93451c') + line('M100 54V35M84 57Q80 46 86 38M116 57Q120 46 114 38', 1.2),
  },
  halfling: {
    bg: '#86803f', cloak: '#5f6b2e', trim: '#d8b25a', skin: '#e0ab80', shade: '#b07750', head: 'M70 84C70 58 84 50 100 50S130 58 130 84C130 106 116 124 100 124S70 106 70 84Z',
    back: both(shape('M73 82C66 76 60 74 57 74 58 84 65 97 75 98Z', '#d69d70')),
    front: features({ iris: '#6b4522', y: 3, mouth: 'M87 109Q100 120 113 109', nose: 'M97 90C97 96 93 98 95 101Q100 104 105 101' }) + both('<ellipse cx="80" cy="103" rx="7" ry="4.500" fill="#cf6a48" opacity=".4"/>')
      + shape('M70 86C62 84 60 72 66 68 60 58 68 48 76 50 78 38 92 34 99 40 108 32 122 38 123 49 134 48 140 60 134 68 140 74 138 84 130 86 130 74 124 70 120 66 112 70 106 66 102 62 96 68 88 68 84 64 78 70 72 72 70 86Z', '#6a3f1e') + line('M78 52Q84 48 88 54M98 42Q104 46 100 53M114 52Q120 48 124 54M70 70Q76 66 78 72M128 70Q123 65 121 71', 1.2),
  },
  gnome: {
    bg: '#5f7470', cloak: '#6a3d6b', trim: '#d9b45c', skin: '#dda886', shade: '#ab7352', head: 'M72 84C72 58 85 50 100 50S128 58 128 84C128 104 114 124 100 125 86 124 72 104 72 84Z',
    back: shape('M68 66C52 58 46 70 52 78 44 86 50 98 60 98L74 96ZM132 66C148 58 154 70 148 78 156 86 150 98 140 98L126 96Z', '#e6dfd0') + both(shape(SHORT_POINT, '#d29a78')),
    front: features({ iris: '#3c7f8c', y: 2, brow: 'M77 76Q86 67 96 75', browW: 3.4, nose: 'M96 88C94 94 89 99 92 104Q100 110 108 104C111 99 106 94 104 88', mouth: 'M88 113Q100 121 112 113' }).split(`stroke="${INK}" stroke-width="3.4"`).join('stroke="#cfc6b4" stroke-width="4"')
      + shape('M72 78C74 64 86 62 100 62S126 64 128 78C138 56 122 40 100 40S62 56 72 78Z', '#e6dfd0')
      + `${line('M72 60Q100 50 128 60', 6)}<path d="M72 60Q100 50 128 60" fill="none" stroke="#7a4a22" stroke-width="3.600"/>` + both(`<circle cx="88" cy="53" r="9" fill="#a9d3d6" stroke="${INK}" stroke-width="2"/><circle cx="88" cy="53" r="9" fill="none" stroke="#c9973c" stroke-width="3.400"/><path d="M84 50Q87 46 91 48" fill="none" stroke="#fff" stroke-width="1.600"/><circle cx="88" cy="53" r="11" fill="none" stroke="${INK}" stroke-width="1.400"/>`),
  },
  orc: {
    bg: '#6e6a48', cloak: '#4a3a2c', trim: '#a9a08c', skin: '#8a9a66', shade: '#5d6c42', head: JAW, neck: THICK, body: BROAD,
    back: both(shape(SHORT_POINT, '#7d8d5a') + `<circle cx="64" cy="90" r="3.400" fill="none" stroke="#d2a54c" stroke-width="2"/>`) + shape('M88 44C84 26 94 20 100 20S116 26 112 44Z', '#1f1712'),
    front: features({ iris: '#a3661c', brow: 'M76 75Q86 77 96 81', browW: 4.4, nose: 'M95 88C94 96 88 99 90 104Q95 107 100 104 105 107 110 104C112 99 106 96 105 88', mouth: 'M84 115Q100 110 116 115' })
      + both(shape('M86 116C85 110 86 105 88 101 91 105 92 110 92 115Z', '#f0e4c4', 1.6)) + shape('M72 72C76 58 88 54 100 54S124 58 128 72C132 50 118 40 100 40S68 50 72 72Z', '#1f1712') + line('M88 52Q90 44 96 42M112 52Q110 44 104 42', 1) + `<path d="M116 88L124 104" stroke="#5d6c42" stroke-width="2.600"/>`,
  },
  goliath: {
    bg: '#76808a', cloak: '#6f5a45', trim: '#e4dac6', skin: '#b4aba2', shade: '#7f766f', head: JAW, neck: THICK, body: BROAD,
    back: both(shape(ROUND_EAR, '#a49b92')),
    front: features({ iris: '#4e7f9e', brow: 'M76 77Q86 74 96 79', browW: 4, nose: 'M96 88C95 97 90 100 92 104Q100 107 108 104C110 100 105 97 104 88', mouth: 'M88 114Q100 113 112 114' })
      + '<g fill="none" stroke="#4d5f6e" stroke-width="3.600" opacity=".85"><path d="M100 46V68M91 48Q90 60 93 70M109 48Q110 60 107 70"/><path d="M75 94L86 101M74 102L84 109M125 94L114 101M126 102L116 109M96 121V125M104 121V125"/></g>',
  },
  tiefling: {
    bg: '#5a3350', cloak: '#2c2233', trim: '#c79a45', skin: '#b5524a', shade: '#7e2f35', head: 'M74 80C74 54 87 46 100 46S126 54 126 80C126 101 111 124 100 128 89 124 74 101 74 80Z',
    back: shape('M70 72C60 100 62 128 62 146L138 146C138 128 140 100 130 72Z', '#1d1420') + both(shape(SHORT_POINT, '#a6473f')),
    front: features({ iris: '#f0b73a', white: '#f7d984', brow: 'M77 79Q84 71 95 77' }) + shape('M73 84C74 68 86 62 100 54 114 62 126 68 127 84 134 54 120 38 100 38S66 54 73 84Z', '#1d1420')
      + both(shape('M80 58C70 50 64 38 68 20 70 12 76 8 82 8 77 14 76 22 79 32 82 42 90 48 94 52 90 58 85 60 80 58Z', '#5e4a42') + line('M67 32Q72 33 78 29M69 42Q75 42 82 37M75 51Q81 50 87 45', 1.2)),
  },
  dragonborn: {
    bg: '#8a5a34', cloak: '#38424e', trim: '#c9a04a', skin: '#a8622e', shade: '#6f3a1a', head: 'M72 74C72 54 84 44 100 44S128 54 128 74C128 86 122 92 120 102 118 118 112 128 100 129 88 128 82 118 80 102 78 92 72 86 72 74Z', neck: THICK, body: BROAD,
    back: both(shape('M80 54C66 48 56 36 50 16 66 26 82 32 94 48Z', '#d8c39a') + line('M58 27L63 24M65 37L72 32M74 45L81 39', 1.2) + shape('M74 70L50 64 64 78 48 86 68 92 58 104 80 104Z', '#8d4c22')),
    front: `<path d="M86 96Q100 90 114 96L112 118Q100 127 88 118Z" fill="#c58a4c" opacity=".55"/>`
      + both(`<path d="M78 76Q87 72 95 82 86 86 78 76Z" fill="#f2c443" stroke="${INK}" stroke-width="1.800"/><path d="M87 75.500V82" stroke="#160c06" stroke-width="2.400"/>` + line('M74 72Q86 66 97 78', 3.4) + shape('M91 103Q94 100 97 104 94 106 91 103Z', INK, 1) + line('M100 116Q90 118 82 108', 2) + shape('M86 113L89 120 92 115Z', '#f4ead4', 1.2) + line('M76 88Q80 90 82 96M97 84Q94 92 92 97', 1.2))
      + `<g fill="#8d4c22" stroke="${INK}" stroke-width="1.200"><path d="M100 46L107 54 100 63 93 54Z"/><path d="M100 63L105 70 100 78 95 70Z"/><path d="M100 78L104 84 100 91 96 84Z"/><path d="M88 50L93 55 88 62 83 56ZM112 50L117 56 112 62 107 55Z"/></g>` + line('M91 124Q100 128 109 124', 1),
  },
  hooded: {
    bg: '#6b5a44', cloak: '#3b3a45', trim: '#b99a55', skin: '#c89b76', shade: '#7d5b41', head: HEAD,
    back: shape('M54 154C46 104 52 26 100 22S154 104 146 154Z', '#3b3a45'),
    front: features({ iris: '#7a6a4a' }) + `<path d="M73 80C73 54 86 45 100 45S127 54 127 80C127 90 124 98 120 106 118 84 110 78 100 78S82 84 80 106C76 98 73 90 73 80Z" fill="#17120f" opacity=".5"/>`
      + shape('M60 150C48 104 54 24 100 20S152 104 140 150C134 146 128 142 124 134 132 112 134 60 100 50 66 60 68 112 76 134 72 142 66 146 60 150Z', '#484756') + line('M62 112Q58 70 78 42M138 112Q142 70 122 42M100 22V48', 1.2),
  },
};

function draw(face: Face, tint: Tint | null): string {
  const l = LOOKS[face];
  const hatch = Array.from({ length: 17 }, (_, i) => `M${-60 + i * 16} 202L${40 + i * 16} -2`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="512" height="512" stroke-linecap="round" stroke-linejoin="round">`
    + `<defs><radialGradient id="b" cx=".5" cy=".38" r=".72"><stop offset="0" stop-color="#ead6a8"/><stop offset=".45" stop-color="${l.bg}"/><stop offset="1" stop-color="#1e120a"/></radialGradient><clipPath id="h"><path d="${l.head}"/></clipPath>`
    + `<linearGradient id="s" x1="0" x2="1" y2=".25"><stop offset=".5" stop-color="${l.shade}" stop-opacity="0"/><stop offset="1" stop-color="${l.shade}" stop-opacity=".85"/></linearGradient></defs>`
    + `<path fill="url(#b)" d="M0 0H200V200H0Z"/><path d="${hatch}" stroke="${INK}" stroke-width=".8" opacity=".16"/>`
    + `${l.back ?? ''}${shape(l.neck ?? NECK, l.shade)}<g transform="translate(0 -11)">${shape(l.body ?? CLOAK, l.cloak)}`
    + `<path d="M${l.body ? '80 143L100 162 120 143' : '82 148L100 163 118 148'}" fill="none" stroke="${l.trim}" stroke-width="5"/><path d="M100 164V216" stroke="${INK}" stroke-width="1.400"/><circle cx="100" cy="167" r="5" fill="${l.trim}" stroke="${INK}" stroke-width="1.600"/>`
    + `${line('M58 172Q54 186 54 214M142 172Q146 186 146 214M76 166Q72 184 74 214M124 166Q128 184 126 214', 1.200)}</g>`
    + `${shape(l.head, l.skin)}<path clip-path="url(#h)" d="M60 30H140V140H60Z" fill="url(#s)"/>${l.front}</svg>`;
  return tint ? tint.reduce((s, [from, to]) => s.split(from).join(to), svg) : svg;
}

/** Colours changed for a lineage: [colour in the drawing, colour to use]. */
type Tint = [string, string][];
/** Dragonborn scales: skin, shadow, plates, snout. */
const SCALES: Record<string, [string, string, string, string]> = {
  black: ['#55555f', '#26262d', '#3a3a43', '#85858f'], blue: ['#46709e', '#223f63', '#31557f', '#86a9c9'], brass: ['#b8964d', '#75592a', '#94743a', '#dcc588'],
  bronze: ['#8f7040', '#54401f', '#705630', '#bda273'], copper: ['#a8622e', '#6f3a1a', '#8d4c22', '#c58a4c'], gold: ['#cda43a', '#8a6619', '#a98428', '#ead28a'],
  green: ['#567f49', '#2d4c27', '#406637', '#93b081'], red: ['#a53a2c', '#651a14', '#842a20', '#d0785e'], silver: ['#a7afb7', '#646d77', '#848d97', '#d6dbe0'], white: ['#dcdcd4', '#94978f', '#b9bbb2', '#f4f4ee'],
};
const DROW: Tint = [['#e3bd94', '#7d748c'], ['#b0805a', '#4a4358'], ['#dcb189', '#746b83'], ['#c9a35a', '#e4e1e8'], ['#e8cf86', '#b9bcc8'], ['#3f7a4a', '#b0413a'], ['#66724a', '#4a4668'], ['#2f4a33', '#33284a'], ['#3f8f7a', '#a03a5a']];

type Drawn = Pick<Character, 'species'> & Partial<Pick<Character, 'subraceId' | 'features'>>;

/** A lineage that changes the colours: drow, or a dragonborn's kind of dragon ('' for none). */
export function tintFor(c: Drawn): string {
  const face = faceFor(c.species);
  const words = [c.species, c.subraceId ?? '', ...(c.features ?? []).map((f) => f.name).filter((n) => /ancest|lineage/i.test(n))].join(' ').toLowerCase();
  if (face === 'elf') return /\bdrow\b|dark elf/.test(words) ? 'drow' : '';
  if (face === 'dragonborn') return Object.keys(SCALES).find((k) => new RegExp(`\\b${k}\\b`).test(words)) ?? '';
  return '';
}

const cache = new Map<string, string>();
/** The drawn portrait for a character's race as an image address. */
export function defaultPortrait(c: Drawn): string {
  const face = faceFor(c.species), kind = tintFor(c), key = `${face} ${kind}`;
  let url = cache.get(key);
  if (!url) {
    const base = SCALES.copper;
    const tint: Tint | null = kind === 'drow' ? DROW : kind ? SCALES[kind].map((to, i) => [base[i], to]) : null;
    cache.set(key, (url = `data:image/svg+xml,${encodeURIComponent(draw(face, tint))}`));
  }
  return url;
}

/** The portrait to show on the sheet: your own picture, or the drawn one for the race with health effects on. */
export const shownPortrait = (c: Drawn & Pick<Character, 'portrait'>): Portrait => c.portrait ?? { main: defaultPortrait(c), effects: true };
