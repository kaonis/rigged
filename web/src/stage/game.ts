/** What happens when: falling, landing, rewinding. Knows nothing about drawing, sound or the page. */
import { FRAMES, HIT, KINDS, STRIDE, times, type Block, type Kind, type Point, type Request, type Throw, type Turn } from '../engine/rust.ts'
import type { Letters, Size } from '../letters.ts'
import { sidesFor, type Paint } from '../paint.ts'
import { ballY, choosePlace, gapNear } from './ball.ts'
import type { Saved } from './saved.ts'

/** One finished recording of a throw, with what is needed to show it. `starts` is the first frame in which a block moves. */
export type Take = { kind: 'rigged' | 'honest'; result: Throw; end: number; knocks: Float32Array; starts: Uint16Array }

/** One ball, dropped once. It can be shown rigged and honest, from the same start. */
export type Round = {
  name: string
  before: Block[]
  from: Size
  to: Size
  hit: Point
  rigged: Take | null
  /** It came from a file. */
  saved?: boolean
  /** This ball hit a name that stood. Here is what to go back to. */
  stood?: { round: Round; take: Take }
}

type State =
  | { is: 'still'; blocks: Block[]; size: Size }
  | { is: 'falling'; round: Round; kind: Take['kind']; take: Take | null; frame: number; replay?: boolean }
  | { is: 'scrubbing'; round: Round; take: Take; frame: number }
  | { is: 'landed'; round: Round; take: Take }
  | { is: 'rewinding'; round: Round; take: Take; part: number; then: () => void }

