import type { Material } from '../material.ts'

/** How many different knocks each material has. */
export const KNOCKS = 10

/** Glass is tuned: five notes of F major that sound good together in any order, over two octaves. */
const TUNED = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21].map((half) => 1396.9 * 2 ** (half / 12))

/** `tones` are pitch (as a multiple of the lowest one), strength, and how fast each dies away compared to the first. */
const KITS: Record<Material, { seconds: number; pitch: (which: number) => number; fade: number; tones: number[][]; click: number; loud: number }> = {
  wood: { seconds: 0.1, pitch: (i) => 600 + 75 * i, fade: 60, tones: [[1, 1, 1], [2.31, 0.5, 1.7]], click: 0.7, loud: 0.4 },
  // The overtones of a glockenspiel bar.
  glass: { seconds: 0.45, pitch: (i) => TUNED[i], fade: 13, tones: [[1, 1, 1], [2.756, 0.4, 2.2], [5.404, 0.12, 4]], click: 0.2, loud: 0.24 },
}

/** One knock of a block, as samples between -1 and 1. */
export function knock(material: Material, which: number, rate: number, random = Math.random): Float32Array<ArrayBuffer> {
  const { seconds, pitch, fade, tones, click, loud } = KITS[material]
  const die = fade * (1 + which / 15)
  const wave = new Float32Array(Math.round(seconds * rate))
  for (let k = 0; k < wave.length; k++) {
    const t = k / rate
    let v = (random() * 2 - 1) * click * Math.exp(-t * 900)
    for (const [times, strength, faster] of tones) if (pitch(which) * times < rate / 2.2) v += strength * Math.sin(2 * Math.PI * pitch(which) * times * t) * Math.exp(-t * die * faster)
    // Starts and ends softly, so that nothing clicks.
    wave[k] = v * loud * Math.min(1, k / 10, (wave.length - 1 - k) / 1200)
  }
  return wave
}
