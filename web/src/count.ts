/**
 * Counts visits for https://stats.kaonis.com, as totals only. It sends words from a fixed list, never a name, a message
 * or anything else from behind the #. Nothing here says who somebody is, nothing is kept on the device to count, and
 * the game never waits for it. What each event means is in ANALYTICS.md.
 */
import { preferred, type Lang } from './lang.ts'
import { wordsFrom } from './message.ts'
import { cardFrom } from './wishes.ts'

const TO = 'https://stats.kaonis.com/e'
const HOME = 'https://rigged.kaonis.com'

/** What the address led to. */
export type Opened = 'plain' | 'name' | 'message' | 'greeting' | 'card-close' | 'card-work' | 'form' | 'broken'
export type Step = 'loaded' | 'smashed' | 'landed' | 'finished' | 'wrote' | 'shared'
export type Use = 'time' | 'honest' | 'how' | 'glass' | 'wood' | 'colour' | 'theme' | 'quiet' | 'language' | 'aim' | 'replay'
export type Trouble = 'no-3d' | 'load' | 'script' | 'letters'
export type Made = 'name-copied' | 'message-copied' | 'message-shared' | 'card-copied' | 'card-shared'

/** Where a visit came from. The letters are what the counter expects. */
export type Arrival = { r?: string; s?: string; m?: string; c?: string; g?: string; a?: string; p?: string; x?: 1; i?: string }
const LABELS = { utm_source: 's', utm_medium: 'm', utm_campaign: 'c', utm_term: 'g', utm_content: 'a', placement: 'p' } as const

/** `greeting` is the language of a New Year page, or `null` on the main page. */
export function openedWith(hash: string, greeting: Lang | null): { opened: Opened; lang: Lang } {
  if (greeting) {
    const card = cardFrom(hash)
    return { opened: hash === '#send' ? 'form' : card ? `card-${card.tone}` : hash.startsWith('#=') ? 'broken' : 'greeting', lang: greeting }
  }
  const read = wordsFrom(hash)
  if (!read) return { opened: 'plain', lang: preferred() }
  return read.ok ? { opened: read.words.length > 1 ? 'message' : 'name', lang: read.lang } : { opened: 'broken', lang: preferred() }
}

export function arrival(search: string, opened: Opened, referrer: string, self: string): Arrival {
  const out: Arrival = {}
  const q = new URLSearchParams(search)
  for (const [label, short] of Object.entries(LABELS)) {
    const v = q.get(label)
    if (v) out[short] = v.slice(0, 80)
  }
  const host = URL.canParse(referrer) ? new URL(referrer).hostname : ''
  if (host && host !== self) out.r = host
  // Somebody sent this. The counter learns that, and not what it says.
  if (!['plain', 'greeting', 'form'].includes(opened)) out.x = 1
  return out
}

/** Marks a link of the page's own: `look` is the writer looking at their own card, `switch` is the same visit in the other language. */
export function by(link: string, how: 'look' | 'switch'): string {
  const url = new URL(link)
  url.searchParams.set('by', how)
  return url.href
}

/** The address without the labels, so that whoever copies it doesn't pass them on. */
export function withoutLabels(search: string): string {
  const rest = search.replace(/^\?/, '').split('&').filter((part) => {
    const name = part.split('=')[0]
    return part && !(name in LABELS) && !/^(by|utm_\w+|fbclid|igsh|igshid|gclid)$/.test(name)
  })
  return rest.length ? `?${rest.join('&')}` : ''
}

export const deviceOf = (ua: string, fingers: number) =>
  /iPhone|iPod|Android.*Mobile/.test(ua) ? 'phone' : /iPad|Android/.test(ua) || (/Macintosh/.test(ua) && fingers > 1) ? 'tablet' : 'computer'

