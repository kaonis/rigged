import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { FRAMES, Rust, STRIDE, times, type Spot, type Turn } from '../src/engine/rust.ts'

const file = (path: string) => readFileSync(new URL(path, import.meta.url))
const module = await WebAssembly.compile(file('../public/rigged.wasm'))
const rust = await Rust.start(module, gunzipSync(file('../public/hops.pack')))
const row = (n: number, z: number): Spot[] => Array.from({ length: n }, (_, i) => [i * 2 - n, z])
const flat = [0.03, 0, 0, 0, 0, 0, 0, 0, 0, 0.04, 0, 0, 0, 0, 0, 1] // a camera straight above
const request = { blocks: row(20, 6).map(([x, z]) => ({ x, z, q: [0, 0.15, 0, 0.98869] as Turn })), spots: [...row(20, -6), ...row(12, 0)], sides: Array.from({ length: 32 }, (_, i) => i % 6), hit: { x: 0, z: 12 }, view: flat, seed: 7 }

test('the built WebAssembly plans a throw that starts on the table and ends in the letters', () => {
  const t = rust.plan(request, 300, 0)
  expect(t.filled).toBe(32)
  expect(t.strays).toBe(0)
  expect(t.frames).toHaveLength(t.info.length * FRAMES * STRIDE)
  t.info.forEach(({ block }, i) => {
    if (block >= 0) expect(t.frames[i * FRAMES * STRIDE]).toBeCloseTo(request.blocks[block].x, 2)
  })
})

test('every block ends with the wanted side on top, and keeps its paint', () => {
  const t = rust.plan(request, 300, 0)
  const at = (i: number, f: number) => t.frames.subarray((i * FRAMES + f) * STRIDE, (i * FRAMES + f + 1) * STRIDE)
  const painted = (i: number, f: number) => times([...at(i, f).subarray(3)] as Turn, t.info[i].turn)
  let landed = 0
  t.info.forEach(({ block }, i) => {
    if (block >= 0) {
      const same = painted(i, 0).reduce((sum, v, k) => sum + v * request.blocks[block].q[k], 0)
      expect(Math.abs(same)).toBeCloseTo(1, 3)
    }
    const [x, , z] = at(i, FRAMES - 1)
    const spot = request.spots.findIndex((s) => Math.hypot(s[0] - x, s[1] - z) < 0.5)
    if (spot < 0) return
    landed++
    const [a, b, c, w] = painted(i, FRAMES - 1)
    const up = [2 * (a * b + c * w), 1 - 2 * (a * a + c * c), 2 * (b * c - a * w)].flatMap((v) => [v, -v])
    expect(up[request.sides[spot]]).toBeCloseTo(1, 2)
  })
  expect(landed).toBe(32)
})

test('the honest throw keeps every block and is repeatable', () => {
  const a = rust.honest(request)
  expect(a.info).toHaveLength(20)
  expect(rust.honest(request).frames).toEqual(a.frames)
})

test('a damaged file is refused', async () => {
  await expect(Rust.start(module, new Uint8Array(100))).rejects.toThrow('damaged')
})
