/** Slow motion and the camera dip around the moment the ball lands. Time slows for everything at once, never for one block. */
import { HIT } from '../engine/rust.ts'

const smooth = (from: number, to: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return u * u * (3 - 2 * u)
}

/** How fast time runs in this frame of a throw: 1 is real time. `drama` goes from 0 to 1. */
export function pace(frame: number, drama: number): number {
  const slow = smooth(HIT + 1, HIT + 5, frame) * (1 - smooth(HIT + 9 + 12 * drama, HIT + 18 + 14 * drama, frame))
  return 1 - slow * Math.min(0.78, drama * 1.6)
}

/** How far the camera has come down, from 0 to 1. */
export const dip = (frame: number, drama: number) => drama * smooth(HIT, HIT + 12, frame) * (1 - smooth(HIT + 22, HIT + 78, frame))
