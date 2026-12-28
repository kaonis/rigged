/** The New Year greeting: 2026 is on the table, and every smash says a bit more. */
import { useEffect, useRef, useState } from 'react'
import { orderLink, type Company } from './companies.ts'
import { by, follow, tally, trouble } from './count.ts'
import { LANGS, remember, type Lang } from './lang.ts'
import { loadFont } from './letters.ts'
import { Make } from './Make.tsx'
import { SoundButton } from './SoundButton.tsx'
import { Stage, START, type Status } from './stage/stage.ts'
import { BALL, cardFrom, cardLink, pageIn, SAY, stepsOf, type Card } from './wishes.ts'

const OLD = '2026'
/** Senders whose name leads to their page. */
const PLACES: Record<string, string> = { 'harry kaonis': 'https://harry.kaonis.com' }

/** A company's greeting is a card for business that ends in the company's own name. */
const cardOf = (company: Company | null): Card | null => (company ? { name: company.blocks, from: '', tone: 'work' } : cardFrom(location.hash))

export function Greeting({ lang, company }: { lang: Lang; company: (Company & { key: string }) | null }) {
  const table = useRef<HTMLDivElement>(null)
  const desk = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const [status, setStatus] = useState<Status>(START)
  const [blind, setBlind] = useState(false)
  const [sound, setSound] = useState(true)
  const [making, setMaking] = useState(location.hash === '#send')
  const [card, setCard] = useState<Card | null>(() => cardOf(company))
  /** How many steps have been thrown. */
  const [at, setAt] = useState(0)
  const place = useRef({ at: 0, steps: stepsOf(card, lang), opening: false })

  const say = SAY[lang]
  const steps = stepsOf(card, lang)
  // Without a card nobody knows who is reading, so Greek stays polite.
  const work = card?.tone !== 'close'

  const warm = (word?: string) => word && void loadFont(word).then(() => stage.current?.typed(word), () => {})

  async function next() {
    const p = place.current
    const s = stage.current
    if (!s || p.opening || p.at >= p.steps.length || s.occupied) return
    p.opening = true
    s.sound.wake()
    const word = p.steps[p.at]
    await loadFont(word).catch(() => {})
    await s.prepare(word)
    // It may have been started afresh in the meantime.
    if (place.current === p) {
      // The full show once. After that everybody wants to read on.
      s.drama = p.at ? 0.45 : 1
      s.throwName(word)
      setAt(++p.at)
      tally.smashed()
      warm(p.steps[p.at])
    }
    p.opening = false
  }

  function restart(from: Card | null) {
    place.current = { at: 0, steps: stepsOf(from, lang), opening: false }
    setCard(from)
    setAt(0)
    stage.current?.restart(OLD)
    warm(place.current.steps[0])
  }

  useEffect(() => {
    let s: Stage
    try {
      s = stage.current = new Stage(table.current!, desk.current!, { first: OLD, tidy: true, ball: BALL[lang], drama: 1 })
    } catch (e) {
      console.error(e)
      setBlind(true)
      trouble('no-3d')
      return
    }
    s.wear('glass', true)
    s.onstatus = (status) => (setStatus(status), follow(status))
    s.ontap = () => void next()
    s.onland = () => {
      tally.landed()
      const { at, steps } = place.current
      const last = at === steps.length
      s.celebrate(last ? 16 : at === 1 ? 9 : 6, last ? 6 : at === 1 ? 3.2 : 2)
      if (!last) return
      s.sound.tune()
      tally.step('finished')
    }
    warm(place.current.steps[0])
    const wake = () => s.sound.wake()
    const open = () => (location.hash === '#send' ? setMaking(true) : restart(cardOf(company)))
    addEventListener('pointerdown', wake, { once: true })
    addEventListener('keydown', wake, { once: true })
    addEventListener('hashchange', open)
    return () => {
      removeEventListener('pointerdown', wake)
      removeEventListener('keydown', wake)
      removeEventListener('hashchange', open)
      s.stop()
    }
  }, [])

  const over = at === steps.length && !!status.landed
  function note(): string {
    if (blind) return say.blind(work)
    if (status.broken) return say.broken(work)
    if (status.loading && at) return say.loading
    if (over) return company ? say.ours.end : say.end(work)
    if (!at) return `${card?.from ? say.from(card.from) + ' ' : ''}${say.open(work)}`
    if (!status.landed) return ''
    if (company && at === steps.length - 1) return say.ours.last
    return say.more(work)[steps.length === 3 ? at - 1 : 0]
  }
  // Somebody who taps fast is still tapping when the buttons change.
  const ended = useRef(0)
  useEffect(() => void (ended.current = performance.now()), [over])
  const meant = () => performance.now() - ended.current > 700
  const other = lang === 'el' ? 'en' : 'el'
  const link = card && PLACES[card.from.toLowerCase()]
  /** The same greeting in the other language. */
  const switched = company ? `${pageIn(other, location.href)}?for=${company.key}` : card ? cardLink(card, other, location.href) : pageIn(other, location.href)

  return (
    <main className="greeting">
      <h1 className="unseen">{say.title}</h1>
      <div className="table" ref={table} />
      <div className="right">
        <SoundButton on={sound} label={say.sound} onclick={() => (stage.current?.sound.set(!sound), setSound(!sound), sound && tally.use('quiet'))} />
        {/* Each language has its own address, and the card goes along. */}
        <a className="corner bare" lang={other} aria-label={LANGS[other]} href={by(switched, 'switch')} onClick={() => (remember(other), tally.use('language'))}>
          {other === 'el' ? 'ΕΛ' : 'EN'}
        </a>
      </div>
      <div className="desk" ref={desk}>
        <p role="status" className={over ? 'wish' : undefined}>
          {note()}
        </p>
        {/* The row keeps its height, so nothing on the table moves. */}
        <div className="row">
          {over ? (
            <>
              <button type="button" className="smash" onClick={() => meant() && setMaking(true)}>
                {say.send(work)}
              </button>
              <button type="button" className="quiet" onClick={() => meant() && (tally.use('replay'), restart(card))}>
                {say.again}
              </button>
            </>
          ) : (
            <button type="button" className="smash" aria-disabled={status.busy} disabled={status.broken || blind} onClick={() => void next()}>
              {say.smash(work)[Math.min(at, steps.length - 1)]}
            </button>
          )}
        </div>
        <div className="signed">
          {over && card?.from && (link ? <a href={link}>{card.from}</a> : card.from)}
          {over && company?.example && say.example(company.name)}
        </div>
        {/* Its room is there from the start, so nothing on the table moves. */}
        {card?.tone === 'work' && (
          <div className="order">
            {over && (
              <a href={orderLink(lang)} onClick={(e) => meant() || e.preventDefault()}>
                {say.order}
              </a>
            )}
          </div>
        )}
      </div>
      <Make open={making} lang={lang} polite={work && location.hash !== '#send'} onclose={() => setMaking(false)} />
    </main>
  )
}
