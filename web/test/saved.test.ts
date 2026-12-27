import { describe, expect, test } from 'vitest'
import { FRAMES, STRIDE, type Throw } from '../src/engine/rust.ts'
import { pack, unpack, type Saved } from '../src/stage/saved.ts'

/** The same luck every time. */
function luck(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}

const rough = ((): Saved => {
  const random = luck(7)
  const n = 5
  const frames = new Float32Array(n * FRAMES * STRIDE)
  for (let i = 0; i < n; i++) {
    for (let f = 0; f < FRAMES; f++) {
      const q = [0, 1, 2, 3].map(() => random() * 2 - 1)
      const long = Math.hypot(...q)
      // as wild as it gets: a new place and turn in every frame
      frames.set([random() * 120 - 60, random() * 60, random() * 120 - 60, ...q.map((v) => v / long)], (i * FRAMES + f) * STRIDE)
    }
  }
  const info: Throw['info'] = Array.from({ length: n }, (_, i) => ({ kind: i ? 'hop' : 'in', block: i - 1, turn: [0, Math.fround(Math.SQRT1_2), 0, Math.fround(Math.SQRT1_2)] }))
  return {
    name: 'ΖΩΗ',
    before: [{ x: 1 / 3, z: -2.1, q: [0, 0, 0, 1] }],
    from: { w: 48, z: 24 },
    to: { w: 60.5, z: 24 },
    hit: { x: 0.1, z: -0.2 },
    kind: 'rigged',
    result: { info, frames, filled: 5, strays: 0, crashes: 2, made: 9 },
  }
})()

describe('a saved throw', () => {
  test('keeps every frame within the rounding', () => {
    const got = unpack(pack(rough)).result.frames
    expect(got.length).toBe(rough.result.frames.length)
    let place = 0
    let turn = 0
    rough.result.frames.forEach((v, k) => {
      const off = Math.abs(got[k] - v)
      if (k % STRIDE < 3) place = Math.max(place, off)
      else turn = Math.max(turn, off)
    })
    expect(place).toBeLessThanOrEqual(1 / 8192 + 1e-5)
    expect(turn).toBeLessThanOrEqual(1 / 32768 + 1e-6)
  })

  test('keeps everything else exactly', () => {
    const got = unpack(pack(rough))
    const without = ({ result: { frames: _, ...result }, ...rest }: Saved) => ({ ...rest, result })
    expect(without(got)).toEqual(without(rough))
  })

  test('is refused when it is damaged', () => {
    const whole = pack(rough)
    const long = new Uint8Array(whole.length + 1)
    long.set(whole)
    const bad = { empty: new Uint8Array(0), 'cut early': whole.slice(0, 40), 'cut late': whole.slice(0, -9), 'too long': long, 'something else': Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8) }
    for (const [what, bytes] of Object.entries(bad)) expect(() => unpack(bytes), what).toThrow('This saved throw is damaged.')
  })
})
