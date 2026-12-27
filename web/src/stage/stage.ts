/** Puts the game, the drawing, the sound and the Rust helpers together. React only listens. */
import { Crew } from '../engine/crew.ts'
import { layout } from '../letters.ts'
import type { Material } from '../material.ts'
import { Scribe } from '../scribe.ts'
import type { Ball } from './balls.ts'
import { Game, type Take } from './game.ts'
import { pace } from './pace.ts'
import { Scene } from './scene.ts'
import type { Saved } from './saved.ts'
import { Sound } from './sound.ts'

export type Status = {
  loading: boolean
  /** The physics could not be loaded, or stopped. */
  broken: boolean
  busy: boolean
  next: string | null
  landed: string | null
  other: Take['kind'] | null
  aimed: boolean
}

export const START: Status = { loading: true, broken: false, busy: false, next: null, landed: null, other: null, aimed: false }

/** How far a finger has to move before it takes hold of time, in pixels. */
const GRIP = 12

export type Options = {
  /** What lies on the table at the start: a name, or the blocks of a saved throw. */
  first: string | Saved
  tidy?: boolean
  ball?: Ball
  /** How much slow motion and how much the camera moves when the ball lands, from 0 to 1. */
  drama?: number
  /** `later` leaves the engine where it is until `load` is called. */
  engine?: 'now' | 'later'
  /** Part of another page, which decides the colour of the table. A tap then doesn't choose where the next ball lands. */
  inPage?: boolean
}

export class Stage {
  readonly game: Game
  readonly sound = new Sound()
  onstatus = (_s: Status) => {}
  /** A name has landed for the first time. */
  onland = (_name: string) => {}
  /** The table was tapped. Without this, a tap chooses where the next ball lands. */
  ontap: (() => void) | null = null
  /** Somebody turned back time. */
  onscrub = () => {}
  onproblem = (_e: unknown) => {}
  /** Is this worth hearing now? */
  hears = (_what: 'thud' | 'knock' | 'boom') => true
  readonly scene: Scene
  private crew: Crew | null = null
  private coming: Promise<void> | null = null
  private broken = false
  private wanted: string | null = null
  private draft: string | null = null
  private dirty = true
  private stopped = false
  private watch: ResizeObserver
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private helper: Scribe | null = null
  private inPage: boolean

  private element: HTMLElement
  private grip: { id: number; x: number; way: number } | null = null
  private at = 1
  private wild = 0

  constructor(element: HTMLElement, desk: HTMLElement, { first, tidy, ball = 'iron', drama = 0.4, engine = 'now', inPage = false }: Options) {
    this.element = element
    this.inPage = inPage
    this.scene = new Scene(element, desk, inPage)
    this.scene.onwarm = () => (this.dirty = true)
    if (ball !== 'iron') this.scene.use(ball)
    this.game = new Game(
      {
        letters: (name) => this.scribe.letters(name, this.scene.aspect),
        view: (size) => this.scene.view(size),
        plan: (r) => this.crew!.plan(r),
        honest: (r) => this.crew!.honest(r),
        random: Math.random,
      },
      first,
      tidy,
    )
    this.drama = drama
    this.game.pace = (frame) => pace(frame, this.scene.drama)
    const calm = () => (this.drama = this.wild)
    this.calm.addEventListener('change', calm)
    this.game.onland = (name, size) => {
      this.scene.runLight(size)
      this.onland(name)
    }
    this.scene.effects.onboom = (size) => this.hears('boom') && this.sound.boom(size)
    this.game.onchange = () => this.changed()
    this.game.onhit = () => {
      performance.mark('hit') // shows in the browser's timeline, and check.mjs reads it
      if (this.hears('thud')) this.sound.thud(ball)
      if (!this.calm.matches && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ball === 'iron' ? 35 : [30, 40, 15])
    }
    this.game.onknock = (n, strength, part) => this.hears('knock') && this.sound.knock(n, strength, part)
    this.game.onproblem = (e) => this.fail(e)
    this.watch = new ResizeObserver(() => {
      this.scene.resize()
      this.game.resized()
      this.preview(this.draft)
    })
    this.watch.observe(element)
    element.addEventListener('pointerdown', this.down)
    element.addEventListener('pointermove', this.move)
    element.addEventListener('pointerup', this.up)
    element.addEventListener('pointercancel', this.up)
    element.addEventListener('lostpointercapture', this.up)
    if (engine === 'now') this.load().catch((e) => this.fail(e))
    let last = performance.now()
    const loop = (now: number) => {
      if (this.stopped) return
      requestAnimationFrame(loop)
      // A hidden tab stops here and goes on where it was.
      const moved = this.game.tick(Math.min(100, now - last))
      last = now
      if (!moved && !this.dirty) return
      const picture = this.game.picture()
      if (this.calm.matches) picture.shake = 0
      this.dirty = this.scene.draw(picture, this.game.target)
      // Give even an immediate submit one frame with the final ring before the ball falls.
      if (this.crew && this.wanted) {
        const name = this.wanted
        this.wanted = null
        this.game.throwName(name)
        this.preview(this.draft)
      }
    }
    requestAnimationFrame(loop)
  }

