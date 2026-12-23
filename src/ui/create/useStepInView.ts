import { useEffect, useRef } from 'react';

/** Keeps the current step in the middle of a wizard's step row, which scrolls sideways on narrow screens. */
export function useStepInView(step: string) {
  const row = useRef<HTMLOListElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    const center = (behavior: ScrollBehavior) => {
      const box = row.current;
      const on = box?.querySelector('button.on')?.getBoundingClientRect();
      if (!box || !on) return;
      const r = box.getBoundingClientRect();
      box.scrollTo?.({ left: box.scrollLeft + on.left + on.width / 2 - (r.left + r.width / 2), behavior });
    };
    center(opened.current ? 'smooth' : 'auto');
    if (opened.current) return;
    opened.current = true;
    // The names change width when the fonts arrive.
    document.fonts?.ready.then(() => center('auto'));
  }, [step]);
  return row;
}
