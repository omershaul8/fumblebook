import { useEffect, useRef } from 'react';

/**
 * The phone's Back button closes what is open on top (a pop-up, a form, a step of a wizard) before it leaves the page.
 * While anything is open, one extra history entry stands in for all of it: Back uses that entry up, the top layer
 * closes, and a new entry is added if more is still open. When the last one is closed on screen, the entry is removed.
 */
type Layer = { close: () => void };
const layers: Layer[] = [];
/** The address the extra entry was added at, or null when there is none. */
let armedAt: string | null = null;
let leaving = false;
let timer = 0;

const isLayer = () => !!(window.history.state as { layer?: boolean } | null)?.layer;
// Closing one thing often opens the next in the same tick, so wait until things settle.
const settle = () => { window.clearTimeout(timer); timer = window.setTimeout(sync, 0); };

function sync() {
  if (leaving) return;
  try {
    if (layers.length && armedAt === null) {
      window.history.pushState({ layer: true }, '');
      armedAt = window.location.hash;
    } else if (!layers.length && armedAt !== null) {
      armedAt = null;
      // Unless another page was opened meanwhile, the extra entry is the current one: step back over it.
      if (isLayer()) {
        leaving = true;
        window.history.back();
        window.setTimeout(left, 400);
      }
    }
  } catch { /* a preview may not allow history changes; Back then leaves the page as before */ }
}

function left() {
  if (!leaving) return;
  leaving = false;
  settle();
}

function onPop() {
  if (leaving) { left(); return; }
  if (armedAt === null) return;
  const here = window.location.hash === armedAt;
  armedAt = null;
  if (here) layers[layers.length - 1]?.close();
  settle();
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', onPop);
  // After a reload nothing is open any more, so an entry left from before would only swallow a press.
  try { if (isLayer()) window.history.back(); } catch { /* see above */ }
}

/** While `open`, the Back button calls `onBack` instead of leaving the page. */
export function useBack(onBack: () => void, open = true) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    if (!open) return;
    const layer: Layer = { close: () => latest.current() };
    layers.push(layer);
    settle();
    return () => { layers.splice(layers.indexOf(layer), 1); settle(); };
  }, [open]);
}
