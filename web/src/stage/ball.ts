/** The ball: how it falls, and where there is room for it. */
import { HIT, type Block, type Point } from '../engine/rust.ts'
import type { Size } from '../letters.ts'

export const BALL_R = 3
/** Room the ball needs around its centre. */
const ROOM = 3.1

/** Height of its centre. The same as `ball_y` in crates/core/src/lib.rs. */
export function ballY(frame: number): number {
  const t = (frame - HIT) / 60
  return t < 0 ? BALL_R - 80 * t : BALL_R + 58 * t + 20 * t * t
}

function roomAt(blocks: Block[], x: number, z: number) {
  let nearest = 99 ** 2
  for (const b of blocks) nearest = Math.min(nearest, (b.x - x) ** 2 + (b.z - z) ** 2)
  return Math.sqrt(nearest)
}

/** A random free place near the middle, for when the visitor didn't choose. */
export function choosePlace(blocks: Block[], size: Size, random: () => number): Point {
  let best = { x: 0, z: 0, room: -1 }
  for (let i = 0; i < 400 && best.room <= 3.6; i++) {
    const x = (random() - 0.5) * size.w * 0.64
    const z = (random() - 0.5) * (size.z + 2)
    const room = roomAt(blocks, x, z)
    if (room > best.room) best = { x, z, room }
  }
  return { x: best.x, z: best.z }
}

/** The place nearest to `p` where the ball fits between the blocks. */
export function gapNear(p: Point, blocks: Block[], size: Size): Point {
  const [w, d] = [size.w / 2 + 1, size.z / 2 + 3]
  const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v))
  const here = { x: clamp(p.x, w), z: clamp(p.z, d) }
  if (roomAt(blocks, here.x, here.z) >= ROOM) return here
  let best = { ...here, cost: Infinity }
  for (let x = -w; x <= w; x += 0.5) {
    for (let z = -d; z <= d; z += 0.5) {
      // A closer free gap bounds the rest of the search. Keep the original order for ties.
      const distance = Math.hypot(x - p.x, z - p.z)
      if (distance >= best.cost) continue
      const room = roomAt(blocks, x, z)
      const cost = distance + (room < ROOM ? 1000 - room * 100 : 0)
      if (cost < best.cost) best = { x, z, cost }
    }
  }
  return { x: best.x, z: best.z }
}
