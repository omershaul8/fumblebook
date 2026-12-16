import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { APP_VERSION } from './version';

function App() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
      <h1>
        Fumblebook <small style={{ fontSize: 14, opacity: 0.6 }}>v{APP_VERSION}</small>
      </h1>
      <p>Coming soon.</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
