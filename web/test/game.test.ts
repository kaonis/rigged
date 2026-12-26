import { expect, test, vi } from 'vitest'
import { FRAMES, HIT, STRIDE, type Request, type Throw } from '../src/engine/rust.ts'
import { Game } from '../src/stage/game.ts'

/** A pretend throw: every block slides to a spot at frame 100. */
function slide({ blocks, spots }: Request, kind: 'hop' | 'free' = 'hop'): Throw {
  const frames = new Float32Array(blocks.length * FRAMES * STRIDE)
  blocks.forEach((b, i) => {
    const [x, z] = spots[i % Math.max(1, spots.length)] ?? [b.x + 1, b.z]
    for (let f = 0; f < FRAMES; f++) frames.set(f < 100 ? [b.x, 0.5, b.z, 0, 0, 0, 1] : [x, 0.5, z, 0, 0, 0, 1], (i * FRAMES + f) * STRIDE)
  })
  return { info: blocks.map((_, block) => ({ kind, block, turn: [0, 0, 0, 1] })), frames, filled: spots.length, strays: 0, crashes: 0, made: 1 }
}

function setup(plan = async (r: Request) => slide(r)) {
  const asked = vi.fn(plan)
  const letters = (name: string) => ({ spots: [...name].map((c, i): [number, number] => [i * 4 - 8, c.charCodeAt(0) % 9]), size: { w: 48, z: 24 } })
  // a camera that sees everything
  const game = new Game({ letters, view: () => [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], plan: asked, honest: async (r) => slide(r, 'free'), random: () => 0.4 }, 'HELLO')
  const run = async (until: () => boolean, most = 2000) => {
    for (let i = 0; i < most && !until(); i++) {
      game.tick(16)
      await Promise.resolve()
    }
    expect(until()).toBe(true)
  }
  return { game, asked, run }
}

test('a name typed during a throw comes next, and only the latest one counts', async () => {
  const { game, asked, run } = setup()
  game.throwName('ONE')
  game.throwName('TWO')
  game.throwName('SIX')
  expect(game.next).toBe('SIX')
  await run(() => game.landed === 'SIX')
  expect(asked).toHaveBeenCalledTimes(2)
})

test('the ball waits above the table until there is a plan', async () => {
  let ready!: () => void
  const { game, run } = setup((r) => new Promise((done) => (ready = () => done(slide(r)))))
  const hit = vi.fn()
  game.onhit = hit
  game.throwName('SLOW')
  for (let i = 0; i < 500; i++) game.tick(16)
  expect(game.picture().ball!.y).toBeGreaterThan(3)
  expect(hit).not.toHaveBeenCalled()
  ready()
  await run(() => game.landed === 'SLOW')
  expect(hit).toHaveBeenCalledTimes(1)
})

test('honest and rigged start from the same table, and a new name after an honest throw rewinds first', async () => {
  const { game, asked, run } = setup()
  game.throwName('MARIA')
  await run(() => game.landed === 'MARIA')
  const start = asked.mock.calls[0][0].blocks
  game.again()
  await run(() => game.other === 'rigged')
  expect(game.landed).toBeNull()
  game.again()
  await run(() => game.landed === 'MARIA')
  expect(asked).toHaveBeenCalledTimes(1)
  game.again()
  await run(() => game.other === 'rigged')
  game.throwName('ZOE')
  await run(() => game.landed === 'ZOE')
  expect(asked.mock.calls[1][0].blocks).toEqual(start)
})

test('a name typed during a rewind is thrown right after it', async () => {
  const { game, run } = setup()
  game.throwName('MARIA')
  await run(() => game.landed === 'MARIA')
  game.again()
  game.tick(200)
  game.throwName('ZOE')
  await run(() => game.landed === 'ZOE')
})

test('nothing jumps: every picture follows from the one before', async () => {
  const { game, run } = setup()
  const where = () => {
    const { blocks } = game.picture()
    if (blocks.is === 'lying') return blocks.list.map((b) => b.x)
    const { take, frame } = blocks
    return take.result.info.map((_, i) => take.result.frames[(i * FRAMES + Math.floor(frame)) * STRIDE])
  }
  const still = where()
  game.throwName('MARIA')
  expect(where()).toEqual(still)
  await run(() => game.picture().blocks.is === 'moving')
  expect(where()).toEqual(still)
  await run(() => game.landed === 'MARIA')
  const landed = where()
  game.throwName('ZOE')
  expect(where()).toEqual(landed)
  expect(HIT).toBe(48)
})

test('if the physics fails, the table stays as it was and the page hears about it', async () => {
  const { game, run } = setup(async () => {
    throw new Error('no')
  })
  const problem = vi.fn()
  game.onproblem = problem
  game.throwName('MARIA')
  await run(() => problem.mock.calls.length > 0)
  expect(game.busy).toBe(false)
  expect(game.picture().blocks.is).toBe('lying')
})
