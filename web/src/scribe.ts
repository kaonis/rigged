/** Works out the letters in the background, so typing never waits for it. */
import { finish, sketch, type Letters, type Sketch } from './letters.ts'

export type Asked = { key: string; sketch: Sketch }
export type Answered = { key: string; letters: Letters }

/** Tall screens get up to three rows, so the same name has two layouts. */
export const keyFor = (name: string, aspect: number) => `${name}/${aspect < 0.8}`
const KEEP = 40

export class Scribe {
  private ready = new Map<string, Letters>()
  private asked = new Map<string, { promise: Promise<void>; done: () => void }>()
  private later: [name: string, aspect: number] | null = null
  private worker: Worker | null

  constructor(worker: Worker | null = new Worker(new URL('./scribe-worker.ts', import.meta.url), { type: 'module' })) {
    this.worker = worker
    if (!worker) return
    worker.onmessage = ({ data }: MessageEvent<Answered>) => {
      this.keep(data.key, data.letters)
      this.asked.get(data.key)?.done()
      this.asked.delete(data.key)
      const next = this.later
      this.later = null
      if (next) void this.prepare(...next)
    }
    // Without the helper, `letters` does the work itself.
    worker.onerror = () => {
      this.worker = null
      for (const a of this.asked.values()) a.done()
      this.asked.clear()
    }
  }

  /** Resolves when `letters` can answer at once. */
  prepare(name: string, aspect: number): Promise<void> {
    const key = keyFor(name, aspect)
    if (!this.worker || this.ready.has(key)) return Promise.resolve()
    const before = this.asked.get(key)
    if (before) return before.promise
    let done = () => {}
    const promise = new Promise<void>((r) => (done = r))
    this.asked.set(key, { promise, done })
    const s = sketch(name, aspect)
    this.worker.postMessage({ key, sketch: s } satisfies Asked, [s.picture.ink.buffer])
    return promise
  }

  /** While someone types: one name at a time, and only the newest of those that came in meanwhile. */
  typed(name: string, aspect: number) {
    if (this.asked.size) this.later = [name, aspect]
    else void this.prepare(name, aspect)
  }

  letters(name: string, aspect: number): Letters {
    const key = keyFor(name, aspect)
    return this.ready.get(key) ?? this.keep(key, finish(sketch(name, aspect)))
  }

  stop() {
    this.worker?.terminate()
  }

  private keep(key: string, letters: Letters): Letters {
    this.ready.set(key, letters)
    if (this.ready.size > KEEP) this.ready.delete(this.ready.keys().next().value!)
    return letters
  }
}
