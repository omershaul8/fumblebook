import { useState } from 'react';

/** The app's overall look. Midnight is the dark teal design; Manuscript is the parchment "scribe" design. */
export type AppLook = 'midnight' | 'manuscript';
export const APP_LOOKS: { id: AppLook; name: string; blurb: string }[] = [
  { id: 'manuscript', name: 'Manuscript', blurb: 'Parchment, brown ink, gold and red, like an illuminated book' },
  { id: 'midnight', name: 'Midnight', blurb: 'Dark navy with teal and gold' },
];
const KEY = 'fumblebook.look.v1';

function read(): AppLook {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'midnight' || v === 'manuscript') return v;
  } catch { /* preview may block storage */ }
  return 'manuscript';
}

export function applyAppLook(l: AppLook = read()) {
  document.documentElement.dataset.look = l;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', l === 'manuscript' ? '#e9d6aa' : '#070b14');
}

export function useAppLook(): [AppLook, (l: AppLook) => void] {
  const [look, setLook] = useState(read);
  const set = (l: AppLook) => {
    try { localStorage.setItem(KEY, l); } catch { /* preview may block storage */ }
    applyAppLook(l);
    setLook(l);
  };
  return [look, set];
}
