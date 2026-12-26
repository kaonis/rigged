/** One background helper with its own copy of the Rust library. */
import { Rust, type Request, type Throw } from './rust.ts'

export type Order =
  /** Each helper compiles its own copy. WebKit can crash when several share one and speed it up at the same time. */
  | { is: 'start'; code: ArrayBuffer; hops: Uint8Array<ArrayBuffer> }
  | { is: 'plan'; id: number; request: Request; budget: number; crashes: number }
  | { is: 'honest'; id: number; request: Request }
export type Reply = { is: 'ready' } | { is: 'done'; id: number; result: Throw } | { is: 'failed'; why: string }

const send = (reply: Reply, give: Transferable[] = []) => postMessage(reply, { transfer: give })
let rust: Rust

onmessage = async ({ data: order }: MessageEvent<Order>) => {
  try {
    if (order.is === 'start') {
      rust = await Rust.start(await WebAssembly.compile(order.code), order.hops)
      return send({ is: 'ready' })
    }
    const result = order.is === 'plan' ? rust.plan(order.request, order.budget, order.crashes) : rust.honest(order.request)
    send({ is: 'done', id: order.id, result }, [result.frames.buffer])
  } catch (e) {
    send({ is: 'failed', why: String(e) })
  }
}
