import { useEffect, useRef, useState, type FormEvent } from 'react'
import { How } from './How.tsx'
import { loadFont } from './letters.ts'
import { hashFor, LONGEST, readName, textFromHash } from './name.ts'
import { SIDES, type Paint } from './paint.ts'
import { Stage, START, type Status } from './stage/stage.ts'

const touch = () => matchMedia('(pointer: coarse)').matches
/** Some phones don't say they are touch devices, but an open keyboard takes a large part of the picture. */
const keyboardOpen = () => !!window.visualViewport && window.visualViewport.height * window.visualViewport.scale < innerHeight * 0.8

export function App() {
  const table = useRef<HTMLDivElement>(null)
  const desk = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(0)
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [status, setStatus] = useState<Status>(START)
  const [problem, setProblem] = useState('')
  /** The browser would not give the page anything to draw 3D with. */
  const [blind, setBlind] = useState(false)
  const [sound, setSound] = useState(true)
  const [paint, setPaint] = useState<Paint>('rainbow')
  const [explaining, setExplaining] = useState(false)
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)

  async function smash(text: string) {
    const read = readName(text)
    setProblem(read.ok ? '' : read.why)
    setCopied(null)
    if (!read.ok) return
    const mine = ++latest.current
    await loadFont(read.name).catch(() => {})
    await stage.current?.prepare(read.name)
    if (mine !== latest.current) return
    if (location.hash !== hashFor(read.name)) history.replaceState(null, '', hashFor(read.name))
    stage.current?.throwName(read.name)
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
      const text = textFromHash(location.hash)
      if (text !== null) void smash(text)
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
    void smash(input.current!.value)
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
    const name = input.current!.value.trim() || status.landed
    if (name) void smash(name)
  }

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

  const note = blind
    ? 'This browser couldn’t start 3D graphics. Close and reopen it, or try another browser.'
    : status.broken
      ? 'The physics didn’t load. Check your connection, then reload the page.'
      : problem ||
        (status.loading && status.next
          ? 'Getting the blocks ready…'
          : status.next
            ? `${status.next} is next.`
            : status.aimed
              ? 'The next ball lands on the ring.'
              : status.other === 'rigged'
                ? 'Same ball, but every block got a random kick.'
                : copied === 'no'
                  ? 'Copying isn’t allowed here. The link is in the address bar.'
                  : '')

  return (
    <main>
      <h1 className="unseen">Type a name and smash the blocks into it</h1>
      <div className="table" ref={table} />
      <button className="corner left" type="button" onClick={() => setExplaining(true)}>
        How it works
      </button>
      <button className="corner right" type="button" aria-pressed={sound} aria-label="Sound" onClick={() => (stage.current?.sound.set(!sound), setSound(!sound))}>
        {sound ? 'Sound on' : 'Sound off'}
      </button>
      <div className="desk" ref={desk}>
        <p role="status">{note}</p>
        <div className="paints" role="group" aria-label="Colour the name lands in">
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
        <form onSubmit={submit}>
          <input ref={input} onChange={(e) => prepare(e.target.value)} aria-label="Name" placeholder="Type a name" maxLength={LONGEST} autoComplete="off" autoCapitalize="characters" enterKeyHint="go" spellCheck={false} />
          <button className="smash" disabled={status.broken || blind}>
            Smash
          </button>
        </form>
        <div className="after">
          {status.other && !status.broken && (
            <button type="button" onClick={again}>
              {status.other === 'honest' ? 'Same throw, no cheating' : 'Same throw, rigged'}
            </button>
          )}
          {status.landed && (
            <button type="button" onClick={copy}>
              {copied === 'yes' ? 'Link copied' : 'Copy link'}
            </button>
          )}
        </div>
      </div>
      <How open={explaining} onclose={() => setExplaining(false)} counts={status.landed ? stage.current!.game.counts : null} onhonest={() => (setExplaining(false), again())} />
    </main>
  )
}
