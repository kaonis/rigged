/** Talks to the Rust library (crates/wasm). Used by the workers, the tests and the speed comparison. */

/** Frames in one throw, and the frame in which the ball lands. Must match crates/core/src/lib.rs. */
export const FRAMES = 300
export const HIT = 48
export const STRIDE = 7

/** A rotation: x y z w. */
export type Turn = [x: number, y: number, z: number, w: number]
/** A block lying on the table, on any of its sides. */
export type Block = { x: number; z: number; q: Turn }
export type Spot = [x: number, z: number]
export type Point = { x: number; z: number }

/** What happens to a block. The order matches crates/wasm/src/lib.rs. */
export const KINDS = ['hop', 'out', 'in', 'crash', 'stay', 'free'] as const
export type Kind = (typeof KINDS)[number]

export type Throw = {
  /** `block` is the block's number on the table before the throw, or -1 if it came from outside. */
  /** `turn` is how the painted cube sits in the recorded one. */
  info: { kind: Kind; block: number; turn: Turn }[]
  /** x y z, qx qy qz qw: 300 frames for the first block, then the second, and so on. */
  frames: Float32Array<ArrayBuffer>
  filled: number
  strays: number
  crashes: number
  /** How many plans were made to find this one. */
  made: number
}

export type Request = { blocks: Block[]; spots: Spot[]; sides: number[]; hit: Point; view: ArrayLike<number>; seed: number }

/** First `b`, then `a`. */
export function times([ax, ay, az, aw]: Turn, [bx, by, bz, bw]: Turn): Turn {
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]
}

type Exports = {
  memory: WebAssembly.Memory
  reserve(bytes: number): number
  release(at: number, bytes: number): void
  load(at: number, bytes: number): number
  plan(at: number, blocks: number, spots: number, seed: number, budget: number, crashes: number): number
  honest(at: number, blocks: number, seed: number): number
}

export class Rust {
  private rust: Exports
  private constructor(rust: Exports) {
    this.rust = rust
  }

  static async start(module: WebAssembly.Module, hops: Uint8Array): Promise<Rust> {
    const instance = await WebAssembly.instantiate(module, { env: { now: () => performance.now() } })
    const it = new Rust(instance.exports as Exports)
    const ok = it.withBytes(hops, (at) => it.rust.load(at, hops.length))
    if (!ok) throw new Error('The recorded hops are damaged.')
    return it
  }

  plan(r: Request, budgetMs: number, crashes: number): Throw {
    return this.withBytes(this.pack(r), (at) => this.read(this.rust.plan(at, r.blocks.length, r.spots.length, r.seed, budgetMs, crashes)))
  }

  honest(r: Request): Throw {
    return this.withBytes(this.pack(r), (at) => this.read(this.rust.honest(at, r.blocks.length, r.seed)))
  }

  private pack({ blocks, spots, sides, hit, view }: Request): Uint8Array {
    const floats = Float32Array.of(hit.x, hit.z, ...Array.from(view), ...blocks.flatMap((b) => [b.x, b.z, ...b.q]), ...spots.flat(), ...sides)
    return new Uint8Array(floats.buffer)
  }

  private withBytes<T>(bytes: Uint8Array, use: (at: number) => T): T {
    const at = this.rust.reserve(bytes.length)
    new Uint8Array(this.rust.memory.buffer, at, bytes.length).set(bytes)
    const result = use(at)
    this.rust.release(at, bytes.length)
    return result
  }

  private read(at: number): Throw {
    const [n, filled, strays, crashes, made] = new Float32Array(this.rust.memory.buffer, at, 5)
    const info = new Float32Array(this.rust.memory.buffer, at + 20, n * 6)
    return {
      info: Array.from({ length: n }, (_, i) => ({ kind: KINDS[info[i * 6]], block: info[i * 6 + 1], turn: [...info.subarray(i * 6 + 2, i * 6 + 6)] as Turn })),
      frames: new Float32Array(this.rust.memory.buffer, at + 20 + n * 24, n * FRAMES * STRIDE).slice(),
      filled,
      strays,
      crashes,
      made,
    }
  }
}
