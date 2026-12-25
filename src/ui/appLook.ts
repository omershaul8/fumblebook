import { useState } from 'react';

/** The app's overall look. Midnight is the dark teal design; Turning Pages writes the sheet in ink on the pages of a book. */
export type AppLook = 'midnight' | 'pages';
export const APP_LOOKS: { id: AppLook; name: string; blurb: string }[] = [
  { id: 'pages', name: 'Turning Pages', blurb: 'Written in ink on the pages of a book; swipe to turn the page' },
  { id: 'midnight', name: 'Midnight', blurb: 'Dark navy with teal and gold' },
];
const KEY = 'fumblebook.look.v1';

function read(): AppLook {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'midnight' || v === 'pages') return v;
    if (v === 'manuscript') return 'pages'; // the earlier parchment trial
  } catch { /* preview may block storage */ }
  return 'pages';
}

export function applyAppLook(l: AppLook = read()) {
  document.documentElement.dataset.look = l;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', l === 'pages' ? '#2b180c' : '#070b14');
}

/** Current look without subscribing (for components that only need to branch once per render). */
export function currentLook(): AppLook {
  return (document.documentElement.dataset.look as AppLook) || read();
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

const LOOK_FONTS: Record<AppLook, RegExp> = { pages: /EB Garamond|IM Fell|Grenze|Unifraktur/, midnight: /Fredoka|Inter/ };

/** Fetch every font of the look now. Browsers only fetch a font when it is first used, so the first sheet opened without its name and numbers. */
export async function loadLookFonts(): Promise<void> {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
  if (!fonts) return;
  const names = new Set([...fonts].filter((f) => LOOK_FONTS[currentLook()].test(f.family)).map((f) => `${f.style} ${f.weight} 16px "${f.family.replace(/["']/g, '')}"`));
  await Promise.all([...names].map((n) => fonts.load(n, 'Aa1').catch(() => [])));
}
