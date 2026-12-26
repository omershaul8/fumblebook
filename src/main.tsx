import './lib/oldName'; // first: moves data saved under the app's old name before anything reads it
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadLibrary } from './lib/library';
import { pruneClips } from './lib/clips';
import { savedText } from './lib/storage';
import './styles.css';
import './pages.css';
import { applyAppLook } from './ui/appLook';
import { setUpInstall } from './ui/install';

/* The visible screen height. On phones 100vh is the height with the address bar hidden, so a short page
   came out a little taller than the screen; every page now starts exactly one screen tall. */
const setAppHeight = () => document.documentElement.style.setProperty('--app-h', `${Math.round(window.visualViewport?.height ?? window.innerHeight)}px`);
setAppHeight();
window.addEventListener('resize', setAppHeight);
window.visualViewport?.addEventListener('resize', setAppHeight);
applyAppLook();
setUpInstall();

// Imported books come first, so characters made with them open with their rules in place.
void loadLibrary().then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
));

// Clips of portraits that were removed or replaced. Skipped when nothing could be read, so a storage hiccup deletes nothing.
const saved = savedText();
if (saved) void pruneClips(saved);
