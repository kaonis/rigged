import { expect, test, vi } from 'vitest'
import { FRAMES, HIT, STRIDE, times, type Block, type Request, type Throw } from '../src/engine/rust.ts'
import { layout } from '../src/letters.ts'
import * as ball from '../src/stage/ball.ts'
import { Game } from '../src/stage/game.ts'
import type { Saved } from '../src/stage/saved.ts'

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
  const letters = (name: string) => ({ spots: [...name].map((c, i): [number, number] => [i * 4 - 8, c.charCodeAt(0) % 9]), size: layout(name, 1.4).size })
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

/** Where every block is drawn now: place and side. */
function drawn(game: Game) {
  const { blocks } = game.picture()
  if (blocks.is === 'lying') return blocks.list.map(({ x, z, q }) => [x, z, ...q])
  const { take, frame } = blocks
  return take.result.info.map(({ turn }, i) => {
    const k = (i * FRAMES + Math.floor(frame)) * STRIDE
    const f = take.result.frames
    return [f[k], f[k + 2], ...times([f[k + 3], f[k + 4], f[k + 5], f[k + 6]], turn)]
  })
}
const near = (a: number[][], b: number[][]) => {
  expect(a.length).toBe(b.length)
  a.forEach((block, i) => block.forEach((v, j) => expect(Math.abs(v - b[i][j])).toBeLessThan(1e-6)))
}

function saved(name: string, before: Block[], kind: Saved['kind'] = 'rigged'): Saved {
  const size = { w: 48, z: 24 }
  const result = slide({ blocks: before, spots: kind === 'rigged' ? before.map((_, i): [number, number] => [i * 3, 1]) : [], sides: [], hit: { x: 0, z: 0 }, view: [], seed: 1 }, kind === 'rigged' ? 'hop' : 'free')
  return { name, before, from: size, to: size, hit: { x: 0, z: 0 }, kind, result }
}
const lying: Block[] = [-6, 0, 6].map((x) => ({ x, z: 2, q: [0, 0, 0, 1] }))

test('a saved throw starts from its own blocks and asks for nothing', async () => {
  const letters = vi.fn()
  const plan = vi.fn()
  const honest = vi.fn()
  const opening = saved('HARRY KAONIS', lying)
  const game = new Game({ letters, plan, honest, view: () => [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], random: () => 0.4 }, opening)
  near(drawn(game), lying.map(({ x, z, q }) => [x, z, ...q]))
  game.play(opening)
  for (let i = 0; i < 2000 && !game.landed; i++) game.tick(16)
  expect(game.landed).toBe('HARRY KAONIS')
  const fall = saved('', lying.map((b, i) => ({ ...b, x: i * 3, z: 1 })), 'honest')
  const before = drawn(game)
  game.fall(fall)
  near(drawn(game), before)
  for (let i = 0; i < 2000 && !game.fallen; i++) game.tick(16)
  expect(game.fallen).toBe(true)
  for (const never of [letters, plan, honest]) expect(never).not.toHaveBeenCalled()
})

async function fallen(name = 'MARIA') {
  const it = setup()
  it.game.throwName(name)
  await it.run(() => it.game.landed === name)
  const stood = drawn(it.game)
  it.game.fall()
  await it.run(() => it.game.picture().blocks.is === 'moving')
  return { ...it, stood }
}

test('a name falls from exactly where it stands', async () => {
  const { game, run, stood } = await fallen()
  near(drawn(game), stood)
  expect(game.fallen).toBe(false)
  await run(() => game.fallen)
  expect(game.landed).toBeNull()
})

test('rising brings the name back, and it can be held again', async () => {
  const { game, run, stood } = await fallen()
  await run(() => game.fallen)
  const landed = vi.fn()
  game.onland = landed
  game.rise()
  expect(game.fallen).toBe(false)
  await run(() => game.landed === 'MARIA')
  near(drawn(game), stood)
  expect(landed).not.toHaveBeenCalled()
  expect(game.hold()).toBe(true)
  game.scrub(0.2)
  game.release()
  await run(() => game.landed === 'MARIA')
})

test('rising during the fall waits for its end, and falling during a throw waits for the landing', async () => {
  const { game, run } = await fallen()
  game.rise()
  game.tick(16)
  expect(game.picture().shake).toBe(0)
  expect(game.busy).toBe(true)
  await run(() => game.landed === 'MARIA')
  game.throwName('ZOE')
  game.fall()
  expect(game.fallen).toBe(false)
  await run(() => game.fallen)
  game.rise()
  await run(() => game.landed === 'ZOE')
})

test('a fall that is taken back before it began never happens', async () => {
  const { game, run } = setup()
  game.throwName('MARIA')
  game.fall()
  game.rise()
  await run(() => game.landed === 'MARIA')
  game.tick(16)
  expect(game.landed).toBe('MARIA')
})

