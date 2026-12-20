import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** A small bubble under (or above) the element that opened it. Closes on an outside tap, Escape or scrolling. */
export function Popover(props: { anchor: HTMLElement; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const r = props.anchor.getBoundingClientRect();
    const el = ref.current!;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const below = r.bottom + 6;
    const top = below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : below;
    setPos({ top, left });
  }, [props.anchor]);

  useEffect(() => {
    const close = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'pointerdown' && (ref.current?.contains(e.target as Node) || props.anchor.contains(e.target as Node))) return;
      props.onClose();
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [props]);

  return (
    <div ref={ref} className="popover" role="tooltip" style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden', top: 0, left: 0 }}>
      {props.children}
    </div>
  );
}

/** Track which element's popover is open: `open(key, event)` toggles it. */
export function usePopover<K extends string>() {
  const [state, setState] = useState<{ key: K; anchor: HTMLElement } | null>(null);
  return {
    key: state?.key ?? null,
    anchor: state?.anchor ?? null,
    open: (key: K, e: React.MouseEvent<HTMLElement>) => {
      const anchor = e.currentTarget;
      setState((s) => (s?.key === key ? null : { key, anchor }));
    },
    openAt: (key: K, anchor: HTMLElement) => setState({ key, anchor }),
    close: () => setState(null),
  };
}
