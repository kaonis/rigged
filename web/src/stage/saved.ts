/** A finished throw in a small file, so it can be shown without the engine. The recording stays as it is, rounded finer than the eye can see. */
import { FRAMES, STRIDE, type Block, type Point, type Throw } from '../engine/rust.ts'
import type { Size } from '../letters.ts'

export type Saved = { name: string; before: Block[]; from: Size; to: Size; hit: Point; kind: 'rigged' | 'honest'; result: Throw }

/*
 * "RGD1", the length of the JSON (little-endian, 4 bytes), the JSON (everything but the frames), the frames.
 * For each of the 7 numbers of a frame there are three stretches of bytes: all low ones, all middle ones, all high ones.
 * A value is how much its change differs from the change before it. That is small while a block flies, and zero while it lies.
 */
const MARK = [82, 71, 68, 49]
const HEAD = 8
/** Steps in one block length for the three places, and in 1 for the four parts of a turn. */
const steps = (number: number) => (number < 3 ? 4096 : 16384)

/** Not gzipped yet. */
export function pack({ result: { frames, ...result }, ...saved }: Saved): Uint8Array<ArrayBuffer> {
  const json = new TextEncoder().encode(JSON.stringify({ ...saved, result }))
  const blocks = result.info.length
  const plane = blocks * FRAMES
  const bytes = new Uint8Array(HEAD + json.length + plane * STRIDE * 3)
  bytes.set(MARK)
  new DataView(bytes.buffer).setUint32(4, json.length, true)
  bytes.set(json, HEAD)
  for (let n = 0; n < STRIDE; n++) {
    const at = HEAD + json.length + n * plane * 3
    for (let i = 0; i < blocks; i++) {
      let [last, change] = [0, 0]
      for (let f = 0; f < FRAMES; f++) {
        const k = i * FRAMES + f
        const v = Math.round(frames[k * STRIDE + n] * steps(n))
        const bend = v - last - change
        const z = bend < 0 ? -2 * bend - 1 : 2 * bend
        if (z >= 2 ** 24) throw new Error('This throw is too wild to save.')
        for (let b = 0; b < 3; b++) bytes[at + b * plane + k] = z >>> (8 * b)
        change = v - last
        last = v
      }
    }
  }
  return bytes
}

export function unpack(bytes: Uint8Array): Saved {
  try {
    if (!MARK.every((b, i) => bytes[i] === b)) throw new Error()
    const long = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true)
    const saved = JSON.parse(new TextDecoder().decode(bytes.subarray(HEAD, HEAD + long))) as Saved
    const blocks = saved.result.info.length
    const plane = blocks * FRAMES
    if (bytes.length !== HEAD + long + plane * STRIDE * 3) throw new Error()
    const frames = new Float32Array(plane * STRIDE)
    for (let n = 0; n < STRIDE; n++) {
      const at = HEAD + long + n * plane * 3
      for (let i = 0; i < blocks; i++) {
        let [last, change] = [0, 0]
        for (let f = 0; f < FRAMES; f++) {
          const k = i * FRAMES + f
          const z = bytes[at + k] | (bytes[at + plane + k] << 8) | (bytes[at + 2 * plane + k] << 16)
          change += z & 1 ? -(z + 1) / 2 : z / 2
          last += change
          frames[k * STRIDE + n] = last / steps(n)
        }
      }
    }
    saved.result.frames = frames
    return saved
  } catch {
    throw new Error('This saved throw is damaged.')
  }
}

/** The file next to the page, gzipped. */
export async function fetchSaved(file: string): Promise<Saved> {
  const answer = await fetch(new URL(file, document.baseURI))
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`)
  return unpack(new Uint8Array(await new Response(answer.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()))
}
