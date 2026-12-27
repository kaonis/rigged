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

/** Another page may have colours of its own. Call this before there is a stage. */
export const repaint = (colours: string[]) => colours.forEach((colour, i) => (SIDES[i].colour = colour))

/** The number of a side, or all six from left to right. */
export type Paint = number | 'rainbow'

/** The side that should be on top in each spot. In a rainbow, hearts and stars keep a colour of their `own`. */
export function sidesFor(paint: Paint, spots: Spot[], own: (number | null)[] = []): number[] {
  if (paint !== 'rainbow') return spots.map(() => paint)
  const xs = spots.map((s) => s[0])
  const letters = xs.filter((_, i) => own[i] == null)
  const left = Math.min(...letters)
  const wide = Math.max(...letters) - left || 1
  return xs.map((x, i) => own[i] ?? Math.min(SIDES.length - 1, Math.floor(((x - left) / wide) * SIDES.length)))
}