/** What to draw. `glide` goes from 0 to 1 while the camera moves from `from` to `to`. */
export type Picture = {
  blocks: { is: 'lying'; list: Block[] } | { is: 'moving'; take: Take; frame: number }
  ball: { x: number; y: number; z: number } | null
  /** Where the ball lands in this throw, and how far the throw is. */
  hit: Point | null
  frame: number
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

/** Turns that bring each side to the top. The same as `upright` in crates/core/src/cube.rs. */
const S = Math.SQRT1_2
const UPRIGHT: Turn[] = [[0, 0, S, S], [0, 0, -S, S], [0, 0, 0, 1], [1, 0, 0, 0], [-S, 0, 0, S], [S, 0, 0, S]]

/** The ball waits here if the plan is not ready: just above the table. */
const WAIT = HIT - 3
/** The camera has arrived by this frame. Blocks from outside are drawn from here on, when they are out of view. */
export const ARRIVED = HIT - 4
const REWIND_MS = 1100

export class Game {
  private state: State
  private waiting: string | null = null
  /** The name should fall as soon as it stands, or rise as soon as it has fallen. */
  private wish: { fall: true; saved?: Saved } | { fall: false } | null = null
  private aim: Point | null = null
  private destination: Size | null = null
  private resolved: { state: State; size: Size; to: Size; blocks: Block[]; hit: Point } | null = null
  /** What the next throw should look like from above. */
  paint: Paint = 'rainbow'
  onchange = () => {}
  onhit = () => {}
  /** `part` says how far the throw is, from 0 to 1. */
  onknock = (_count: number, _strength: number, _part: number) => {}
  /** A name has just landed, and it is not a replay. */
  onland = (_name: string, _size: Size) => {}
  onproblem = (_e: unknown) => {}
  /** How fast time runs in a frame of a throw. 1 is real time. */
  pace = (_frame: number) => 1

  private help: Help
  constructor(help: Help, first: string | Saved, tidy = false) {
    this.help = help
    this.state = typeof first === 'string' ? this.lay(first, tidy) : { is: 'still', blocks: first.before, size: first.from }
  }

  /** Puts a name on the table without a throw. Tidy ones show their colours, others lie any side up. */
  private lay(name: string, tidy: boolean): State {
    const { help } = this
    const { spots, size, own } = help.letters(name)
    const sides = tidy ? sidesFor('rainbow', spots, own) : null
    // Any side up, turned any way.
    const lie = ([x, z]: [number, number], i: number): Block => {
      const yaw = help.random() * Math.PI
      return { x, z, q: times([0, Math.sin(yaw), 0, Math.cos(yaw)], UPRIGHT[sides?.[i] ?? Math.floor(help.random() * 6)]) }
    }
    return { is: 'still', size, blocks: spots.map(lie) }
  }

  /** Starts afresh with this name on the table. */
  restart(name: string, tidy = true) {
    this.waiting = this.aim = this.wish = this.destination = this.resolved = null
    this.state = this.lay(name, tidy)
    this.onchange()
  }

  get busy() {
    return this.state.is === 'falling' || this.state.is === 'rewinding' || this.state.is === 'scrubbing'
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
  /** The next word sets the bounds, but the blocks are still the ones on the table. */
  preview(size: Size | null) {
    this.destination = size
  }

  /** Resizing can change which landed blocks are visible. */
  resized() {
    this.resolved = null
  }

  get target(): Point | null {
    return this.aim && !this.busy ? this.resolve(this.aim, this.destination).hit : null
  }

  throwName(name: string) {
    this.wish = null
    this.go(name)
  }
  private go(name: string) {
    if (this.busy) this.waiting = name
    else if (this.state.is === 'landed' && this.state.take.kind === 'honest') this.rewind(() => this.drop(name))
    else this.drop(name)
    this.onchange()
  }

  /** Shows the same throw again: honest if it was rigged, rigged if it was honest. */
  again() {
    if (this.state.is !== 'landed' || this.state.round.stood) return
    const { round, take } = this.state
    if (take.kind === 'honest') {
      this.rewind(() => (this.state = { is: 'falling', round, kind: 'rigged', take: round.rigged, frame: 0 }))
    } else {
      const falling: State = { is: 'falling', round, kind: 'honest', take: null, frame: 0 }
      this.expect(falling, this.help.honest({ blocks: round.before, spots: [], sides: [], hit: round.hit, view: this.help.view(round.to), seed: this.seed() }))
      this.rewind(() => (this.state = falling))
    }
    this.onchange()
  }

  /** Shows a saved throw. */
  play(saved: Saved) {
    const { name, before, from, to, hit, kind, result } = saved
    const take: Take = { kind, result, ...movement(result) }
    this.state = { is: 'falling', round: { name, before, from, to, hit, rigged: kind === 'rigged' ? take : null, saved: true }, kind, take, frame: 0 }
    this.onchange()
  }

  /** Somebody hit the name that stands here, without any help. */
  get fallen(): boolean {
    return this.state.is === 'landed' && !!this.state.round.stood
  }

  /** Lets the ball hit the name where it stands. `saved` is that hit for the saved throw, so nothing needs to be worked out. */
  fall(saved?: Saved) {
    const s = this.state
    if (this.waiting) this.wish = { fall: true }
    else if (s.is === 'falling' || s.is === 'scrubbing' ? s.round.stood : s.is === 'landed' && s.round.stood) this.wish = null
    else if (s.is !== 'landed') this.wish = { fall: true, saved }
    else {
      const stood = { round: s.round, take: s.take }
      if (s.round.saved && saved) {
        this.play(saved)
        if (this.state.is === 'falling') this.state.round.stood = stood
        return
      }
      const { blocks, size } = this.start()
      const round: Round = { name: '', before: blocks, from: size, to: size, hit: choosePlace(blocks, size, this.help.random), rigged: null, stood }
      const falling: State = { is: 'falling', round, kind: 'honest', take: null, frame: 0 }
      this.state = falling
      this.expect(falling, this.help.honest({ blocks, spots: [], sides: [], hit: round.hit, view: this.help.view(size), seed: this.seed() }))
    }
    this.onchange()
  }

  /** Plays the fall backwards, until the name stands again. */
  rise() {
    const s = this.state
    const stood = s.is === 'still' ? undefined : s.round.stood
    if (!stood || s.is === 'rewinding' || this.waiting) this.wish = null
    else if (s.is !== 'landed') this.wish = { fall: false }
    else this.rewind(() => (this.state = { is: 'landed', ...stood }))
    this.onchange()
  }

  /** Takes hold of time after a throw has landed. */
  hold(): boolean {
    if (this.state.is !== 'landed') return false
    const { round, take } = this.state
    this.state = { is: 'scrubbing', round, take, frame: take.end }
    this.onchange()
    return true
  }
  /** Moves to a part of the throw: 0 is the start, 1 the end. Blocks that land on the way can be heard. */
  scrub(part: number) {
    const s = this.state
    if (s.is !== 'scrubbing') return
    const before = Math.floor(s.frame)
    s.frame = Math.max(0, Math.min(1, part)) * s.take.end
    const at = Math.floor(s.frame)
    if (at !== before && s.take.knocks[at * 2]) this.onknock(1, s.take.knocks[at * 2 + 1] / s.take.knocks[at * 2], at / s.take.end)
  }
  /** Lets go of time: the throw runs on from here. */
  release() {
    if (this.state.is !== 'scrubbing') return
    const { round, take, frame } = this.state
    this.state = { is: 'falling', round, kind: take.kind, take, frame, replay: true }
    this.onchange()
  }

  aimAt(p: Point) {
    if (this.aim?.x === p.x && this.aim.z === p.z) return
    this.resolved = null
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
    s.frame += (ms / 1000) * 60 * this.pace(s.frame)
    if (!s.take) s.frame = Math.min(s.frame, WAIT)
    const last = s.take?.end ?? FRAMES
    for (let f = before + 1; f <= Math.min(last, Math.floor(s.frame)); f++) {
      if (f === HIT) this.onhit()
      if (s.take?.knocks[f * 2]) this.onknock(s.take.knocks[f * 2], s.take.knocks[f * 2 + 1], f / last)
    }
    if (s.take && s.frame >= last) {
      this.state = { is: 'landed', round: s.round, take: s.take }
      if (s.take.kind === 'rigged' && !s.replay && !this.waiting) this.onland(s.round.name, s.round.to)
      if (!this.throwWaiting()) this.grant()
      this.onchange()
    }
    return true
  }

  picture(): Picture {
    const s = this.state
    if (s.is === 'still') return { blocks: { is: 'lying', list: s.blocks }, ball: null, hit: null, frame: 0, from: s.size, to: s.size, glide: 1, shake: 0 }
    const { hit, from, to, before } = s.round
    const smooth = (u: number) => u * u * (3 - 2 * u)
    const end = s.take?.end ?? FRAMES
    const frame = s.is === 'falling' || s.is === 'scrubbing' ? s.frame : s.is === 'landed' ? end : end * (1 - smooth(s.part))
    const y = ballY(frame)
    const after = frame - HIT
    return {
      blocks: s.take ? { is: 'moving', take: s.take, frame: Math.min(frame, end) } : { is: 'lying', list: before },
      ball: s.is !== 'landed' && y < 100 ? { ...hit, y } : null,
      hit,
      frame,
      from,
      to,
      glide: smooth(Math.min(1, frame / ARRIVED)),
      shake: s.is === 'falling' && after >= 0 && after < 34 ? Math.exp(-after / 7) * Math.cos(after * 1.2) * 0.5 : 0,
    }
  }

  // ---- inside

  private seed = () => Math.floor(this.help.random() * 2 ** 32)

  /** The table the next ball falls on: after an honest throw, the one before it. */
  private start(): { blocks: Block[]; size: Size } {
    const s = this.state
    if (s.is === 'still') return s
    if (s.is !== 'landed' || s.take.kind === 'honest') return { blocks: s.round.before, size: s.round.from }
    return { blocks: visible(s.take, this.help.view(s.round.to)), size: s.round.to }
  }

  private resolve(aim: Point, size: Size | null) {
    const old = this.resolved
    if (old && (old.state === this.state || (this.state.is === 'still' && old.blocks === this.state.blocks))) {
      const to = size ?? old.size
      if (to.w === old.to.w && to.z === old.to.z) return old
    }
    const { blocks, size: from } = this.start()
    const to = size ?? from
    return (this.resolved = { state: this.state, blocks, size: from, to, hit: gapNear(aim, blocks, to) })
  }

  private drop(name: string) {
    const { spots, size: to, own } = this.help.letters(name)
    const aimed = this.aim && this.resolve(this.aim, to)
    const { blocks, size: from } = aimed ?? this.start()
    const hit = aimed?.hit ?? choosePlace(blocks, to, this.help.random)
    this.aim = this.resolved = this.destination = null
    const round: Round = { name, before: blocks, from, to, hit, rigged: null }
    const falling: State = { is: 'falling', round, kind: 'rigged', take: null, frame: 0 }
    this.state = falling
    this.expect(falling, this.help.plan({ blocks, spots, sides: sidesFor(this.paint, spots, own), hit, view: this.help.view(to), seed: this.seed() }))
  }

  private expect(falling: State & { is: 'falling' }, result: Promise<Throw>) {
    const { round, kind } = falling
    result.then(
      (r) => {
        falling.take = { kind, result: r, ...movement(r) }
        if (kind === 'rigged') round.rigged = falling.take
        this.onchange()
      },
      (e) => {
        this.waiting = this.wish = null
        this.state = round.stood ? { is: 'landed', ...round.stood } : { is: 'still', blocks: round.before, size: round.from }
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
    if (!this.throwWaiting()) {
      s.then()
      this.grant()
    }
    this.onchange()
  }

  /** Something has come to rest, so a wish can come true. */
  private grant() {
    const wish = this.wish
    if (!wish || this.state.is !== 'landed') return
    this.wish = null
    if (wish.fall) this.fall(wish.saved)
    else this.rise()
  }

  private throwWaiting(): boolean {
    const name = this.waiting
    this.waiting = null
    if (name) this.go(name)
    return !!name
  }
}

/** The last frame in which anything moves, and how hard blocks land in each frame (for the sound). */
function movement({ info, frames }: Throw): Omit<Take, 'kind' | 'result'> {
  const starts = new Uint16Array(info.length).fill(FRAMES)
  const knocks = new Float32Array(FRAMES * 2)
  let end = HIT
  for (let i = 0; i < info.length; i++) {
    for (let f = 1; f < FRAMES - 1; f++) {
      const k = (i * FRAMES + f) * STRIDE
      const [x, y, z] = [frames[k], frames[k + 1], frames[k + 2]]
      if ((f > end || starts[i] === FRAMES) && Math.abs(x - frames[k - 7]) + Math.abs(y - frames[k - 6]) + Math.abs(z - frames[k - 5]) > 0.0015) {
        end = Math.max(end, f)
        starts[i] = Math.min(starts[i], f - 1)
      }
      const push = (frames[k + 8] - 2 * y + frames[k - 6]) * 60
      if (push > 3 && f > HIT + 8) {
        knocks[f * 2]++
        knocks[f * 2 + 1] += push
      }
    }
  }
  return { end: Math.min(FRAMES - 1, end + 8), knocks, starts }
}

/** The blocks that are in the picture after a throw. */
function visible({ result }: Take, view: ArrayLike<number>): Block[] {
  const { info, frames } = result
  const all = info.map(({ turn }, i): Block => {
    const k = (i * FRAMES + FRAMES - 1) * STRIDE
    return { x: frames[k], z: frames[k + 2], q: times([...frames.subarray(k + 3, k + 7)] as Turn, turn) }
  })
  return all.filter((b) => sees(view, b.x, b.z))
}

/** The same rule as `View::sees` in crates/core/src/lib.rs. */
export function sees(m: ArrayLike<number>, x: number, z: number): boolean {
  const row = (r: number) => m[r] * x + m[r + 4] * 0.5 + m[r + 8] * z + m[r + 12]
  const w = row(3)
  return w <= 0 || (Math.abs(row(0) / w) < 1.07 && Math.abs(row(1) / w) < 1.08)
}
