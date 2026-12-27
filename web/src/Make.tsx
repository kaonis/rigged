/** Writes a greeting for somebody: a link and the text that goes with it. Nothing is sent from here. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { readName } from './name.ts'
import { cardLink, LONGEST_NAME, SAY, textFor, type Card, type Lang } from './wishes.ts'

const KEY = 'rigged-from'
function remembered(): string {
  try {
    return localStorage.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

function Choice<T extends string>({ label, value, options, onpick }: { label: string; value: T; options: [T, string][]; onpick: (v: T) => void }) {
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

function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string, hint?: string) => ReactNode }) {
  const id = useId()
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children(id, hint && `${id}-hint`)}
      {hint && (
        <small id={`${id}-hint`} aria-live="polite">
          {hint}
        </small>
      )}
    </div>
  )
}

export function Make({ open, lang, onclose }: { open: boolean; lang: Lang; onclose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [to, setTo] = useState<Lang>(lang)
  const [card, setCard] = useState<Card>(() => ({ name: '', from: remembered(), tone: 'close' }))
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const say = SAY[lang]

  useEffect(() => {
    if (open && !dialog.current!.open) dialog.current!.showModal()
    if (!open) dialog.current!.close()
  }, [open])

  function change(next: Partial<Card>) {
    setCard({ ...card, ...next })
    setCopied(null)
    if (next.from === undefined) return
    try {
      localStorage.setItem(KEY, next.from)
    } catch {
      // Then it has to be typed again next time.
    }
  }

  const odd = !!card.name.trim() && !readName(card.name).ok
  const link = cardLink(card, to, location.href)
  const text = textFor(card, to, link)

  async function copy() {
    const done = await (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => true, () => false)
    setCopied(done ? 'yes' : 'no')
  }

  return (
    <dialog ref={dialog} className="how make" aria-labelledby="make" onClose={onclose} onClick={(e) => e.target === e.currentTarget && onclose()}>
      <article>
        <header>
          <h2 id="make">{say.make}</h2>
          <button type="button" onClick={onclose}>
            {say.close}
          </button>
        </header>
        <Choice<Lang> label={say.language} value={to} options={[['el', 'Ελληνικά'], ['en', 'English']]} onpick={(v) => (setTo(v), setCopied(null))} />
        <Choice<Card['tone']> label={say.tone} value={card.tone} options={[['close', say.tones.close], ['work', say.tones.work]]} onpick={(tone) => change({ tone })} />
        <Field label={say.who} hint={odd ? say.odd : say.whoHint}>
          {(id, hint) => <input id={id} aria-describedby={hint} aria-invalid={odd} value={card.name} maxLength={LONGEST_NAME} autoComplete="off" spellCheck={false} onChange={(e) => change({ name: e.target.value })} />}
        </Field>
        <Field label={say.me}>{(id) => <input id={id} value={card.from} maxLength={40} autoComplete="off" spellCheck={false} onChange={(e) => change({ from: e.target.value })} />}</Field>
        <Field label={say.text}>{(id) => <textarea id={id} readOnly rows={6} value={text} onFocus={(e) => e.target.select()} />}</Field>
        <div className="send">
          <button type="button" className="smash" disabled={odd} onClick={copy}>
            {copied === 'yes' ? say.copied : say.copy}
          </button>
          {'share' in navigator && (
            <button type="button" className="quiet" disabled={odd} onClick={() => void navigator.share({ text }).catch(() => {})}>
              {say.share}
            </button>
          )}
          <a className="quiet" href={link} target="_blank" rel="noopener">
            {say.look}
          </a>
        </div>
        <p role="status">{copied === 'no' ? say.uncopied : ''}</p>
        <p>{say.private}</p>
      </article>
    </dialog>
  )
}
