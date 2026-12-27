/** Plans the two throws the embed starts with. Only record.mjs opens this, through the development server. */
import '@fontsource-variable/commissioner/wght.css'
import { Rust, STRIDE, type Request, type Throw } from '../engine/rust.ts'
import { lettersFor, loadFont, type Size } from '../letters.ts'
import { Game, sees } from '../stage/game.ts'
import { pack, unpack, type Saved } from '../stage/saved.ts'
import { Scene } from '../stage/scene.ts'

const element = document.getElementById('table')!
/** The same throw is shown in frames of every shape, so it is planned for a picture that holds what any of them sees. */
const SHAPES = [[320, 200], [390, 200], [768, 240], [844, 240], [1024, 383], [1280, 396], [1900, 520], [2560, 800], [3440, 900], [1080, 900]]
const LONG = 1.75

async function engine() {
  const bytes = (file: string) => fetch(file).then((r) => r.arrayBuffer())
  const hops = await fetch('hops.pack').then((r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  return Rust.start(await WebAssembly.compile(await bytes('rigged.wasm')), new Uint8Array(hops))
}

function views() {
  const shape = (w: number, h: number) => Object.assign(element.style, { width: `${w}px`, height: `${h}px`, inset: '0 auto auto 0' })
  shape(800, 400)
  const scene = new Scene(element, document.createElement('div'))
  const view = (w: number, h: number, size: Size) => (shape(w, h), scene.resize(), scene.view(size))
  return { view, wide: (size: Size) => view(1000, 400, { w: size.w * LONG, z: size.z * LONG }) }
}

async function record(tries: number, budget: number) {
  const [rust] = await Promise.all([engine(), loadFont('HARRY KAONIS')])
  const { view, wide } = views()
  for (const [w, h] of SHAPES) {
    for (const size of [lettersFor('HELLO', 2).size, lettersFor('HARRY KAONIS', 2).size]) {
      const [small, big] = [view(w, h, size), wide(size)]
      for (let x = -140; x <= 140; x += 2) for (let z = -90; z <= 90; z += 2) if (sees(small, x, z) && !sees(big, x, z)) throw new Error(`${w}x${h} sees ${x} ${z}, the recording doesn't`)
    }
  }
  const spots = lettersFor('HARRY KAONIS', 2).spots.length
  let scores: string[] = []
  const plan = (r: Request) => {
    let best: Throw | null = null
    for (let i = 0; i < tries; i++) {
      const t = rust.plan({ ...r, seed: (r.seed + i * 7919) >>> 0 }, budget, 999)
      scores.push(`${t.filled}/${spots} ${t.strays} ${t.crashes}`)
      if (t.filled === spots && !t.strays && (!best || t.crashes > best.crashes)) best = t
    }
    if (!best) throw new Error(`No try was complete: ${scores.join(', ')}`)
    return Promise.resolve(best)
  }
  const help = { letters: (name: string) => lettersFor(name, 2), view: wide, plan, honest: async (r: Request) => rust.honest(r), random: Math.random }
  const finished = async (game: Game): Promise<Saved> => {
    let problem: unknown
    game.onproblem = (e) => (problem = e)
    for (let i = 0; i < 5000 && (i < 2 || game.busy); i++) {
      game.tick(16)
      await Promise.resolve()
      if (problem) throw problem
    }
    const { round, take } = (game as unknown as { state: { round: Saved; take: { kind: Saved['kind']; result: Throw } } }).state
    const { name, before, from, to, hit } = round
    return { name, before, from, to, hit, kind: take.kind, result: take.result }
  }
  /** What the file gives back, after comparing every number with the engine's. */
  const checked = (made: Saved): [Uint8Array, Saved] => {
    const bytes = pack(made)
    const got = unpack(bytes)
    made.result.frames.forEach((v, k) => {
      if (Math.abs(got.result.frames[k] - v) > (k % STRIDE < 3 ? 1 / 8192 : 1 / 32768) + 1e-5) throw new Error(`Number ${k} is off`)
    })
    return [bytes, got]
  }

  const first = new Game(help, 'HELLO')
  first.throwName('HARRY KAONIS')
  const [openingFile, opening] = checked(await finished(first))
  // The fall starts from what the file gives back, or the blocks would jump a little.
  const second = new Game(help, opening)
  second.play(opening)
  await finished(second)
  second.fall()
  const [fallFile, fall] = checked(await finished(second))
  const text = (bytes: Uint8Array) => {
    let all = ''
    for (let i = 0; i < bytes.length; i += 32768) all += String.fromCharCode(...bytes.subarray(i, i + 32768))
    return btoa(all)
  }
  return { opening: text(openingFile), fall: text(fallFile), scores, blocks: [opening.result.info.length, fall.result.info.length], crashes: opening.result.crashes }
}
Object.assign(window, { record })
