import { useEffect, useRef, useState, type FormEvent } from 'react'
import { How } from './How.tsx'
import { loadFont } from './letters.ts'
import { MATERIALS, type Material } from './material.ts'
import { lineOf, linkFor, MOST, wordsFrom, type Word } from './message.ts'
import { LONGEST, readName } from './name.ts'
import { SIDES, type Paint } from './paint.ts'
import { Stage, START, type Status } from './stage/stage.ts'

const touch = () => matchMedia('(pointer: coarse)').matches
/** Some phones don't say they are touch devices, but an open keyboard takes a large part of the picture. */
const keyboardOpen = () => !!window.visualViewport && window.visualViewport.height * window.visualViewport.scale < innerHeight * 0.8

type Message = {
  words: Word[]
  /** The next name is added to the message instead of starting a new one. */
  writing: boolean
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
  const [problem, setProblem] = useState('')
  /** The browser would not give the page anything to draw 3D with. */
  const [blind, setBlind] = useState(false)
  const [sound, setSound] = useState(true)
  const [paint, setPaint] = useState<Paint>('rainbow')
  const [material, setMaterial] = useState<Material>('wood')
  const worn = useRef(material)
  const [message, setMessage] = useState<Message>({ words: [], writing: false, shown: null })
  const now = useRef(message)
  const [explaining, setExplaining] = useState(false)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)

  function change(next: Message) {
    now.current = next
    setMessage(next)
    setProblem('')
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
    return true
  }

  function write(words: Word[], writing: boolean) {
    change({ words, writing, shown: null })
    history.replaceState(null, '', linkFor(words, worn.current))
    void toss(words.at(-1)!)
  }

  function smash(text: string, colour = paint) {
    const { words, writing } = now.current
    const read = readName(text)
    const why = !read.ok ? read.why : writing && words.length >= MOST ? `That’s the most a message can hold: ${MOST} words. Copy the link to send it.` : ''
    setProblem(why)
    if (!read.ok || why) return
    const word = { name: read.name, paint: colour }
    if (writing) input.current!.value = ''
    write(writing ? [...words, word] : [word], writing)
  }

  /** Someone opened a link with several words. They smash them one by one. */
  function receive(words: Word[]) {
    latest.current++
    change({ words, writing: false, shown: 0 })
    warm(words[0])
  }

  const warm = (word?: Word) => word && void loadFont(word.name).then(() => stage.current?.typed(word.name), () => {})

  async function smashNext() {
    const { words, shown } = now.current
    if (shown === null || shown >= words.length || opening.current || stage.current?.occupied) return
    stage.current?.sound.wake()
    opening.current = true
    if (await toss(words[shown])) {
      change({ words, writing: false, shown: shown + 1 })
      warm(words[shown + 1])
    }
    opening.current = false
  }

  useEffect(() => {
    let s: Stage
    try {
      s = stage.current = new Stage(table.current!, desk.current!, 'HELLO')
    } catch (e) {
      console.error(e)
      setBlind(true)
      return
    }
    s.onstatus = setStatus
    const open = () => {
      const read = wordsFrom(location.hash)
      if (!read) return
      if (!read.ok) return setProblem(read.why)
      wear(read.material)
      if (read.words.length > 1) receive(read.words)
      else write(read.words, false)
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
    typing.current = setTimeout(async () => {
      const read = readName(text)
      if (!read.ok) return
      await loadFont(read.name).catch(() => {})
      stage.current?.typed(read.name)
    }, 120)
  }

  /** Picking a colour throws the name again, so you see at once that it lands as asked. */
  function pick(next: Paint) {
    setPaint(next)
    stage.current!.game.paint = next
    stage.current!.sound.wake()
    const text = input.current!.value.trim()
    const { words, writing } = now.current
    const last = words.at(-1)
    if (text) smash(text, next)
    else if (last) write([...words.slice(0, -1), { ...last, paint: next }], writing)
  }

  function wear(next: Material) {
    worn.current = next
    setMaterial(next)
    stage.current!.wear(next)
  }

  /** The blocks on the table change at once. No new throw is needed. */
  function swap(next: Material) {
    const { sound } = stage.current!
    sound.wake()
    wear(next)
    sound.taste()
    setCopied(null)
    const { words } = now.current
    if (words.length) history.replaceState(null, '', linkFor(words, next))
  }

  function addWord() {
    change({ ...now.current, writing: true })
    input.current!.value = ''
    input.current!.focus({ preventScroll: true })
  }

  function undo() {
    const { words } = now.current
    if (words.length > 1) write(words.slice(0, -1), true)
    else change({ words, writing: false, shown: null })
  }

  /** Leaves a message that somebody sent. The word on the table stays. */
  function leave() {
    latest.current++
    const words = now.current.words.slice(0, now.current.shown!).slice(-1)
    change({ words, writing: false, shown: null })
    history.replaceState(null, '', words.length ? linkFor(words, worn.current) : location.pathname)
  }

  // The last word of a received message has landed: from here on it's an ordinary table again.
  const { words, writing, shown } = message
  const done = shown === words.length && !!status.landed
  useEffect(() => {
    if (done) change({ ...now.current, shown: null })
  }, [done])
  const receiving = shown !== null
  useEffect(() => {
    if (!receiving && !touch()) input.current?.focus({ preventScroll: true })
  }, [receiving])

  function again() {
    stage.current!.sound.wake()
    setCopied(null)
    stage.current!.game.again()
  }

  async function copy() {
    // Browsers offer no clipboard on plain http addresses.
    const done = await (navigator.clipboard?.writeText(location.href) ?? Promise.reject()).then(() => true, () => false)
    setCopied(done ? 'yes' : 'no')
  }

  function note(): string {
    if (blind) return 'This browser couldn’t start 3D graphics. Close and reopen it, or try another browser.'
    if (status.broken) return 'The physics didn’t load. Check your connection, then reload the page.'
    if (problem) return problem
    if (status.next) return status.loading ? 'Getting the blocks ready…' : `${status.next} is next.`
    if (status.aimed) return 'The next ball lands on the ring.'
    if (status.other === 'rigged') return 'Same ball, but every block got a random kick.'
    if (copied === 'no') return 'Copying isn’t allowed here. The link is in the address bar.'
    if (shown === 0) return `This message has ${words.length} words. Smash to see the first.`
    if (shown !== null) return shown < words.length && status.landed ? `${words.length - shown} more to go.` : ''
    if (writing) return `${lineOf(words)} / …`
    return words.length > 1 ? lineOf(words) : ''
  }

  return (
    <main data-material={material}>
      <h1 className="unseen">Type a name and smash the blocks into it</h1>
      <div className="table" ref={table} />
      <button className="corner left" type="button" onClick={() => setExplaining(true)}>
        How it works
      </button>
      <div className="right">
        <div className="materials" role="group" aria-label="What the blocks are made of">
          {MATERIALS.map((m) => (
            <button key={m} type="button" aria-pressed={m === material} disabled={blind} onClick={() => swap(m)}>
              {m === 'wood' ? 'Wood' : 'Glass'}
            </button>
          ))}
        </div>
        <button className="corner" type="button" aria-pressed={sound} aria-label="Sound" onClick={() => (stage.current?.sound.set(!sound), setSound(!sound))}>
          <span>{sound ? 'Sound on' : 'Sound off'}</span>
          <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true">
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" strokeLinejoin="round" />
            <path d={sound ? 'M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10' : 'M16 9.5l5 5M21 9.5l-5 5'} />
          </svg>
        </button>
      </div>
      <div className="desk" ref={desk}>
        <p role="status">{note()}</p>
        <div className="paints" role="group" aria-label="Colour the name lands in" hidden={receiving}>
          {(['rainbow', ...SIDES.keys()] as Paint[]).map((p) => (
            <button
              key={p}
              type="button"
              className={p === 'rainbow' ? 'rainbow' : undefined}
              style={p === 'rainbow' ? undefined : { background: SIDES[p].colour }}
              aria-label={p === 'rainbow' ? 'Rainbow' : SIDES[p].name}
              aria-pressed={p === paint}
              disabled={status.broken || blind}
              onClick={() => pick(p)}
            />
          ))}
        </div>
        {receiving ? (
          <form onSubmit={(e) => (e.preventDefault(), void smashNext())}>
            <button className="smash" autoFocus aria-disabled={status.busy} disabled={status.broken || blind}>
              Smash
            </button>
          </form>
        ) : (
          <form onSubmit={submit}>
            <input ref={input} onChange={(e) => prepare(e.target.value)} aria-label={writing ? 'Next word' : 'Name'} placeholder={writing ? 'Next word' : 'Type a name'} maxLength={LONGEST} autoComplete="off" autoCapitalize="characters" enterKeyHint="go" spellCheck={false} />
            <button className="smash" disabled={status.broken || blind}>
              Smash
            </button>
          </form>
        )}
        <div className="after">
          {receiving && (
            <button type="button" onClick={leave}>
              Type my own
            </button>
          )}
          {!receiving && status.other && !status.broken && (
            <button type="button" onClick={again}>
              {status.other === 'honest' ? 'Same throw, no cheating' : 'Same throw, rigged'}
            </button>
          )}
          {!receiving && status.landed && (
            <button type="button" onClick={copy}>
              {copied === 'yes' ? 'Link copied' : 'Copy link'}
            </button>
          )}
          {!receiving && status.landed && !writing && words.length === 1 && (
            <button type="button" onClick={addWord}>
              Add a word
            </button>
          )}
          {!receiving && status.landed && !writing && words.length > 1 && (
            <button type="button" onClick={() => receive(words)}>
              Play again
            </button>
          )}
          {writing && (
            <button type="button" onClick={undo}>
              {words.length > 1 ? 'Undo last word' : 'Cancel'}
            </button>
          )}
        </div>
      </div>
      <How open={explaining} onclose={() => setExplaining(false)} counts={status.landed ? stage.current!.game.counts : null} onhonest={() => (setExplaining(false), again())} />
    </main>
  )
}
