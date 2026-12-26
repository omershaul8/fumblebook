import { useSyncExternalStore } from 'react';

/** Chrome and Samsung Internet hand over their install question, so the Settings button can ask it. Safari has no such thing. */
interface InstallEvent extends Event { prompt(): Promise<unknown> }
let question: InstallEvent | null = null;
let done = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

/** Opened from its icon, without the browser's bars. */
export const runsAsApp = (): boolean =>
  ['fullscreen', 'standalone'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches) || (navigator as { standalone?: boolean }).standalone === true;

/** The website has a manifest; the one-page preview doesn't and can't be installed. */
const canInstallHere = (): boolean => window.self === window.top && !!document.querySelector('link[rel="manifest"]');

export function setUpInstall(): void {
  if (!canInstallHere()) return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); question = e as InstallEvent; tell(); });
  window.addEventListener('appinstalled', () => { question = null; done = true; tell(); });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => { /* the site works without it */ });
}

export type InstallState = 'no' | 'ask' | 'by-hand' | 'done';
const state = (): InstallState => (done ? 'done' : !canInstallHere() || runsAsApp() ? 'no' : question ? 'ask' : 'by-hand');

export function useInstall(): [InstallState, () => void] {
  const s = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, state);
  // A question can be asked once; after a "no" the browser hands over a new one later.
  return [s, () => { const q = question; question = null; if (q) void q.prompt().finally(tell); }];
}
