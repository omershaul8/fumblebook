import { useEffect, useRef, useState } from 'react';

const FADE = 700;
const WASHES = ['Blinded', 'Unconscious', 'Frightened', 'Poisoned', 'Charmed', 'Invisible'];

/** Zigzag lightning, a chain link's place, and other drawings share a 100 × 150 sheet: the arch shows all of it, a circle its middle 100. */
const BOLTS = ['M-2 50 L13 57 L8 64 L24 73 L18 80 L31 90', 'M102 42 L88 51 L94 58 L79 67 L85 75 L72 84', 'M24 128 L33 117 L29 111 L42 101', 'M80 126 L71 116 L76 109 L66 100'];
const STONE = ['M50 24 L46 35 L53 43 L49 52', 'M53 43 L62 47', 'M4 82 L16 86 L21 96 L33 99', 'M21 96 L17 107', 'M97 74 L85 81 L81 92 L69 98 L66 110', 'M81 92 L90 101', 'M38 126 L45 115 L42 107'];
/** Shadowy claws reaching in from the edges: [where the claw starts, its bend, its tip, its width at the start] */
const CLAWS = [[-4, 58, 12, 50, 25, 57, 11], [-4, 82, 14, 78, 29, 90, 13], [-4, 108, 12, 98, 26, 104, 12], [104, 50, 86, 44, 76, 53, 11], [104, 76, 84, 70, 71, 82, 13], [104, 104, 88, 92, 75, 99, 12], [22, 20, 26, 34, 36, 40, 10], [74, 18, 74, 32, 64, 39, 10], [30, 154, 27, 126, 38, 113, 13], [70, 154, 75, 128, 63, 111, 13]];
const claw = ([x, y, bx, by, tx, ty, w]: number[]) => {
  const side = x < 0 || x > 100; // from the left or right edge the claw is wide up and down, else sideways
  const [ox, oy] = side ? [0, w / 2] : [w / 2, 0];
  return `M${x - ox} ${y - oy} Q${bx - ox * 0.7} ${by - oy * 0.7} ${tx} ${ty} Q${bx + ox * 0.7} ${by + oy * 0.7} ${x + ox} ${y + oy} Z`;
};
const CURL = 'M0 0 C2 -3 6 -1 5 3 C4 8 -4 8 -6 2 C-8 -6 0 -12 8 -9';

function Chain({ y, turn }: { y: number; turn: number }) {
  return (
    <g transform={`translate(50 ${y}) rotate(${turn})`}>
      {Array.from({ length: 11 }, (_, i) => (i - 5) * 11).map((x, i) => (i % 2
        ? <rect key={x} className="link edge" x={x - 7} y={-1.8} width={14} height={3.6} rx={1.8} />
        : <rect key={x} className="link" x={x - 8} y={-4} width={16} height={8} rx={4} />))}
    </g>
  );
}

/** Four fingers closing in from one side. */
function Hand({ side }: { side: 1 | -1 }) {
  return (
    <g transform={side < 0 ? 'translate(100 0) scale(-1 1)' : undefined}>
      {[[78, 17], [87, 22], [96, 23], [105, 19]].map(([y, reach]) => (
        <g key={y}>
          <rect className="finger" x={-14} y={y} width={14 + reach} height={9} rx={4.5} />
          <path className="nail" d={`M${reach - 5} ${y + 2.4} h2 a2.1 2.1 0 0 1 0 4.2 h-2`} />
        </g>
      ))}
    </g>
  );
}

