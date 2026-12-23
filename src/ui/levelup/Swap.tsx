/** Optional swap when gaining a level or resting: forget one thing, learn another. */
export function Swap(props: {
  title: string; hint: string; from: [string, string][]; to: [string, string][]; value?: { from: string; to: string } | null;
  onChange: (v: { from: string; to: string } | null) => void; about?: (to: string) => string;
}) {
  const { value } = props;
  const text = value?.to ? props.about?.(value.to) : '';
  return (
    <div className="meta-swap">
      <p className="label-caps">{props.title}</p>
      <div className="row wrap">
        <label className="field"><span>Forget</span>
          <select value={value?.from ?? ''} onChange={(e) => props.onChange(e.target.value ? { from: e.target.value, to: value?.to ?? '' } : null)}>
            <option value="">Keep them all</option>
            {props.from.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {value?.from && (
          <label className="field"><span>Learn instead</span>
            <select value={value.to} onChange={(e) => props.onChange({ from: value.from, to: e.target.value })}>
              <option value="">Pick one</option>
              {props.to.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
      </div>
      {text && <p className="rule-text">{text}</p>}
      <p className="hint">{props.hint}</p>
    </div>
  );
}
