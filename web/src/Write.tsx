/** Writes a whole message, one line for each smash. It ends up in a link. Nothing is sent from here. */
import { useEffect, useRef, useState } from 'react'
import { Choice } from './Choice.tsx'
import { by, tally } from './count.ts'
import { LANGS, type Lang } from './lang.ts'
import type { Material } from './material.ts'
import { EMPTY, hearted, langOf, linkFor, MOST, wordsOf, type Draft, type Word } from './message.ts'
import { LONGEST } from './name.ts'
import { SIDES, type Paint } from './paint.ts'
import { TALK } from './talk.ts'

const nextPaint = (paint: Paint): Paint => (paint === 'rainbow' ? 0 : paint === SIDES.length - 1 ? 'rainbow' : paint + 1)

export function Write({ lang, draft, onchange, onclose }: { lang: Lang; draft: Draft; onchange: (d: Draft) => void; onclose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const say = TALK[lang]
  const { lines } = draft

  useEffect(() => {
    dialog.current!.showModal()
    tally.step('wrote')
    box(Math.max(0, lines.findIndex((l) => !l.name.trim())))?.focus()
  }, [])
  const box = (i: number) => list.current!.querySelectorAll('input')[i]

  function change(next: Partial<Draft>) {
    onchange({ ...draft, ...next })
    setCopied(null)
  }
  const set = (i: number, next: Partial<Word>) => change({ lines: lines.map((l, j) => (j === i ? { ...l, ...next } : l)) })

  const grown = useRef(lines.length)
  useEffect(() => {
    if (lines.length > grown.current) box(lines.length - 1).focus()
    grown.current = lines.length
  }, [lines.length])
  const add = () => lines.length < MOST && change({ lines: [...lines, EMPTY] })

  const { words, odd } = wordsOf(draft)
  const ready = words.length > 0 && !odd.length
  // Whoever gets a Greek message reads Greek, unless the writer says otherwise.
  const opens = draft.lang ?? (words.some((w) => /\p{L}/u.test(w.name)) ? langOf(words) : lang)
  const link = ready ? location.origin + location.pathname + linkFor(words, draft.material, opens) : undefined

  async function copy() {
    const done = await (navigator.clipboard?.writeText(link!) ?? Promise.reject()).then(() => true, () => false)
    setCopied(done ? 'yes' : 'no')
    if (done) tally.made('message-copied', link!, true)
  }

  return (
    <dialog ref={dialog} lang={lang} className="how make" aria-labelledby="write" onClose={onclose} onClick={(e) => e.target === e.currentTarget && onclose()}>
      <article>
        <header>
          <h2 id="write">{say.write}</h2>
          <button type="button" onClick={onclose}>
            {say.close}
          </button>
        </header>
        <p id="write-how">{say.each}</p>
        <ol className="lines" ref={list}>
          {lines.map(({ name, paint }, i) => (
            <li key={i}>
              <input
                aria-label={say.line(i + 1)}
                aria-describedby="write-how"
                aria-invalid={odd.includes(i)}
                placeholder={say.like[i]}
                value={name}
                maxLength={LONGEST}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                enterKeyHint={i < MOST - 1 ? 'next' : 'done'}
                onChange={(e) => set(i, { name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                  if (i < lines.length - 1) box(i + 1).focus()
                  else if (name.trim()) add()
                }}
              />
              <button type="button" className="heart" aria-label={say.heart(i + 1)} aria-pressed={hearted(name).length < name.length} disabled={!name.trim() || hearted(name).length > LONGEST} onClick={() => set(i, { name: hearted(name) })}>
                ♥
              </button>
              <button
                type="button"
                className={paint === 'rainbow' ? 'swatch rainbow' : 'swatch'}
                style={paint === 'rainbow' ? undefined : { background: SIDES[paint].colour }}
                aria-label={say.colour(i + 1, say.colours[paint === 'rainbow' ? 6 : paint])}
                onClick={() => set(i, { paint: nextPaint(paint) })}
              />
            </li>
          ))}
        </ol>
        {odd.length > 0 && <p role="alert">{say.odd}</p>}
        {lines.length < MOST ? (
          <button type="button" className="add" onClick={add}>
            + {say.add}
          </button>
        ) : (
          <p>{say.full}</p>
        )}
        <Choice<Material> label={say.material} value={draft.material} options={[['wood', say.materials.wood], ['glass', say.materials.glass]]} onpick={(material) => change({ material })} />
        <Choice<Lang> label={say.opens} value={opens} options={[['el', LANGS.el], ['en', LANGS.en]]} onpick={(lang) => change({ lang })} />
        <div className="send">
          <button type="button" className="smash" disabled={!ready} onClick={copy}>
            {copied === 'yes' ? say.copied : say.copy}
          </button>
          {'share' in navigator && (
            <button type="button" className="quiet" disabled={!ready} onClick={() => void navigator.share({ url: link }).then(() => tally.made('message-shared', link!, true), () => {})}>
              {say.share}
            </button>
          )}
          <a className="quiet" href={link && by(link, 'look')} aria-disabled={!ready} target="_blank" rel="noopener">
            {say.look}
          </a>
        </div>
        <p role="status">{copied === 'no' ? say.blocked : ''}</p>
        <p>{say.private}</p>
      </article>
    </dialog>
  )
}
