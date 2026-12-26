import { expect, test } from 'vitest'
import { lineOf, linkFor, MOST, wordsFrom, type Word } from '../src/message.ts'

const party: Word[] = [{ name: 'HAPPY', paint: 'rainbow' }, { name: 'ΓΕΝΕΘΛΙΑ', paint: 3 }, { name: "O'BRIEN JOSÉ", paint: 0 }]
const words = (hash: string) => {
  const r = wordsFrom(hash)
  return r?.ok ? r.words : null
}

test('one name can be read in its link, and old links still work', () => {
  expect(linkFor([party[0]])).toBe('#HAPPY')
  expect(linkFor([{ name: 'MARIA', paint: 0 }])).toBe('#MARIA~pink')
  for (const w of [...party, { name: 'A B', paint: 5 }]) expect(words(linkFor([w]))).toEqual([w])
  expect(words('#maria')).toEqual([{ name: 'MARIA', paint: 'rainbow' }])
})

test('a message survives the link without giving itself away', () => {
  const link = linkFor(party)
  expect(words(link)).toEqual(party)
  expect(decodeURIComponent(link)).not.toMatch(/HAPPY|ΓΕΝΕΘΛΙΑ|BRIEN/)
  expect(link).toMatch(/^#=[\w-]+$/)
  const longest = Array.from({ length: MOST }, (): Word => ({ name: 'Ω'.repeat(18), paint: 4 }))
  expect(words(linkFor(longest))).toEqual(longest)
})

test('a message can also be written by hand', () => {
  expect(words('#happy/birthday~yellow/')).toEqual([{ name: 'HAPPY', paint: 'rainbow' }, { name: 'BIRTHDAY', paint: 3 }])
  expect(words('#maria~purple')).toEqual([{ name: 'MARIA', paint: 'rainbow' }])
  expect(words('#' + Array(20).fill('A').join('/'))).toHaveLength(MOST)
})

test('damaged links get a reason, and empty ones are no message', () => {
  const link = linkFor(party)
  for (const bad of ['#=%%%', '#=a', '#=_____', link.slice(0, 12), '#%E0%A4%A', '#A/李']) {
    const r = wordsFrom(bad)
    expect(r && (r.ok || r.why), bad).toBeTruthy()
  }
  expect(wordsFrom('#=%%%')).toMatchObject({ ok: false })
  expect(wordsFrom('#A/李')).toMatchObject({ ok: false })
  for (const none of ['', '#', '#/', '#//']) expect(wordsFrom(none)).toBeNull()
})

test('a long message is shortened from the front', () => {
  expect(lineOf(party.slice(0, 2))).toBe('HAPPY / ΓΕΝΕΘΛΙΑ')
  expect(lineOf([...party, ...party])).toBe("… / HAPPY / ΓΕΝΕΘΛΙΑ / O'BRIEN JOSÉ")
  expect(lineOf([])).toBe('')
})
