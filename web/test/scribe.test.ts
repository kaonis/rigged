import { expect, test, vi } from 'vitest'
import type { Asked } from '../src/scribe.ts'

vi.mock('../src/letters.ts', () => ({
  sketch: (name: string) => ({ picture: { ink: new Uint8Array(1), w: 1, h: 1 }, size: { w: 1, z: 1 }, name }),
  finish: (s: { name: string }) => ({ spots: [], size: { w: 1, z: 1 }, from: `page:${s.name}` }),
}))
const { Scribe } = await import('../src/scribe.ts')

function fake() {
  const sent: Asked[] = []
  const w = { postMessage: (a: Asked) => sent.push(a), terminate() {}, onmessage: null, onerror: null } as unknown as Worker & { onmessage: Function; onerror: Function }
  const answer = () => w.onmessage({ data: { key: sent.at(-1)!.key, letters: { spots: [], size: { w: 1, z: 1 }, from: 'helper' } } } as MessageEvent)
  return { w, sent, answer }
}

test('while typing, only the newest waiting name is worked out', () => {
  const { w, sent, answer } = fake()
  const s = new Scribe(w)
  for (const n of ['M', 'MA', 'MAR', 'MARI']) s.typed(n, 1.6)
  expect(sent.map((a) => a.key)).toEqual(['M/false'])
  answer()
  expect(sent.map((a) => a.key)).toEqual(['M/false', 'MARI/false'])
})

test('a throw waits for the helper and then uses its answer', async () => {
  const { w, sent, answer } = fake()
  const s = new Scribe(w)
  const ready = s.prepare('ZOE', 0.5)
  void s.prepare('ZOE', 0.5)
  expect(sent).toHaveLength(1)
  answer()
  await ready
  expect(s.letters('ZOE', 0.5)).toHaveProperty('from', 'helper')
})

test('if the helper breaks, nothing hangs and the page does the work', async () => {
  const { w } = fake()
  const s = new Scribe(w)
  const ready = s.prepare('ZOE', 0.5)
  w.onerror({} as ErrorEvent)
  await ready
  expect(s.letters('ZOE', 0.5)).toHaveProperty('from', 'page:ZOE')
})
