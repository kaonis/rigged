/** What happens when: falling, landing, rewinding. Knows nothing about drawing, sound or the page. */
import { FRAMES, HIT, KINDS, STRIDE, type Block, type Kind, type Point, type Request, type Throw } from '../engine/rust.ts'
import type { Letters, Size } from '../letters.ts'
import { ballY, choosePlace, gapNear } from './ball.ts'

export type Coloured = Block & { colour: number }
export const COLOURS = 6

/** One finished recording of a throw, with what is needed to show it. */
export type Take = { kind: 'rigged' | 'honest'; result: Throw; colours: number[]; end: number; knocks: Float32Array }

/** One ball, dropped once. It can be shown rigged and honest, from the same start. */
export type Round = { name: string; before: Coloured[]; from: Size; to: Size; hit: Point; rigged: Take | null }

type State =
  | { is: 'still'; blocks: Coloured[]; size: Size }
  | { is: 'falling'; round: Round; kind: Take['kind']; take: Take | null; frame: number }
  | { is: 'landed'; round: Round; take: Take }
  | { is: 'rewinding'; round: Round; take: Take; part: number; then: () => void }

/** What to draw. `glide` goes from 0 to 1 while the camera moves from `from` to `to`. */
export type Picture = {
  blocks: { is: 'lying'; list: Coloured[] } | { is: 'moving'; take: Take; frame: number }
  ball: { x: number; y: number; z: number } | null
  from: Size
  to: Size
  glide: number
  shake: number
}

export type Help = {
  letters(name: string): Letters
  /** The camera matrix for a table of this size. */
  view(size: Size): ArrayLike<number>
  plan(request: Request): Promise<Throw>
  honest(request: Request): Promise<Throw>
  random(): number
}

/** The ball waits here if the plan is not ready: just above the table. */
const WAIT = HIT - 3
/** The camera has arrived by this frame. Blocks from outside are drawn from here on, when they are out of view. */
export const ARRIVED = HIT - 4
const REWIND_MS = 1100

export class Game {
  private state: State
  private waiting: string | null = null
  private aim: Point | null = null
  onchange = () => {}
  onhit = () => {}
  onknock = (_count: number, _strength: number) => {}
  onproblem = (_e: unknown) => {}

  private help: Help
  constructor(help: Help, first: string) {
    this.help = help
    const { spots, size } = help.letters(first)
    const lie = ([x, z]: [number, number]): Coloured => ({ x, z, yaw: help.random() * 1.57, colour: this.anyColour() })
    this.state = { is: 'still', size, blocks: spots.map(lie) }
  }

  get busy() {
    return this.state.is === 'falling' || this.state.is === 'rewinding'
  }
  /** What the button may offer: the kind of throw that is not on the table now. */
  get other(): Take['kind'] | null {
    if (this.state.is !== 'landed') return null
    return this.state.take.kind === 'rigged' ? 'honest' : 'rigged'
  }
  /** The name on the table, if there is one. */
  get landed(): string | null {
    return this.state.is === 'landed' && this.state.take.kind === 'rigged' ? this.state.round.name : null
  }
  /** How many blocks did what in the rigged throw on the table. */
  get counts(): Record<Kind, number> | null {
    if (this.state.is !== 'landed' || this.state.take.kind !== 'rigged') return null
    const { info } = this.state.take.result
    return Object.fromEntries(KINDS.map((k) => [k, info.filter((i) => i.kind === k).length])) as Record<Kind, number>
  }
  get next() {
    return this.waiting
  }
  /** Where the next ball will land, if the visitor chose. */
  get target(): Point | null {
    if (!this.aim || this.busy) return null
    const { blocks, size } = this.start()
    return gapNear(this.aim, blocks, size)
  }

  throwName(name: string) {
    if (this.busy) this.waiting = name
    else if (this.state.is === 'landed' && this.state.take.kind === 'honest') this.rewind(() => this.drop(name))
    else this.drop(name)
    this.onchange()
  }

  /** Shows the same throw again: honest if it was rigged, rigged if it was honest. */
  again() {
    if (this.state.is !== 'landed') return
    const { round, take } = this.state
    if (take.kind === 'honest') {
      this.rewind(() => (this.state = { is: 'falling', round, kind: 'rigged', take: round.rigged, frame: 0 }))
    } else {
      const falling: State = { is: 'falling', round, kind: 'honest', take: null, frame: 0 }
      this.expect(falling, this.help.honest({ blocks: round.before, spots: [], hit: round.hit, view: this.help.view(round.to), seed: this.seed() }))
      this.rewind(() => (this.state = falling))
    }
    this.onchange()
  }

  aimAt(p: Point) {
    this.aim = p
    this.onchange()
  }

  /** Moves time on. Returns whether anything moved. */
  tick(ms: number): boolean {
    const s = this.state
    if (s.is === 'rewinding') {
      s.part = Math.min(1, s.part + ms / REWIND_MS)
      if (s.part === 1) this.rewound(s)
      return true
    }
    if (s.is !== 'falling') return false
    const before = Math.floor(s.frame)
    s.frame += (ms / 1000) * 60
    if (!s.take) s.frame = Math.min(s.frame, WAIT)
    const last = s.take?.end ?? FRAMES
    for (let f = before + 1; f <= Math.min(last, Math.floor(s.frame)); f++) {
      if (f === HIT) this.onhit()
      if (s.take?.knocks[f * 2]) this.onknock(s.take.knocks[f * 2], s.take.knocks[f * 2 + 1])
    }
    if (s.take && s.frame >= last) {
      this.state = { is: 'landed', round: s.round, take: s.take }
      this.throwWaiting()
      this.onchange()
    }
    return true
  }

