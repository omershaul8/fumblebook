import { currentLook } from '../appLook';
import { roman } from '../Pages';

interface Go { name: string; onClick: () => void }

/**
 * The foot of a wizard page. Turning Pages: the sheet's pointing hands with the step names under them and the page number;
 * Midnight: Back and Next buttons. `last` marks the final step, whose `next` finishes the wizard.
 */
export function WizFoot({ issues, index, count, back, next, last }: { issues: string[]; index: number; count: number; back: Go | null; next: Go; last: boolean }) {
  const list = issues.length > 0 && <ul className="issues">{issues.map((x, i) => <li key={i}>{x}</li>)}</ul>;
  const blocked = issues.length > 0;
  if (currentLook() !== 'pages') {
    return (
      <div className="wiz-foot">
        {list}
        <div className="row">
          <button type="button" className="ghost" disabled={!back} onClick={back?.onClick}>{!back || index > 0 ? 'Back' : back.name}</button>
          <span className="grow" />
          <button type="button" className="primary" disabled={blocked} onClick={next.onClick}>{last ? next.name : `Next: ${next.name}`}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="wiz-foot">
      {list}
      <nav className="wiz-turn" aria-label="Steps">
        {back
          ? <button type="button" className="hand" onClick={back.onClick} aria-label={index > 0 ? `Back: ${back.name}` : back.name}><i aria-hidden>☜</i>{back.name}</button>
          : <span />}
        <span className="folio"><span className="sr-only">Step </span>{roman(index)} of {roman(count - 1)}</span>
        <button type="button" className={`hand next ${last ? 'last' : ''}`} disabled={blocked} onClick={next.onClick} aria-label={last ? next.name : `Next: ${next.name}`}><i aria-hidden>☞</i>{next.name}</button>
      </nav>
    </div>
  );
}
