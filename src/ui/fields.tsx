import { useEffect, useState } from 'react';

export function NumInput(props: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label?: string;
  className?: string;
  width?: number;
}) {
  const { value, onChange, min, max, label, className, width } = props;
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      className={`num ${className ?? ''}`}
      style={width ? { width } : undefined}
      inputMode="numeric"
      aria-label={label}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isFinite(n)) {
          const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
          onChange(clamped);
        }
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

export function TextInput(props: { value: string; onChange: (s: string) => void; label?: string; placeholder?: string; className?: string; autoFocus?: boolean }) {
  return (
    <input
      className={`text ${props.className ?? ''}`}
      aria-label={props.label}
      placeholder={props.placeholder ?? props.label}
      value={props.value}
      autoFocus={props.autoFocus}
      onChange={(e) => props.onChange(e.target.value)}
    />
  );
}

export function Area(props: { value: string; onChange: (s: string) => void; label: string; rows?: number }) {
  return (
    <label className="area">
      <span>{props.label}</span>
      <textarea rows={props.rows ?? 5} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  );
}

export function Check(props: { checked: boolean; onChange: (b: boolean) => void; label: string; hideLabel?: boolean }) {
  return (
    <label className="check" title={props.label}>
      <input type="checkbox" aria-label={props.hideLabel ? props.label : undefined} checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} />
      {!props.hideLabel && <span>{props.label}</span>}
    </label>
  );
}

/** A row of pips, e.g. spell slots or death saves. Tap pip i to set the count to i+1 (or i if already set). */
export function Pips(props: { count: number; filled: number; onChange: (n: number) => void; label: string; kind?: string; made?: number }) {
  const firstMade = props.count - (props.made ?? 0);
  return (
    <span className={`pips ${props.kind ?? ''}`} role="group" aria-label={props.label}>
      {Array.from({ length: props.count }, (_, i) => (
        <button
          key={i}
          type="button"
          className={`${i < props.filled ? 'pip on' : 'pip'}${i >= firstMade ? ' made' : ''}`}
          aria-label={`${props.label} ${i + 1}${i >= firstMade ? ' (made with sorcery points)' : ''}`}
          onClick={() => props.onChange(i < props.filled ? i : i + 1)}
        />
      ))}
    </span>
  );
}

export function Section(props: { title: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="card">
      <header className="card-head">
        <h3>{props.title}</h3>
        {props.actions}
      </header>
      {props.children}
    </section>
  );
}
