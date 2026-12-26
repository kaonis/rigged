import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { FRAMES, Rust, STRIDE, type Spot } from '../src/engine/rust.ts'

const file = (path: string) => readFileSync(new URL(path, import.meta.url))
const module = await WebAssembly.compile(file('../public/rigged.wasm'))
const rust = await Rust.start(module, gunzipSync(file('../public/hops.pack')))
const row = (n: number, z: number): Spot[] => Array.from({ length: n }, (_, i) => [i * 2 - n, z])
const flat = [0.03, 0, 0, 0, 0, 0, 0, 0, 0, 0.04, 0, 0, 0, 0, 0, 1] // a camera straight above
const request = { blocks: row(20, 6).map(([x, z]) => ({ x, z, yaw: 0.3 })), spots: [...row(20, -6), ...row(12, 0)], hit: { x: 0, z: 12 }, view: flat, seed: 7 }

test('the built WebAssembly plans a throw that starts on the table and ends in the letters', () => {
  const t = rust.plan(request, 300, 0)
  expect(t.filled).toBe(32)
  expect(t.strays).toBe(0)
  expect(t.frames).toHaveLength(t.info.length * FRAMES * STRIDE)
  t.info.forEach(({ block }, i) => {
    if (block >= 0) expect(t.frames[i * FRAMES * STRIDE]).toBeCloseTo(request.blocks[block].x, 2)
  })
})

test('the honest throw keeps every block and is repeatable', () => {
  const a = rust.honest(request)
  expect(a.info).toHaveLength(20)
  expect(rust.honest(request).frames).toEqual(a.frames)
})

test('a damaged file is refused', async () => {
  await expect(Rust.start(module, new Uint8Array(100))).rejects.toThrow('damaged')
})