test('a fall can be held and let go, and still be taken back', async () => {
  const { game, run } = await fallen()
  await run(() => game.fallen)
  expect(game.hold()).toBe(true)
  game.scrub(0.5)
  game.release()
  await run(() => game.fallen)
  game.rise()
  await run(() => game.landed === 'MARIA')
})

test('a new name after a fall rewinds first, and is thrown at the name that stood there', async () => {
  const { game, asked, run, stood } = await fallen()
  await run(() => game.fallen)
  game.throwName('ANNA')
  expect(asked).toHaveBeenCalledTimes(1)
  await run(() => game.landed === 'ANNA')
  near(asked.mock.calls[1][0].blocks.map(({ x, z, q }) => [x, z, ...q]), stood)
  expect(game.fallen).toBe(false)
})

test('if a fall cannot be worked out, the name keeps standing', async () => {
  const letters = (name: string) => ({ spots: [...name].map((_, i): [number, number] => [i * 4 - 8, 1]), size: { w: 48, z: 24 } })
  const game = new Game({ letters, view: () => [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], plan: async (r) => slide(r), honest: () => Promise.reject(new Error('no')), random: () => 0.4 }, 'HELLO')
  const problem = vi.fn()
  game.onproblem = problem
  game.throwName('MARIA')
  for (let i = 0; i < 2000 && !game.landed; i++) {
    game.tick(16)
    await Promise.resolve()
  }
  game.fall()
  await vi.waitFor(() => expect(problem).toHaveBeenCalled())
  expect(game.landed).toBe('MARIA')
})

test('a fall asked for while a name waits its turn is for that name', async () => {
  const { game, run } = await fallen()
  game.throwName('ZOE')
  game.fall()
  expect(game.next).toBe('ZOE')
  await run(() => game.fallen && !game.next && !game.busy)
  game.rise()
  await run(() => game.landed === 'ZOE')
})

test.each([
  ['HAPPY NEW YEAR', 'A', 34, 0],
  ['A', 'HAPPY NEW YEAR', 34, 0],
  ['HAPPY NEW YEAR', 'A', -49, -30],
  ['A', 'HAPPY NEW YEAR', -49, 30],
] as const)('the final ring for %s → %s at (%d, %d) is the planner hit', (before, name, x, z) => {
  const { game, asked } = setup()
  game.restart(before)
  game.aimAt({ x, z })
  const original = game.target
  const to = layout(name, 1.4).size
  game.preview(to)
  const ring = game.target!
  expect(ring).not.toEqual(original)
  expect(Math.abs(ring.x)).toBeLessThanOrEqual(to.w / 2 + 1)
  expect(Math.abs(ring.z)).toBeLessThanOrEqual(to.z / 2 + 3)
  game.throwName(name)
  expect(asked.mock.calls[0][0].hit).toBe(ring)
  expect(game.picture().hit).toBe(ring)
})

test('status, draws and launch share one solve until the aim, bounds or view change', () => {
  using solve = vi.spyOn(ball, 'gapNear')
  const { game, asked } = setup()
  game.onchange = () => void game.target
  game.aimAt({ x: -8, z: 0 })
  for (let i = 0; i < 60; i++) expect(game.target).toBe(solve.mock.results[0].value)
  game.aimAt({ x: -8, z: 0 })
  expect(solve).toHaveBeenCalledTimes(1)
  game.aimAt({ x: 4, z: 2 })
  expect(solve).toHaveBeenCalledTimes(2)
  game.preview(layout('HAPPY NEW YEAR', 1.4).size)
  const ring = game.target
  expect(solve).toHaveBeenCalledTimes(3)
  game.resized()
  expect(game.target).toEqual(ring)
  expect(solve).toHaveBeenCalledTimes(4)
  game.throwName('HAPPY NEW YEAR')
  expect(asked.mock.calls[0][0].hit).toEqual(ring)
  expect(solve).toHaveBeenCalledTimes(4)
})

test('an occupied aim keeps the nearest half-unit gap and tie order, including a crowded fallback', () => {
  const p = { x: 0, z: 0 }
  const blocks: Block[] = [{ ...p, q: [0, 0, 0, 1] }]
  const hit = ball.gapNear(p, blocks, { w: 48, z: 24 })
  expect(hit).toEqual({ x: -3, z: -1 })
  expect(Math.hypot(hit.x, hit.z)).toBeGreaterThanOrEqual(3.1)
  expect(ball.gapNear({ x: 3.125, z: 0 }, blocks, { w: 48, z: 24 })).toEqual({ x: 3.125, z: 0 })
  const crowded = [-4, 0, 4].flatMap((x) => [-4, 0, 4].map((z) => ({ x, z, q: blocks[0].q })))
  expect(ball.gapNear(p, crowded, { w: 6, z: 2 })).toEqual({ x: -2, z: -2 })
})
