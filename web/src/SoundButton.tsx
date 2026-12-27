export function SoundButton({ on, label, text, onclick }: { on: boolean; label: string; text?: string; onclick: () => void }) {
  return (
    <button className={text ? 'corner' : 'corner bare'} type="button" aria-pressed={on} aria-label={label} onClick={onclick}>
      {text && <span>{text}</span>}
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" strokeLinejoin="round" />
        <path d={on ? 'M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10' : 'M16 9.5l5 5M21 9.5l-5 5'} />
      </svg>
    </button>
  )
}
