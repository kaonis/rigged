import type { Material } from '../material.ts'

/** How many slightly different knocks each material has. */
export const KNOCKS = 10

/** `tones` are pitch (as a multiple of the lowest one), strength, and how fast each dies away compared to the first. */
const KITS: Record<Material, { seconds: number; low: number; step: number; fade: number; tones: number[][]; click: number; loud: number }> = {
  wood: { seconds: 0.1, low: 600, step: 75, fade: 60, tones: [[1, 1, 1], [2.31, 0.5, 1.7]], click: 0.7, loud: 0.4 },
  // Glass rings longer and higher, and its tones are not in tune with each other.
  glass: { seconds: 0.28, low: 1750, step: 130, fade: 24, tones: [[1, 0.8, 1], [1.83, 0.55, 1.5], [2.71, 0.35, 2.3], [4.13, 0.15, 3.5]], click: 0.25, loud: 0.21 },
}

/** One knock of a block, as samples between -1 and 1. */
export function knock(material: Material, which: number, rate: number, random = Math.random): Float32Array<ArrayBuffer> {
  const { seconds, low, step, fade, tones, click, loud } = KITS[material]
  const [pitch, die] = [low + which * step, fade * (1 + which / 15)]
  const wave = new Float32Array(Math.round(seconds * rate))
  for (let k = 0; k < wave.length; k++) {
    const t = k / rate
    let v = (random() * 2 - 1) * click * Math.exp(-t * 900)
    for (const [times, strength, faster] of tones) v += strength * Math.sin(2 * Math.PI * pitch * times * t) * Math.exp(-t * die * faster)
    // Starts and ends softly, so that nothing clicks.
    wave[k] = v * loud * Math.min(1, k / 10, (wave.length - 1 - k) / 200)
  }
  return wave
}