/** What each condition draws over the picture. The still drawing already says it all; movement only adds to it. */
const MARKS: Record<string, React.ReactNode> = {
  Blinded: null,
  Charmed: [[17, 100], [80, 92], [29, 60], [73, 54], [51, 113]].map(([x, y], i) => (
    <g key={x} transform={`translate(${x} ${y})`}><path className="heart" style={{ animationDelay: `${-i * 0.9}s` }} d="M0 7 C-9 0 -7 -7 -3.4 -7 C-1.4 -7 0 -5.4 0 -4 C0 -5.4 1.4 -7 3.4 -7 C7 -7 9 0 0 7 Z" /></g>
  )),
  Deafened: [1, -1].map((side) => (
    <g key={side} transform={side < 0 ? 'translate(100 0) scale(-1 1)' : undefined}>
      {[6, 11, 16].map((r, i) => <path key={r} className="wave" style={{ animationDelay: `${i * 0.25}s` }} d={`M${r * 0.75} ${70 - r} A${r * 1.25} ${r * 1.25} 0 0 1 ${r * 0.75} ${70 + r}`} />)}
      <path className="strike" d="M3 85 L20 56" />
    </g>
  )),
  Frightened: CLAWS.map((k, i) => <path key={i} className="claw" d={claw(k)} />),
  Grappled: <><Hand side={1} /><Hand side={-1} /></>,
  Incapacitated: [[23, 49, 1], [77, 49, -1]].map(([x, y, s]) => (
    <g key={x} transform={`translate(${x} ${y}) scale(${s} 1)`}><path className="curl" d={CURL} /></g>
  )),
  Invisible: (
    <g transform="rotate(20 50 75)">
      <linearGradient id="cx-glass"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset=".5" stopColor="#fff" stopOpacity=".6" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      <rect className="glint" x={-50} y={-40} width={36} height={230} fill="url(#cx-glass)" />
    </g>
  ),
  Paralyzed: BOLTS.map((d, i) => <g key={d} className="bolt" style={{ animationDelay: `${-i * 0.7}s` }}><path className="bolt-edge" d={d} /><path d={d} /></g>),
  Petrified: STONE.map((d) => <g key={d}><path className="chip-light" d={d} transform="translate(.8 .8)" /><path className="chip-dark" d={d} /></g>),
  Poisoned: [[14, 104, 4], [25, 88, 2.4], [85, 100, 4.6], [76, 84, 2.6], [90, 74, 2], [10, 70, 2]].map(([x, y, r], i) => (
    <g key={x} transform={`translate(${x} ${y})`}><g className="bubble" style={{ animationDelay: `${-i * 0.8}s` }}><circle r={r} /><path d={`M${-r * 0.5} ${-r * 0.1} A${r * 0.5} ${r * 0.5} 0 0 1 ${r * 0.1} ${-r * 0.5}`} /></g></g>
  )),
  Prone: null,
  Restrained: <><Chain y={98} turn={14} /><Chain y={102} turn={-14} /></>,
  Stunned: [0, 1, 2].map((i) => (
    <g key={i} className="orbit-x" style={{ animationDelay: `${-i * 0.8}s` }}><g className="orbit-y" style={{ animationDelay: `${-i * 0.8}s` }}>
      <path className={`star s${i}`} d="M0 -6.5 L1.7 -2 L6.4 -1.9 L2.7 1 L4 5.6 L0 2.9 L-4 5.6 L-2.7 1 L-6.4 -1.9 L-1.7 -2 Z" />
    </g></g>
  )),
  Unconscious: [[66, 57, 0.75], [75, 45, 1], [83, 30, 1.3]].map(([x, y, s], i) => (
    <g key={x} transform={`translate(${x} ${y}) scale(${s})`}><path className="zed" style={{ animationDelay: `${i * 0.35}s` }} d="M-4 -4.5 H4 L-4 4.5 H4" /></g>
  )),
};

/** Washes over the whole picture lie under the drawn marks, so a darkened picture never hides them. */
const ORDER = Object.keys(MARKS).sort((a, b) => Number(WASHES.includes(b)) - Number(WASHES.includes(a)));

function Mark({ name, on, first }: { name: string; on: boolean; first: boolean }) {
  // Starts see-through and fades in on the next frame; there from the start when the page opens
  const [shown, setShown] = useState(first);
  useEffect(() => {
    const f = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(f);
  }, []);
  return (
    <span className={`cx cx-${name.toLowerCase()}${on && shown ? '' : ' out'}`}>
      <svg viewBox="0 0 100 150" preserveAspectRatio="xMidYMid slice">{MARKS[name]}</svg>
    </span>
  );
}

/** The marks of the conditions on the portrait. A condition that ends stays until its mark has faded away. */
export function ConditionMarks({ names }: { names: string[] }) {
  const [kept, setKept] = useState(names);
  const opened = useRef(false);
  useEffect(() => { opened.current = true; }, []);
  const added = names.filter((n) => !kept.includes(n));
  if (added.length) setKept([...kept, ...added]);
  const key = names.join();
  useEffect(() => {
    const t = setTimeout(() => setKept((k) => (k.some((n) => !key.split(',').includes(n)) ? k.filter((n) => key.split(',').includes(n)) : k)), FADE + 50);
    return () => clearTimeout(t);
  }, [key]);
  return <span className="cx-all" aria-hidden>{ORDER.filter((n) => kept.includes(n)).map((n) => <Mark key={n} name={n} on={names.includes(n)} first={!opened.current} />)}</span>;
}
