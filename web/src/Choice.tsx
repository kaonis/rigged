export function Choice<T extends string>({ label, value, options, onpick }: { label: string; value: T; options: [T, string][]; onpick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      <span className="label">{label}</span>
      <div className="choice">
        {options.map(([v, text]) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onpick(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}
