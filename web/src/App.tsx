import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { follow, tally, trouble } from './count.ts'
import { How } from './How.tsx'
import { LANGS, preferred, remember, type Lang } from './lang.ts'
import { loadFont } from './letters.ts'
import { MATERIALS, type Material } from './material.ts'
import { EMPTY, linkFor, wordsFrom, type Draft, type Word } from './message.ts'
import { LONGEST, readName, type Refusal } from './name.ts'
import { SIDES, type Paint } from './paint.ts'
import { SoundButton } from './SoundButton.tsx'
import { Stage, START, type Status } from './stage/stage.ts'
import { TALK } from './talk.ts'
import { chooseDark, isDark, useDark } from './theme.ts'
import { Whole } from './Whole.tsx'
import { Write } from './Write.tsx'

const touch = () => matchMedia('(pointer: coarse)').matches
/** Some phones don't say they are touch devices, but an open keyboard takes a large part of the picture. */
const keyboardOpen = () => !!window.visualViewport && window.visualViewport.height * window.visualViewport.scale < innerHeight * 0.8

type Message = {
  /** One name, or all the words of a message somebody sent. */
  words: Word[]
  /** How many words of a received message have been thrown. `null` if there is none to open. */
  shown: number | null
}

export function App() {
  const table = useRef<HTMLDivElement>(null)
  const desk = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(0)
  const opening = useRef(false)
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [status, setStatus] = useState<Status>(START)
  const [problem, setProblem] = useState<Refusal | null>(null)
  /** The browser would not give the page anything to draw 3D with. */
  const [blind, setBlind] = useState(false)
  const [sound, setSound] = useState(true)
  const [paint, setPaint] = useState<Paint>('rainbow')
  const [material, setMaterial] = useState<Material>('wood')
  const worn = useRef(material)
  const dark = useDark()
  /** Nobody needs to be told twice that time can be dragged. */
  const [scrubbed, setScrubbed] = useState(false)
  const [message, setMessage] = useState<Message>({ words: [], shown: null })
  const now = useRef(message)
  const [explaining, setExplaining] = useState(false)
  const [making, setMaking] = useState(false)
  const [draft, setDraft] = useState<Draft>({ lines: [EMPTY, EMPTY], material: 'wood', lang: null })
  const [lang, setLang] = useState(() => {
    const read = wordsFrom(location.hash)
    return read?.ok ? read.lang : preferred()
  })
  const spoken = useRef(lang)
  const say = TALK[lang]
  /** The hello that is on the table until the first throw. */
  const hello = useRef(say.hello)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)

  function change(next: Message) {
    now.current = next
    setMessage(next)
    setProblem(null)
    setCopied(null)
  }

  /** Throws a word as soon as its letters are ready. Returns false if something else came first. */
  async function toss({ name, paint }: Word): Promise<boolean> {
    const mine = ++latest.current
    await loadFont(name).catch(() => {})
    await stage.current?.prepare(name)
    if (mine !== latest.current || !stage.current) return false
    setPaint(paint)
    stage.current.game.paint = paint
    stage.current.throwName(name)
    hello.current = ''
    return true
  }

  function write(word: Word) {
    change({ words: [word], shown: null })
    history.replaceState(null, '', linkFor([word], worn.current, spoken.current))
    void toss(word)
  }

  function smash(text: string, colour = paint) {
    const read = readName(text)
    setProblem(read.ok ? null : read)
    if (!read.ok) return read.is !== 'empty' && trouble('letters')
    tally.smashed()
    write({ name: read.name, paint: colour })
  }

  /** Someone opened a link with several words. They smash them one by one. */
  function receive(words: Word[]) {
    latest.current++
    change({ words, shown: 0 })
    warm(words[0])
  }

  const warm = (word?: Word) => word && void loadFont(word.name).then(() => stage.current?.typed(word.name), () => {})

  async function smashNext() {
    const { words, shown } = now.current
    if (shown === null || shown >= words.length || opening.current || stage.current?.occupied) return
    stage.current?.sound.wake()
    opening.current = true
    if (await toss(words[shown])) {
      tally.smashed()
      change({ words, shown: shown + 1 })
      warm(words[shown + 1])
    }
    opening.current = false
  }

  useEffect(() => {
    let s: Stage
    try {
      s = stage.current = new Stage(table.current!, desk.current!, { first: say.hello })
    } catch (e) {
      console.error(e)
      setBlind(true)
      trouble('no-3d')
      return
    }
    s.onstatus = (status) => (setStatus(status), follow(status))
    s.onland = () => tally.landed()
    s.wear(worn.current, isDark())
    s.onscrub = () => (setScrubbed(true), tally.use('time'))
    const open = () => {
      const read = wordsFrom(location.hash)
      if (!read) return
      if (!read.ok) return setProblem(read)
      wear(read.material)
      speak(read.lang)
      if (read.words.length > 1) receive(read.words)
      else write(read.words[0])
    }
    open()
    addEventListener('hashchange', open)
    // Starting the sound takes a moment, so do it at the first key or tap and not when the ball falls.
    const wake = () => s.sound.wake()
    addEventListener('pointerdown', wake, { once: true })
    addEventListener('keydown', wake, { once: true })
    if (!touch()) input.current?.focus({ preventScroll: true })
    return () => {
      removeEventListener('hashchange', open)
      removeEventListener('pointerdown', wake)
      removeEventListener('keydown', wake)
      s.stop()
    }
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    stage.current?.sound.wake()
    // On a phone, put the keyboard away so the table can be seen.
    if (touch() || keyboardOpen()) input.current?.blur()
    else input.current?.select()
    smash(input.current!.value)
  }

  /** Work out the letters while the visitor is still typing. */
  function prepare(text: string) {
    clearTimeout(typing.current)
    const read = readName(text)
    stage.current?.preview(read.ok ? read.name : null)
    if (!read.ok) return
    typing.current = setTimeout(async () => {
      await loadFont(read.name).catch(() => {})
      stage.current?.typed(read.name)
    }, 120)
  }

  /** Picking a colour throws the name again, so you see at once that it lands as asked. */
  function pick(next: Paint) {
    tally.use('colour')
    setPaint(next)
    stage.current!.game.paint = next
    stage.current!.sound.wake()
    const text = input.current!.value.trim()
    const [word] = now.current.words
    if (text) smash(text, next)
    else if (word) tally.smashed(), write({ ...word, paint: next })
  }

  function wear(next: Material) {
    worn.current = next
    setMaterial(next)
    stage.current!.wear(next, isDark())
  }

  /** The blocks on the table change at once. No new throw is needed. */
  function swap(next: Material) {
    if (next !== material) tally.use(next)
    const { sound } = stage.current!
    sound.wake()
    wear(next)
    sound.taste()
    setCopied(null)
    const { words } = now.current
    if (words.length) history.replaceState(null, '', linkFor(words, next, spoken.current))
  }

  function speak(next: Lang) {
    spoken.current = next
    setLang(next)
  }

  function chooseLang(next: Lang) {
    tally.use('language')
    speak(next)
    remember(next)
    setCopied(null)
    const { words } = now.current
    if (words.length) history.replaceState(null, '', linkFor(words, worn.current, next))
  }

  function make() {
    // The wish comes first, so the name that is on the table goes on the last line.
    const { words } = now.current
    if (draft.lines.every((l) => !l.name.trim())) setDraft({ ...draft, lines: [EMPTY, words.length === 1 ? words[0] : EMPTY], material: worn.current })
    setMaking(true)
  }

  /** Leaves a message that somebody sent. The word on the table stays. */
  function leave() {
    latest.current++
    const words = now.current.words.slice(0, now.current.shown ?? undefined).slice(-1)
    change({ words, shown: null })
    history.replaceState(null, '', words.length ? linkFor(words, worn.current, spoken.current) : location.pathname)
  }

  const { words, shown } = message
  const over = shown === words.length && !!status.landed
  useEffect(() => {
    if (!over) return
    tally.step('finished')
    change({ ...now.current, shown: null })
  }, [over])
  const receiving = shown !== null
  /** All of a message has been seen. Now it's their turn. */
  const received = !receiving && words.length > 1
  useEffect(() => {
    if (!receiving && !received && !touch()) input.current?.focus({ preventScroll: true })
  }, [receiving, received])
  // Somebody who taps fast is still tapping when the buttons change.
  const ended = useRef(0)
  useEffect(() => void (ended.current = performance.now()), [received])
  const meant = () => performance.now() - ended.current > 700

  useEffect(() => stage.current?.wear(worn.current, dark), [dark])
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = say.title
    if (!hello.current || hello.current === say.hello) return
    stage.current?.restart((hello.current = say.hello), false)
  }, [lang])

  function again() {
    if (status.other === 'honest') tally.use('honest')
    stage.current!.sound.wake()
    setCopied(null)
    stage.current!.game.again()
  }

  async function copy() {
    // Browsers offer no clipboard on plain http addresses.
    const done = await (navigator.clipboard?.writeText(location.href) ?? Promise.reject()).then(() => true, () => false)
    setCopied(done ? 'yes' : 'no')
    if (done) tally.made(now.current.words.length > 1 ? 'message-copied' : 'name-copied', location.hash)
  }

  function note(): ReactNode {
    if (blind) return say.blind
    if (status.broken) return say.broken
    if (problem) return say.refuse(problem)
    if (status.next) return status.loading ? say.loading : say.next(status.next)
    if (status.aimed) return say.aimed
    if (status.other === 'rigged') return say.kicked
    if (copied === 'no') return say.uncopied
    if (shown === 0) return say.waiting(words.length)
    if (shown !== null) return shown < words.length && status.landed ? say.more(words.length - shown) : ''
    if (words.length > 1) return <Whole words={words.map((w) => w.name)} />
    return status.landed && !scrubbed ? say.drag : ''
  }

  const other = lang === 'el' ? 'en' : 'el'
  return (
    <main data-material={material}>
      <h1 className="unseen">{say.heading}</h1>
      <div
        className="table"
        ref={table}
        role="slider"
        tabIndex={status.landed ? 0 : -1}
        aria-label={say.time}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={100}
        onKeyDown={(e) => (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (e.preventDefault(), stage.current?.nudge(e.key === 'ArrowLeft' ? -0.015 : 0.015))}
        onKeyUp={() => stage.current?.release()}
        onBlur={() => stage.current?.release()}
      />
      <button className="corner left" type="button" aria-label={say.how} onClick={() => (setExplaining(true), tally.use('how'))}>
        <span>{say.how}</span>
        <b aria-hidden="true">?</b>
      </button>
      <div className="right">
        <div className="materials" role="group" aria-label={say.made}>
          {MATERIALS.map((m) => (
            <button key={m} type="button" aria-pressed={m === material} disabled={blind} onClick={() => swap(m)}>
              {say.materials[m]}
            </button>
          ))}
        </div>
        <button className="corner bare" type="button" aria-pressed={dark} aria-label={say.dark} onClick={() => (chooseDark(!dark), tally.use('theme'))}>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {dark ? <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z" /> : <path d="M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6zM12 2.8v1M12 20.2v1M2.8 12h1M20.2 12h1M5.5 5.5l.7.7M17.8 17.8l.7.7M5.5 18.5l.7-.7M17.8 6.2l.7-.7" />}
          </svg>
        </button>
        <SoundButton on={sound} label={say.sound} text={sound ? say.loud : say.quiet} onclick={() => (stage.current?.sound.set(!sound), setSound(!sound), sound && tally.use('quiet'))} />
        <button className="corner bare" type="button" lang={other} aria-label={LANGS[other]} onClick={() => chooseLang(other)}>
          {other === 'el' ? 'ΕΛ' : 'EN'}
        </button>
      </div>
      <div className="desk" ref={desk}>
        <p role="status">{note()}</p>
        <div className="paints" role="group" aria-label={say.paints} hidden={receiving || received}>
          {(['rainbow', ...SIDES.keys()] as Paint[]).map((p) => (
            <button
              key={p}
              type="button"
              className={p === 'rainbow' ? 'rainbow' : undefined}
              style={p === 'rainbow' ? undefined : { background: SIDES[p].colour }}
              aria-label={say.colours[p === 'rainbow' ? 6 : p]}
              aria-pressed={p === paint}
              disabled={status.broken || blind}
              onClick={() => pick(p)}
            />
          ))}
        </div>
        {receiving ? (
          <form onSubmit={(e) => (e.preventDefault(), void smashNext())}>
            <button className="smash" autoFocus aria-disabled={status.busy} disabled={status.broken || blind}>
              {say.smash(shown)}
            </button>
          </form>
        ) : received ? (
          <div className="row">
            <button type="button" className="smash" autoFocus onClick={() => meant() && make()}>
              {say.make}
            </button>
            <button type="button" className="quiet" onClick={() => meant() && (tally.use('replay'), receive(words))}>
              {say.again}
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <input ref={input} onChange={(e) => prepare(e.target.value)} aria-label={say.field} placeholder={say.placeholder} maxLength={LONGEST} autoComplete="off" autoCapitalize="characters" enterKeyHint="go" spellCheck={false} />
            <button className="smash" disabled={status.broken || blind}>
              {say.smash(0)}
            </button>
          </form>
        )}
        <div className="after">
          {receiving && (
            <button type="button" onClick={leave}>
              {say.own}
            </button>
          )}
          {!receiving && status.other && !status.broken && (
            <button type="button" onClick={again}>
              {status.other === 'honest' ? say.honest : say.rigged}
            </button>
          )}
          {!receiving && status.landed && (
            <button type="button" onClick={copy}>
              {copied === 'yes' ? say.copied : say.copy}
            </button>
          )}
          {received ? (
            <button type="button" onClick={leave}>
              {say.name}
            </button>
          ) : (
            !receiving && (
              <button type="button" onClick={make}>
                {say.write}
              </button>
            )
          )}
        </div>
        <small className="by">
          {say.by} <a href="https://harry.kaonis.com/">Harry Kaonis</a>
        </small>
      </div>
      {making && <Write lang={lang} draft={draft} onchange={setDraft} onclose={() => setMaking(false)} />}
      <How lang={lang} open={explaining} onclose={() => setExplaining(false)} counts={status.landed ? stage.current!.game.counts : null} onhonest={() => (setExplaining(false), again())} />
    </main>
  )
}