  /** How much slow motion and how much the camera moves when the ball lands, from 0 to 1. */
  set drama(value: number) {
    this.wild = value
    this.scene.drama = this.calm.matches ? 0 : value
  }

  wear(material: Material, dark: boolean) {
    this.scene.wear(material, dark)
    this.sound.wear(material)
    this.dirty = true
  }

  /** Fetches the engine, once. After a failure it can be tried again. */
  load(): Promise<void> {
    this.coming ??= Crew.start().then(
      (crew) => {
        this.crew = crew
        this.changed()
      },
      (e) => {
        this.coming = null
        throw e
      },
    )
    return this.coming
  }
  get loaded() {
    return !!this.crew
  }

  /** The page around has changed something. */
  redraw() {
    this.dirty = true
  }

  private get scribe() {
    return (this.helper ??= new Scribe())
  }

  preview(name: string | null) {
    this.draft = name
    const next = this.wanted ?? name
    this.game.preview(next ? layout(next, this.scene.aspect).size : null)
    this.dirty = true
  }

  /** Working out the letters takes a moment, so it starts while you type. */
  typed(name: string) {
    this.scribe.typed(name, this.scene.aspect)
  }
  /** Call this before `throwName`, or the page stands still while it works out the letters. */
  prepare(name: string): Promise<void> {
    return this.scribe.prepare(name, this.scene.aspect)
  }

  /** A throw is running, or will start as soon as the physics is here. */
  get occupied() {
    return this.game.busy || !!this.wanted
  }

  throwName(name: string) {
    performance.mark('smash')
    if (this.crew && !this.wanted && !this.game.target) return this.game.throwName(name)
    this.wanted = name
    this.preview(this.draft)
    this.changed()
  }

  /** Fireworks over the table. */
  celebrate(shells: number, seconds: number) {
    const { to } = this.game.picture()
    this.scene.effects.celebrate(performance.now() / 1000, this.scene.seen(to), this.calm.matches ? Math.ceil(shells / 4) : shells, seconds)
    this.dirty = true
  }

  /** Clears the table and starts with this name. */
  restart(name: string, tidy = true) {
    this.wanted = this.draft = null
    this.sound.hush()
    this.scene.effects.quiet()
    this.game.restart(name, tidy)
  }

  private down = (e: PointerEvent) => {
    if (!e.isPrimary || this.grip || e.button !== 0) return
    this.element.setPointerCapture(e.pointerId)
    this.grip = { id: e.pointerId, x: e.clientX, way: 0 }
  }
  /** Dragging across the table turns back time. The first direction goes back, the other one forward again. */
  private move = (e: PointerEvent) => {
    const g = this.grip
    if (!g || g.id !== e.pointerId) return
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return this.up(e)
    const far = e.clientX - g.x
    if (!g.way) {
      if (Math.abs(far) < GRIP || !this.game.hold()) return
      this.grip = { ...g, x: e.clientX, way: Math.sign(far) }
      return this.onscrub()
    }
    this.game.scrub(1 - (far * g.way) / (Math.min(this.element.clientWidth, 900) * 0.7))
    this.dirty = true
  }
  private up = (e: PointerEvent) => {
    const g = this.grip
    if (!g || g.id !== e.pointerId) return
    this.grip = null
    if (g.way) return this.game.release()
    if (e.type !== 'pointerup' || Math.abs(e.clientX - g.x) > GRIP) return
    // Capture also delivers releases over the controls. Those aren't taps on the table.
    if (!this.element.contains(document.elementFromPoint(e.clientX, e.clientY))) return
    const p = this.scene.tableAt(e.clientX, e.clientY)
    if (p && !this.inPage && !(this.ontap && this.game.busy)) this.game.aimAt(p)
    this.ontap?.()
  }

  /** The same with the arrow keys: `by` is a part of the throw. */
  nudge(by: number) {
    if (this.game.hold()) this.at = 1, this.onscrub()
    this.at = Math.max(0, Math.min(1, this.at + by))
    this.game.scrub(this.at)
    this.dirty = true
  }
  release() {
    this.game.release()
  }

  private fail(e: unknown) {
    console.error(e)
    this.broken = true
    this.onproblem(e)
    this.changed()
  }

  private changed() {
    this.dirty = true
    const { busy, next, landed, other, target } = this.game
    this.onstatus({ loading: !this.crew && !this.broken, broken: this.broken, busy, next: next ?? this.wanted, landed, other, aimed: !!target })
  }

  stop() {
    this.stopped = true
    this.element.removeEventListener('pointerdown', this.down)
    this.element.removeEventListener('pointermove', this.move)
    this.element.removeEventListener('pointerup', this.up)
    this.element.removeEventListener('pointercancel', this.up)
    this.element.removeEventListener('lostpointercapture', this.up)
    this.watch.disconnect()
    this.helper?.stop()
    this.scene.dispose()
  }
}
