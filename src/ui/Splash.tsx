import { useEffect, useState } from 'react';
import splashJpg from '../assets/splash.jpg';
import { APP_VERSION } from '../version';

/** Opening splash (Omer chose mockup A in ui-redesign/fantasy/splash/): title in the sky of the arch.
 * Fades out by itself after a moment, or at once on tap. */
export function Splash() {
  const [phase, setPhase] = useState<'show' | 'fade' | 'gone'>('show');
  useEffect(() => {
    if (phase === 'show') {
      // Stay until the book fonts have arrived (fonts normally arrive well within the 5 s), so the pages never open in a stand-in font.
      let gone = false;
      const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
      const ready = Promise.race([fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 5000))]);
      const t = setTimeout(() => { void ready.then(() => { if (!gone) setPhase('fade'); }); }, 5000);
      return () => { gone = true; clearTimeout(t); };
    }
    if (phase === 'fade') { const t = setTimeout(() => setPhase('gone'), 600); return () => clearTimeout(t); }
  }, [phase]);
  if (phase === 'gone') return null;
  return (
    <div className={`splash${phase === 'fade' ? ' fade' : ''}`} style={{ backgroundImage: `url(${splashJpg})` }} onClick={() => setPhase('fade')} role="presentation">
      <div className="splash-title">
        <div className="splash-name"><b>P</b>alimpsest</div>
        <div className="splash-rule" />
        <div className="splash-sub">a tome of heroes</div>
      </div>
      <div className="splash-tap">✦ tap to open the tome ✦</div>
      <div className="splash-ver">v{APP_VERSION}</div>
    </div>
  );
}
