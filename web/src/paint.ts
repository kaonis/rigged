/** Every block is painted the same way: one colour per side. The visitor picks which side lands on top. */
import type { Spot } from './engine/rust.ts'

/** In the order of the sides in crates/core/src/cube.rs: +x -x +y -y +z -z. Also the order of the rainbow. */
export const SIDES = [
  { name: 'Pink', colour: '#ff7fae' },
  { name: 'Red', colour: '#ee2f1b' },
  { name: 'Orange', colour: '#ff7a00' },
  { name: 'Yellow', colour: '#ffc21a' },
  { name: 'Cream', colour: '#fff0cc' },
  { name: 'Mint', colour: '#35d0a0' },
]

/** The number of a side, or all six from left to right. */
export type Paint = number | 'rainbow'

/** The side that should be on top in each spot. */
export function sidesFor(paint: Paint, spots: Spot[]): number[] {
  if (paint !== 'rainbow') return spots.map(() => paint)
  const xs = spots.map((s) => s[0])
  const left = Math.min(...xs)
  const wide = Math.max(...xs) - left || 1
  return xs.map((x) => Math.min(SIDES.length - 1, Math.floor(((x - left) / wide) * SIDES.length)))
}
