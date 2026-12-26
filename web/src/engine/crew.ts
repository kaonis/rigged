/** Several helpers plan the same throw with different luck. The best plan wins. */
import type { Request, Throw } from './rust.ts'
import type { Order, Reply } from './worker.ts'

/** Milliseconds each helper may spend, and after which one finished plan is enough. */
const BUDGET = 420
const PATIENCE = 640
/** Stop early once a complete plan has this many blocks crashing in the air. */
const CRASHES = 28

const score = (t: Throw) => t.filled - 2 * t.strays + 0.05 * t.crashes

type Job = { left: number; best: Throw | null; late: boolean; done: (t: Throw) => void; fail: (e: Error) => void }

export class Crew {
  private jobs = new Map<number, Job>()
  private last = 0
  private broken: Error | null = null
  private workers: Worker[]
  private constructor(workers: Worker[]) {
    this.workers = workers
  }

  static async start(): Promise<Crew> {
    const get = async (file: string) => {
      const answer = await fetch(new URL(file, document.baseURI))
      if (!answer.ok) throw new Error(`${file}: ${answer.status}`)
      return answer
    }
    const [module, hops] = await Promise.all([
      get('rigged.wasm').then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)),
      get('hops.pack').then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    ])
    const n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 2))
    const crew = new Crew(Array.from({ length: n }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })))
    await Promise.all(crew.workers.map((w) => crew.wake(w, { is: 'start', module, hops: new Uint8Array(hops) })))
    return crew
  }

  private wake(worker: Worker, order: Order): Promise<void> {
    return new Promise((ready, fail) => {
      const stop = (why: string) => {
        this.broken = new Error(why)
        fail(this.broken)
        for (const job of this.jobs.values()) job.fail(this.broken)
        this.jobs.clear()
      }
      worker.onerror = (e) => stop(e.message)
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.is === 'ready') ready()
        else if (data.is === 'failed') stop(data.why)
        else this.arrived(data.id, data.result)
      }
      worker.postMessage(order)
    })
  }

  private arrived(id: number, result: Throw) {
    const job = this.jobs.get(id)
    if (!job) return
    job.left--
    if (!job.best || score(result) > score(job.best)) job.best = result
    this.maybeFinish(id, job)
  }

  private maybeFinish(id: number, job: Job) {
    if (!job.best || (job.left > 0 && !job.late)) return
    this.jobs.delete(id)
    job.done(job.best)
  }

  private give(workers: Worker[], order: (id: number, i: number) => Order): Promise<Throw> {
    if (this.broken) return Promise.reject(this.broken)
    const id = ++this.last
    return new Promise((done, fail) => {
      const job: Job = { left: workers.length, best: null, late: false, done, fail }
      this.jobs.set(id, job)
      workers.forEach((w, i) => w.postMessage(order(id, i)))
      setTimeout(() => {
        job.late = true
        if (this.jobs.has(id)) this.maybeFinish(id, job)
      }, PATIENCE)
    })
  }

  plan(request: Request): Promise<Throw> {
    return this.give(this.workers, (id, i) => ({ is: 'plan', id, budget: BUDGET, crashes: CRASHES, request: { ...request, seed: (request.seed + i * 7919) >>> 0 } }))
  }

  honest(request: Request): Promise<Throw> {
    return this.give(this.workers.slice(0, 1), (id) => ({ is: 'honest', id, request }))
  }
}
