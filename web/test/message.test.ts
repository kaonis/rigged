import { expect, test } from 'vitest'
import { readName } from '../src/name.ts'
import { TALK } from '../src/talk.ts'
import { EMPTY, hearted, langOf, linkFor, MOST, wordsFrom, wordsOf, type Word } from '../src/message.ts'

const party: Word[] = [{ name: 'HAPPY', paint: 'rainbow' }, { name: 'ΓΕΝΕΘΛΙΑ', paint: 3 }, { name: "O'BRIEN JOSÉ", paint: 0 }]
const words = (hash: string) => {
  const r = wordsFrom(hash)
  return r?.ok ? r.words : null
}

test('one name can be read in its link, and old links still work', () => {
  expect(linkFor([party[0]], 'wood')).toBe('#HAPPY')
  expect(linkFor([{ name: 'MARIA', paint: 0 }], 'wood')).toBe('#MARIA~pink')
  for (const w of [...party, { name: 'A B', paint: 5 }]) expect(words(linkFor([w], 'wood'))).toEqual([w])
  expect(words('#maria')).toEqual([{ name: 'MARIA', paint: 'rainbow' }])
})

test('a message survives the link without giving itself away', () => {
  const link = linkFor(party, 'wood')
  expect(words(link)).toEqual(party)
  expect(decodeURIComponent(link)).not.toMatch(/HAPPY|ΓΕΝΕΘΛΙΑ|BRIEN/)
  expect(link).toMatch(/^#=[\w-]+$/)
  const longest = Array.from({ length: MOST }, (): Word => ({ name: 'Ω'.repeat(18), paint: 4 }))
  expect(words(linkFor(longest, 'wood'))).toEqual(longest)
})

test('a message can also be written by hand', () => {
  expect(words('#happy/birthday~yellow/')).toEqual([{ name: 'HAPPY', paint: 'rainbow' }, { name: 'BIRTHDAY', paint: 3 }])
  expect(words('#maria~purple')).toEqual([{ name: 'MARIA', paint: 'rainbow' }])
  expect(words('#' + Array(20).fill('A').join('/'))).toHaveLength(MOST)
})

test('damaged links get a reason, and empty ones are no message', () => {
  const link = linkFor(party, 'wood')
  for (const bad of ['#=%%%', '#=a', '#=_____', link.slice(0, 12), '#%E0%A4%A', '#A/李']) {
    const r = wordsFrom(bad)
    expect(r && (r.ok || r.why), bad).toBeTruthy()
  }
  expect(wordsFrom('#=%%%')).toMatchObject({ ok: false })
  expect(wordsFrom('#A/李')).toMatchObject({ ok: false })
  for (const none of ['', '#', '#/', '#//']) expect(wordsFrom(none)).toBeNull()
})

test('empty lines are left out, and a line that cannot be spelled is named', () => {
  const line = (name: string): Word => ({ name, paint: 2 })
  expect(wordsOf({ lines: [line(' Χρόνια πολλά '), EMPTY, line('Zoe ❤️')] })).toEqual({ words: [line('ΧΡΟΝΙΑ ΠΟΛΛΑ'), line('ZOE ♥')], odd: [] })
  expect(wordsOf({ lines: [line('Zoe'), EMPTY, line('你好')] }).odd).toEqual([2])
  expect(wordsOf({ lines: [EMPTY, line('  ')] })).toEqual({ words: [], odd: [] })
})

test('a heart goes on and off again', () => {
  expect(hearted('Μόμα')).toBe('Μόμα ♥')
  for (const name of ['Μόμα ♥', 'Μόμα ❤️', 'Μόμα❤ ']) expect(hearted(name)).toBe('Μόμα')
})

test('a link carries its language, but only if the words would say otherwise', () => {
  const maria = [{ name: 'MARIA', paint: 'rainbow' as const }]
  expect(linkFor(maria, 'wood', 'en')).toBe('#MARIA')
  expect(linkFor(maria, 'wood', 'el')).toBe('#MARIA~el')
  for (const list of [maria, party, [{ name: 'ΜΑΡΙΑ', paint: 2 }, party[0]], [{ name: '2027', paint: 1 }]])
    for (const lang of ['el', 'en'] as const) expect(wordsFrom(linkFor(list, 'glass', lang))).toEqual({ ok: true, words: list, material: 'glass', lang })
})

test('everything can be said in both languages', () => {
  expect(Object.keys(TALK.el)).toEqual(Object.keys(TALK.en))
  for (const text of ['', '李', 'ǰ']) {
    const read = readName(text)
    if (!read.ok) expect(TALK.el.refuse(read)).toMatch(/[α-ω]/)
  }
})

test('a message is answered in the language most of it is in', () => {
  const lang = (...names: string[]) => langOf(names.map((name) => ({ name, paint: 0 })))
  expect(lang('ΧΡΟΝΙΑ ΠΟΛΛΑ', 'ΜΟΜΑ ♥')).toBe('el')
  expect(lang('HAPPY', 'BIRTHDAY', 'ΜΑΡΙΑ')).toBe('en')
  expect(lang('2027', '♥')).toBe('en')
})

test('the material is in the link, and old links are wood', () => {
  const material = (hash: string) => {
    const r = wordsFrom(hash)
    return r?.ok ? r.material : null
  }
  expect(linkFor([party[0]], 'glass')).toBe('#HAPPY~glass')
  expect(linkFor([{ name: 'MARIA', paint: 0 }], 'glass')).toBe('#MARIA~pink~glass')
  for (const list of [[party[0]], [party[1]], party]) {
    expect(wordsFrom(linkFor(list, 'glass'))).toEqual({ ok: true, words: list, material: 'glass', lang: langOf(list) })
    expect(wordsFrom(linkFor(list, 'wood'))).toEqual({ ok: true, words: list, material: 'wood', lang: langOf(list) })
  }
  expect(material('#MARIA')).toBe('wood')
  expect(material('#=SEFQUFkvQklSVEhEQVkvzpzOkc6hzpnOkX55ZWxsb3c')).toBe('wood')
  expect(material('#MARIA~marble')).toBe('wood')
})

test('every accepted letter survives single and multi-word links in capitals', () => {
  expect(readName('ǰ')).toMatchObject({ ok: false, why: expect.stringContaining('ǰ') })
  const check = (text: string) => {
    const read = readName(text)
    if (!read.ok) return
    const word: Word = { name: read.name, paint: 2 }
    for (const list of [[word], [party[0], word]]) expect(words(linkFor(list, 'glass')), text).toEqual(list)
  }
  for (const [first, last] of [[0x20, 0x24f], [0x380, 0x3ff], [0x1e00, 0x1eff]]) {
    for (let i = first; i <= last; i++) check(String.fromCodePoint(i))
  }
  for (const text of ['A B', 'Μάιος', 'Zoe ❤️', '⭐ Leo 🌟', 'ß'.repeat(18), 'José']) check(text)
})
