/**
 * Rigged inside another page. That page shows this one in a frame of the same site and uses `window.rigged`.
 * It starts with two saved throws, and fetches the engine only when somebody throws a name.
 */
import '@fontsource-variable/commissioner/wght.css'
import './embed.css'
import { loadFont, type Size } from '../letters.ts'
import type { Material } from '../material.ts'
import { readName, type Name } from '../name.ts'
import { repaint } from '../paint.ts'
import { fetchSaved, type Saved } from '../stage/saved.ts'
import { Stage } from '../stage/stage.ts'

/** From red over amber to cream, for the page it sits in. */
repaint(['#c21f12', '#ee2f1b', '#ff6a00', '#ff9d0a', '#ffc21a', '#fff0cc'])

let stage!: Stage
let opening!: Saved
let opened = false
/** A name of the visitor's has been thrown. */
let own = false
/** The name should lie broken now. */
let down = false
/** A name is on its way to the table: its engine or its letters are not here yet. */
let coming = false

const ready = fetchSaved('opening.throw').then(async (saved) => {
  opening = saved
  stage = new Stage(document.getElementById('table')!, document.createElement('div'), { first: saved, engine: 'later', inPage: true })
  stage.onscrub = () => rigged.onscrub()
  stage.hears = (what) => rigged.sound.allow(what)
  stage.onstatus = rest
  stage.onproblem = (e) => waiting.splice(0).forEach(({ no }) => no(e))
  await stage.scene.ready
})
ready.catch(() => {}) // the page around decides what to do

let falling: Promise<Saved> | null = null
const fallFile = () =>
  (falling ??= fetchSaved('fall.throw').catch((e) => {
    falling = null
    throw e
  }))

const waiting: { ok: () => void; no: (e: unknown) => void }[] = []
function rest() {
  if (!stage.game.busy && !stage.game.next) waiting.splice(0).forEach(({ ok }) => ok())
}
/** Resolves when the blocks lie still. */
const still = () =>
  new Promise<void>((ok, no) => {
    waiting.push({ ok, no })
    rest()
  })

let latest = 0
let last: Promise<void> = Promise.resolve()

const rigged = {
  /** The opening is ready to play. Rejects when there is no 3D or the file is damaged. */
  ready,

  async open(): Promise<void> {
    if (!opened && !own) {
      opened = true
      stage.game.play(opening)
      still().then(fallFile).catch(() => {}) // `fall` tries again
    }
    return still()
  },

  /** The ball hits the name where it stands, without help. */
  async fall(): Promise<void> {
    down = true
    if (coming) return last
    if (!own) {
      const saved = await fallFile().catch(() => null)
      if (!saved) await stage.load()
      if (down && !own && !coming) stage.game.fall(saved ?? undefined)
    } else stage.game.fall()
    return still()
  },
  /** The same backwards, until the name stands again. */
  async rise(): Promise<void> {
    down = false
    stage.game.rise()
    return still()
  },

  /** Fetches the engine the first time, and rejects if that fails. Of several quick names only the latest is thrown. */
  throwName(name: string): Promise<void> {
    const me = ++latest
    down = false
    coming = true
    return (last = (async () => {
      try {
        await Promise.all([stage.load(), loadFont(name).catch(() => {})])
        if (me === latest) await stage.prepare(name)
      } catch (e) {
        if (me === latest) {
          coming = false
          if (down) void rigged.fall() // of the name that is still there
        }
        throw e
      }
      if (me !== latest) return last
      coming = false
      own = opened = true
      stage.throwName(name)
      if (down) stage.game.fall()
      return still()
    })())
  },
  check: (text: string): Name => readName(text),
  has: {
    get engine() {
      return stage.loaded
    },
  },
  /** Somebody turned back time by dragging. */
  onscrub: () => {},

  wear: (material: Material, dark: boolean) => stage.wear(material, dark),
  /** Colours are linear, from 0 to 1. Inside the circle (page pixels in this frame) the table has the second one. `far` is -1 for no circle. */
  paint(a: number[], b: number[], x: number, y: number, far: number) {
    const d = stage.scene.sharp
    stage.scene.top!.paint(a, b, x * d, (innerHeight - y) * d, far * d)
    stage.redraw()
  },
  /** The pool of light: its middle and its two radii in page pixels, and how bright it is. */
  glow(x: number, y: number, w: number, h: number, on: number) {
    const d = stage.scene.sharp
    stage.scene.top!.glow(x * d, (innerHeight - y) * d, w * d, h * d, on)
    stage.redraw()
  },
  lamp(x: number, z: number) {
    stage.scene.lamp(x, z)
    stage.redraw()
  },
  under(x: number, y: number, on: number) {
    stage.scene.under(x, y, on)
    stage.redraw()
  },
  celebrate: (shells: number, seconds: number) => stage.celebrate(shells, seconds),

  /** These play whenever they are called. `allow` is asked only about what happens on the table. */
  sound: {
    allow: (_what: 'thud' | 'knock' | 'boom') => true,
    through(Context: typeof AudioContext) {
      stage.sound.Context = Context
    },
    wake: () => stage.sound.wake(),
    set: (on: boolean) => stage.sound.set(on),
    taste: () => stage.sound.taste(),
    thud: () => stage.sound.thud('iron'),
    knock: (count: number, strength: number, part: number) => stage.sound.knock(count, strength, part),
    boom: (size: number) => stage.sound.boom(size),
  },

  /** For the checks. */
  debug: {
    get game() {
      return stage.game
    },
    get blocks() {
      return stage.scene.blocks
    },
    view: (size: Size) => stage.scene.view(size),
  },
}

export type Embed = typeof rigged
declare global {
  interface Window {
    rigged: Embed
  }
}
window.rigged = rigged
