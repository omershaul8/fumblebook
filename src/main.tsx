import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadLibrary } from './lib/library';
import './styles.css';
import './pages.css';
import { applyAppLook } from './ui/appLook';

/* The visible screen height. On phones 100vh is the height with the address bar hidden, so a short page
   came out a little taller than the screen; every page now starts exactly one screen tall. */
const setAppHeight = () => document.documentElement.style.setProperty('--app-h', `${Math.round(window.visualViewport?.height ?? window.innerHeight)}px`);
setAppHeight();
window.addEventListener('resize', setAppHeight);
window.visualViewport?.addEventListener('resize', setAppHeight);
applyAppLook();

// Imported books come first, so characters made with them open with their rules in place.
void loadLibrary().then(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
));
