import { expect, test } from 'vitest'
import { spread, thin, type Ink } from '../src/letters.ts'

/** Thick strokes drawn without a canvas. */
function picture(w: number, h: number, strokes: number[][]): Ink {
  const ink = new Uint8Array(w * h)
  for (const [x0, y0, x1, y1] of strokes)
    for (let i = 0; i < w * h; i++) {
      const [x, y] = [i % w, Math.floor(i / w)]
      const [dx, dy] = [x1 - x0, y1 - y0]
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)))
      if (Math.hypot(x - x0 - t * dx, y - y0 - t * dy) < 5) ink[i] = 1
    }
  return { ink, w, h }
}
const spots = (p: Ink) => spread(p, thin(p))
const closest = (s: [number, number][]) => Math.min(...s.flatMap((a, i) => s.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))))

test('blocks follow the strokes and never lie too close', () => {
  const letterK = spots(picture(160, 200, [[30, 20, 30, 180], [30, 100, 130, 20], [30, 100, 130, 180]]))
  expect(letterK.length).toBeGreaterThan(25)
  expect(closest(letterK)).toBeGreaterThanOrEqual(1.45)
})

test('a closed ring and a single dot work too', () => {
  const box = spots(picture(160, 160, [[30, 30, 130, 30], [130, 30, 130, 130], [130, 130, 30, 130], [30, 130, 30, 30]]))
  expect(box.length).toBeGreaterThan(25)
  expect(closest(box)).toBeGreaterThanOrEqual(1.45)
  expect(spots(picture(40, 40, [[20, 20, 20, 20]]))).toHaveLength(1)
  expect(spots(picture(40, 40, []))).toHaveLength(0)
})
