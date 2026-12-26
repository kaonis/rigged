import { expect, test } from 'vitest'
import { sidesFor, SIDES } from '../src/paint.ts'

test('a colour covers the whole name, and the rainbow runs from left to right', () => {
  const spots = Array.from({ length: 60 }, (_, i): [number, number] => [i - 30, i % 7])
  expect(new Set(sidesFor(3, spots))).toEqual(new Set([3]))
  const rainbow = sidesFor('rainbow', spots)
  expect(rainbow).toEqual([...rainbow].sort())
  expect(new Set(rainbow).size).toBe(SIDES.length)
  expect(sidesFor('rainbow', [[4, 0]])).toEqual([0])
})