/** Apps like Instagram open links in a small browser of their own. */
export function insideOf(ua: string): string {
  if (/Instagram/.test(ua)) return 'instagram'
  if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'facebook'
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'tiktok'
  // Every real browser on an iPhone or iPad says Safari, and Android marks the others itself.
  return (/iPhone|iPad|iPod/.test(ua) && !/Safari\//.test(ua)) || /; wv\)/.test(ua) ? 'other-app' : 'browser'
}

const MANY = [2, 3, 5, 10, 20]

/** Turns what happens on a page into events. Each counts once, so nobody who plays for an hour outweighs the rest. */
export class Tally {
  #tell: (name: string, label: string) => void
  #opened: Opened
  #told = new Set<string>()
  #made = new Set<string>()
  #smashes = 0
  constructor(tell: (name: string, label: string) => void, opened: Opened = 'plain') {
    this.#tell = tell
    this.#opened = opened
  }
  #once(name: string, label: string) {
    if (this.#told.has(`${name} ${label}`)) return
    this.#told.add(`${name} ${label}`)
    this.#tell(name, label)
  }
  step(label: Step) {
    const firstReveal = label === 'finished' && !this.#told.has('step finished')
    this.#once('step', label)
    if (firstReveal) this.#once('reveal', this.#smashes ? 'manual' : 'automatic')
    if (label === 'wrote' && this.#told.has('step finished')) this.#once('journey', 'editor')
  }
  use(label: Use) {
    this.#once('use', label)
  }
  trouble(label: Trouble) {
    this.#once('trouble', label)
  }
  /** The visitor smashed something. A link that throws its name by itself doesn't count. */
  smashed() {
    this.step('smashed')
    if (MANY.includes(++this.#smashes)) this.#once('smashes', `${this.#smashes}`)
  }
  landed() {
    if (this.#smashes) this.step('landed')
    if (this.#opened === 'name') this.step('finished')
  }
  /** Something was copied or shared. The same text counts once. It stays here. */
  made(label: Made, text: string, fromEditor = false) {
    this.step('shared')
    // A copy from the main table after closing the editor is not an editor success.
    if (fromEditor && this.#told.has('journey editor')) {
      this.#once('journey', 'sent')
      this.#once('journey', label.endsWith('-copied') ? 'copied' : 'shared')
    }
    if (this.#made.has(label + text)) return
    this.#made.add(label + text)
    this.#tell('made', label)
  }
}

// ---- This page

const KEY = 'rigged-uncounted'
const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
/** Whether this browser asks every site not to count it. */
export const asksNot = () => nav.doNotTrack === '1' || !!nav.globalPrivacyControl
/** A copy of this page at another address counts nothing. */
export const counts = () => location.origin === HOME
let refused = false
/** The visitor's own choice. */
export function counted(): boolean {
  try {
    return !refused && localStorage.getItem(KEY) !== '1'
  } catch {
    return false
  }
}

let from: Arrival = {}
let own = false
let on = false
const ready = () => counts() && !own && !nav.webdriver && !asksNot() && counted()

export function setCounted(yes: boolean) {
  try {
    if (yes) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, '1')
  } catch {
    // Then it lasts until the page is closed.
  }
  if (!yes) return stopCounting()
  refused = false
  on = ready()
}

function stopCounting() {
  on = false
  refused = true
  stopStays?.()
  waiting.forEach(clearTimeout)
  waiting.clear()
}

let dimensions: { lang: Lang; d: ReturnType<typeof deviceOf> } | undefined
function send(body: { n: string; l?: string; i?: string; w?: string } & Arrival) {
  if (!on) return
  // A queued storage event may arrive after this message.
  if (!counted() || asksNot()) return stopCounting()
  if (body.n === 'arrive' || body.n === 'step' || body.n === 'trouble') Object.assign(body, dimensions)
  if (body.n === 'arrive' || body.n === 'stay') Object.assign(body, { active: 1 })
  // Not sendBeacon: this page hides its address from other sites, and then a beacon hides the origin too.
  fetch(TO, { method: 'POST', body: JSON.stringify(body), keepalive: true, credentials: 'omit' }).catch(() => {})
}
const tell = (n: string, l: string) => send({ n, l, ...from })
/** What this page counts. */
export let tally = new Tally(tell)

const STAYS = [[10, '10s'], [30, '30s'], [60, '1m'], [180, '3m'], [600, '10m'], [1800, '30m']] as const

// Measure only visible time, with a 30-second allowance after opening, returning or input.
// Nothing about the input is read. A delayed timer cannot extend the allowance.
let stopStays: (() => void) | undefined
export function watchStays(tell: (label: string) => void) {
  let stopped = false
  let previous = 0
  let until = 0
  let elapsed = 0
  let next = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function sync(awake = false) {
    if (stopped) return
    clearTimeout(timer)
    const now = performance.now()
    elapsed += Math.max(0, Math.min(now, until) - previous)
    previous = now
    if (document.hidden) until = 0
    else if (awake) until = now + 30_000
    while (!stopped && next < STAYS.length && elapsed >= STAYS[next]![0] * 1000) tell(STAYS[next++]![1])
    if (stopped || next === STAYS.length) return stop()
    const wait = STAYS[next]![0] * 1000 - elapsed
    if (now + wait <= until) timer = setTimeout(sync, Math.ceil(wait))
  }
  const wake = () => sync(true)
  const inputs = ['pointerdown', 'keydown', 'wheel']
  function stop() {
    stopped = true
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', wake)
    for (const name of inputs) document.removeEventListener(name, wake, { capture: true })
  }
  document.addEventListener('visibilitychange', wake)
  for (const name of inputs) document.addEventListener(name, wake, { capture: true, passive: true })
  wake()
  return stop
}

/** As early as possible, so that people who leave while it loads are counted too. */
export function arrive(greeting: Lang | null) {
  const { search, hash, pathname } = location
  const { opened, lang } = openedWith(hash, greeting)
  const way = new URLSearchParams(search).get('by')
  const [nth] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  // Loading the page again is the same visit. The address then also has the visitor's own name in it.
  own = way === 'look' || nth?.type === 'reload' || nth?.type === 'back_forward'
  const i = insideOf(navigator.userAgent)
  from = { ...arrival(search, opened, document.referrer, location.hostname), ...(i !== 'browser' && { i }) }
  tally = new Tally(tell, opened)
  on = ready()
  addEventListener('storage', e => {
    if ((e.key === KEY || e.key === null) && (!counted() || asksNot())) stopCounting()
  })
  if (withoutLabels(search) !== search) history.replaceState(null, '', pathname + withoutLabels(search) + hash)
  // A language-switch navigation has no fresh arrival denominator.
  if (on && way !== 'switch') {
    dimensions = { lang, d: deviceOf(navigator.userAgent, navigator.maxTouchPoints) }
    send({ n: 'arrive', ...from, i, w: opened, l: lang })
    stopStays = watchStays(label => tell('stay', label))
  }
  const fail = (e: ErrorEvent | PromiseRejectionEvent) => !('message' in e && e.message.startsWith('ResizeObserver')) && trouble('script')
  addEventListener('error', fail)
  addEventListener('unhandledrejection', fail)
  addEventListener('pagehide', () => waiting.forEach(clearTimeout))
}

const waiting = new Set<ReturnType<typeof setTimeout>>()
/** Browsers also stop a download when somebody leaves. That isn't trouble, so wait a moment and see. */
export function trouble(label: Trouble) {
  if (!on) return
  waiting.add(setTimeout(() => tally.trouble(label), 1000))
}

let loaded = false
/** Follows the table. */
export function follow({ loading, broken, aimed }: { loading: boolean; broken: boolean; aimed: boolean }) {
  if (broken) return trouble('load')
  if (aimed) tally.use('aim')
  if (loading || loaded) return
  loaded = true
  const ms = performance.now()
  tell('load', ms < 2000 ? '2s' : ms < 4000 ? '4s' : ms < 8000 ? '8s' : 'slow')
  tally.step('loaded')
}