  picture(): Picture {
    const s = this.state
    if (s.is === 'still') return { blocks: { is: 'lying', list: s.blocks }, ball: null, from: s.size, to: s.size, glide: 1, shake: 0 }
    const { hit, from, to, before } = s.round
    const smooth = (u: number) => u * u * (3 - 2 * u)
    const end = s.take?.end ?? FRAMES
    const frame = s.is === 'falling' ? s.frame : s.is === 'landed' ? end : end * (1 - smooth(s.part))
    const y = ballY(frame)
    const after = frame - HIT
    return {
      blocks: s.take ? { is: 'moving', take: s.take, frame: Math.min(frame, end) } : { is: 'lying', list: before },
      ball: s.is !== 'landed' && y < 100 ? { ...hit, y } : null,
      from,
      to,
      glide: smooth(Math.min(1, frame / ARRIVED)),
      shake: s.is === 'falling' && after >= 0 && after < 34 ? Math.exp(-after / 7) * Math.cos(after * 1.2) * 0.5 : 0,
    }
  }

  // ---- inside

  private seed = () => Math.floor(this.help.random() * 2 ** 32)
  private anyColour = () => Math.floor(this.help.random() * COLOURS)

  /** The table the next ball falls on: after an honest throw, the one before it. */
  private start(): { blocks: Coloured[]; size: Size } {
    const s = this.state
    if (s.is === 'still') return s
    if (s.is !== 'landed' || s.take.kind === 'honest') return { blocks: s.round.before, size: s.round.from }
    return { blocks: visible(s.take, this.help.view(s.round.to)), size: s.round.to }
  }

  private drop(name: string) {
    const { blocks, size: from } = this.start()
    const { spots, size: to } = this.help.letters(name)
    const hit = this.aim ? gapNear(this.aim, blocks, to) : choosePlace(blocks, to, this.help.random)
    this.aim = null
    const round: Round = { name, before: blocks, from, to, hit, rigged: null }
    const falling: State = { is: 'falling', round, kind: 'rigged', take: null, frame: 0 }
    this.state = falling
    this.expect(falling, this.help.plan({ blocks, spots, hit, view: this.help.view(to), seed: this.seed() }))
  }

  private expect(falling: State & { is: 'falling' }, result: Promise<Throw>) {
    const { round, kind } = falling
    result.then(
      (r) => {
        const colours = r.info.map((i) => (i.block >= 0 ? round.before[i.block].colour : this.anyColour()))
        falling.take = { kind, result: r, colours, ...movement(r) }
        if (kind === 'rigged') round.rigged = falling.take
        this.onchange()
      },
      (e) => {
        this.waiting = null
        this.state = { is: 'still', blocks: round.before, size: round.from }
        this.onproblem(e)
        this.onchange()
      },
    )
  }

  private rewind(then: () => void) {
    if (this.state.is !== 'landed') return
    this.state = { is: 'rewinding', round: this.state.round, take: this.state.take, part: 0, then }
  }

  private rewound(s: State & { is: 'rewinding' }) {
    this.state = { is: 'still', blocks: s.round.before, size: s.round.from }
    if (!this.throwWaiting()) s.then()
    this.onchange()
  }

  private throwWaiting(): boolean {
    const name = this.waiting
    this.waiting = null
    if (name) this.throwName(name)
    return !!name
  }
}

/** The last frame in which anything moves, and how hard blocks land in each frame (for the sound). */
function movement({ info, frames }: Throw): { end: number; knocks: Float32Array } {
  const knocks = new Float32Array(FRAMES * 2)
  let end = HIT
  for (let i = 0; i < info.length; i++) {
    for (let f = 1; f < FRAMES - 1; f++) {
      const k = (i * FRAMES + f) * STRIDE
      const [x, y, z] = [frames[k], frames[k + 1], frames[k + 2]]
      if (f > end && Math.abs(x - frames[k - 7]) + Math.abs(y - frames[k - 6]) + Math.abs(z - frames[k - 5]) > 0.0015) end = f
      const push = (frames[k + 8] - 2 * y + frames[k - 6]) * 60
      if (push > 3 && f > HIT + 8) {
        knocks[f * 2]++
        knocks[f * 2 + 1] += push
      }
    }
  }
  return { end: Math.min(FRAMES - 1, end + 8), knocks }
}

/** The blocks that are in the picture after a throw. */
function visible({ result, colours }: Take, view: ArrayLike<number>): Coloured[] {
  const { info, frames } = result
  const all = info.map((_, i): Coloured => {
    const k = (i * FRAMES + FRAMES - 1) * STRIDE
    return { x: frames[k], z: frames[k + 2], yaw: yawOf(frames.subarray(k + 3, k + 7)), colour: colours[i] }
  })
  return all.filter((b) => sees(view, b.x, b.z))
}

/** The same rule as `View::sees` in crates/core/src/lib.rs. */
export function sees(m: ArrayLike<number>, x: number, z: number): boolean {
  const row = (r: number) => m[r] * x + m[r + 4] * 0.5 + m[r + 8] * z + m[r + 12]
  const w = row(3)
  return w <= 0 || (Math.abs(row(0) / w) < 1.07 && Math.abs(row(1) / w) < 1.08)
}

/** Which way a block lying on any of its sides is turned: the direction of a side that is level. */
function yawOf([x, y, z, w]: Float32Array): number {
  const sides = [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
  ]
  const level = sides.find((s) => Math.abs(s[1]) < 0.5)!
  return Math.atan2(-level[2], level[0])
}
