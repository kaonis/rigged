import { expect, test } from 'vitest'
import { MATERIALS, type Material } from '../src/material.ts'
import { KNOCKS, knock } from '../src/stage/knock.ts'

const RATE = 48000
const all = (m: Material) => Array.from({ length: KNOCKS }, (_, i) => knock(m, i, RATE))
const energy = (w: Float32Array) => w.reduce((s, v) => s + v * v, 0)
/** How often the wave crosses zero in a second, in its first 40 ms. */
const pitch = (w: Float32Array) => w.subarray(0, RATE * 0.04).reduce((n, v, i, a) => n + (i && v * a[i - 1] < 0 ? 1 : 0), 0) / 0.08

test('knocks are never too loud, and start and end in silence', () => {
  for (const m of MATERIALS)
    for (const w of all(m)) {
      expect(Math.max(...w.map(Math.abs))).toBeLessThan(1)
      expect(Math.abs(w[0]) + Math.abs(w.at(-1)!)).toBe(0)
      expect(Math.max(...w.subarray(-240).map(Math.abs))).toBeLessThan(0.01)
    }
})

test('glass rings higher and longer than wood', () => {
  const late = (w: Float32Array) => energy(w.subarray(RATE * 0.05)) / energy(w)
  const [wood, glass] = [all('wood'), all('glass')]
  expect(Math.min(...glass.map(pitch))).toBeGreaterThan(Math.max(...wood.map(pitch)))
  expect(Math.min(...glass.map(late))).toBeGreaterThan(Math.max(...wood.map(late)) * 5)
})
