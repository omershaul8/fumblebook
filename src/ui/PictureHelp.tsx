import { useCallback } from 'react';
import { CLIP_MAX } from '../lib/clips';
import { defaultPortrait } from '../lib/defaultPortraits';
import { PORTRAIT_PX } from '../lib/portrait';
import type { Character } from '../lib/types';
import { currentLook } from './appLook';
import { InfoPop } from './create/parts';

/** The part of a square picture that the sheet shows: an arch as wide as the frame (134 of 204), or Midnight's circle. */
const ARCH = 'M35 204V67a67 67 0 0 1 134 0V204Z';
const CIRCLE = 'M2 102a100 100 0 0 1 200 0a100 100 0 0 1 -200 0Z';

/** Help for picking a portrait (Omer chose B from portrait/help/): what the frame cuts off, where the face goes, and the best files. */
export function PictureHelp({ c, onClose }: { c: Character; onClose: () => void }) {
  const src = defaultPortrait(c);
  const pages = currentLook() === 'pages';
  const shape = pages ? ARCH : CIRCLE;
  const px = `${PORTRAIT_PX} × ${PORTRAIT_PX}`;
  return (
    <InfoPop title="Best picture or video" onClose={useCallback(() => onClose(), [onClose])}>
      <div className="ph-fig">
        <svg viewBox="0 0 204 204" role="img" aria-label="A square picture with the part that the sheet shows and the place for the face marked">
          <image href={src} width="204" height="204" />
          <path className="ph-off" fillRule="evenodd" d={`M0 0H204V204H0Z${shape}`} />
          <path className="ph-shape" d={shape} />
          <ellipse className="ph-face" cx="102" cy="88" rx="48" ry="60" />
        </svg>
        <ul>
          <li><b>Square picture</b>The whole frame</li>
          <li className="ph-key-shape"><b>Dashed {pages ? 'arch' : 'circle'}</b>What the sheet shows</li>
          <li className="ph-key-face"><b>Green ring</b>Keep the face here</li>
        </ul>
      </div>
      <div className="ph-files">
        <div><small>Picture</small><b>{px}</b><small>or larger, JPG or PNG</small></div>
        <div><small>Video</small><b>3–6 seconds</b><small>{px} or a bit larger, MP4 (H.264), 1–3 MB, at most {CLIP_MAX / 1024 / 1024} MB; plays silent, on repeat</small></div>
      </div>
      <h4 className="ph-head">Same pose in every stage</h4>
      <div className="ph-stages" aria-hidden>
        {([['Healthy', ''], ['Bloodied', 'bloodied'], ['Down', 'down']] as const).map(([name, fx]) => (
          <span key={name}><i className="pic" data-fx={fx || undefined}><img src={src} alt="" /></i>{name}</span>
        ))}
      </div>
      <p className="ph-note">Keep the background the same too, so one stage blends into the next. Your own stage picture gets no automatic cuts or red edge, so include the wounds in it.</p>
    </InfoPop>
  );
}
