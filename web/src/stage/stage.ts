/** Puts the game, the drawing, the sound and the Rust helpers together. React only listens. */
import { Crew } from '../engine/crew.ts'
import type { Material } from '../material.ts'
import { Scribe } from '../scribe.ts'
import { Game, type Take } from './game.ts'
import { Scene } from './scene.ts'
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

export class Stage {
  readonly game: Game
  readonly sound = new Sound()
  onstatus = (_s: Status) => {}
  private scene: Scene
  private crew: Crew | null = null
  private broken = false
  private wanted: string | null = null
  private dirty = true
  private stopped = false
  private watch: ResizeObserver
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private scribe = new Scribe()

  constructor(element: HTMLElement, desk: HTMLElement, first: string) {
    this.scene = new Scene(element, desk)
    this.game = new Game(
      {
        letters: (name) => this.scribe.letters(name, this.scene.aspect),
        view: (size) => this.scene.view(size),
        plan: (r) => this.crew!.plan(r),
        honest: (r) => this.crew!.honest(r),
        random: Math.random,
      },
      first,
    )
    this.game.onchange = () => this.changed()
    this.game.onhit = () => {
      performance.mark('hit') // shows in the browser's timeline, and check.mjs reads it
      this.sound.thud()
    }
    this.game.onknock = (n, strength) => this.sound.knock(n, strength)
    this.game.onproblem = (e) => this.fail(e)
    this.watch = new ResizeObserver(() => {
      this.scene.resize()
      this.dirty = true
    })
    this.watch.observe(element)
    element.addEventListener('pointerdown', this.tap)
    Crew.start().then(
      (crew) => {
        this.crew = crew
        if (this.wanted) this.game.throwName(this.wanted)
        this.wanted = null
        this.changed()
      },
      (e) => this.fail(e),
    )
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
      this.scene.draw(picture, this.game.target)
      this.dirty = false
    }
    requestAnimationFrame(loop)
  }

  wear(material: Material) {
    this.scene.wear(material)
    this.sound.wear(material)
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
    if (this.crew) this.game.throwName(name)
    else this.wanted = name
    this.changed()
  }

  private tap = (e: PointerEvent) => {
    const p = this.scene.tableAt(e.clientX, e.clientY)
    if (p) this.game.aimAt(p)
  }

  private fail(e: unknown) {
    console.error(e)
    this.broken = true
    this.changed()
  }

  private changed() {
    this.dirty = true
    const { busy, next, landed, other, target } = this.game
    this.onstatus({ loading: !this.crew && !this.broken, broken: this.broken, busy, next: next ?? this.wanted, landed, other, aimed: !!target })
  }

  stop() {
    this.stopped = true
    this.watch.disconnect()
    this.scribe.stop()
    this.scene.dispose()
  }
}
