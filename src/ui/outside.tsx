import { useEffect, useRef, type HTMLAttributes, type RefObject, type SyntheticEvent } from 'react';
import { useBack } from './back';

/**
 * Close a floating menu or bubble when the user taps outside it. The tap only closes it: the click that follows is
 * swallowed, so nothing underneath gets pressed. Elements in `keep` (such as the button that opened it) count as inside.
 */
export function useOutsideClose(ref: RefObject<HTMLElement>, open: boolean, onClose: () => void, keep: (HTMLElement | null | undefined)[] | string = []) {
  const latest = useRef({ onClose, keep });
  latest.current = { onClose, keep };
  useEffect(() => {
    if (!open) return;
    let swallow = 0;
    const inside = (t: EventTarget | null) => !!t && t instanceof Node
      && (ref.current?.contains(t) || (typeof latest.current.keep === 'string'
        ? !!(t instanceof Element ? t : t.parentElement)?.closest(latest.current.keep)
        : latest.current.keep.some((k) => k?.contains(t))));
    const down = (e: PointerEvent) => {
      if (inside(e.target)) return;
      swallow = Date.now();
      latest.current.onClose();
    };
    const click = (e: MouseEvent) => {
      if (swallow && Date.now() - swallow < 1000) { e.preventDefault(); e.stopPropagation(); }
      swallow = 0;
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') latest.current.onClose(); };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('click', click, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
      // Let the click of the closing tap still be swallowed after unmount.
      setTimeout(() => document.removeEventListener('click', click, true), 1000);
    };
  }, [open, ref]);
}

/** For a full-screen scrim: close on a tap on the scrim itself (not its card), and keep that tap from going anywhere else. */
export const scrimClose = (onClose: () => void) => ({
  onClick: (e: SyntheticEvent) => { if (e.target === e.currentTarget) { e.preventDefault(); e.stopPropagation(); onClose(); } },
});

/** Escape closes a pop-up that has no outside-tap hook of its own. */
export function useEscape(onClose: () => void) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
}

/** A floating menu that closes on an outside tap (see useOutsideClose). `keep` is a selector for its opener. */
export function Floating({ onClose, keep, reveal, ...rest }: HTMLAttributes<HTMLDivElement> & { onClose: () => void; keep?: string; reveal?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useOutsideClose(ref, true, onClose, keep ?? []);
  useBack(onClose);
  // `reveal`: scroll just enough to show all of it.
  useEffect(() => { if (reveal) ref.current?.scrollIntoView?.({ block: 'nearest' }); }, [reveal]);
  return <div ref={ref} {...rest} />;
}
