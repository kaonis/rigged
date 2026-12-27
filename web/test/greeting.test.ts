import { expect, test } from 'vitest'
import { HIT } from '../src/engine/rust.ts'
import { linkFor, wordsFrom } from '../src/message.ts'
import { readName } from '../src/name.ts'
import { sidesFor } from '../src/paint.ts'
import { dip, pace } from '../src/stage/pace.ts'
import { cardFrom, cardLink, stepsOf, textFor, type Card } from '../src/wishes.ts'

const maria: Card = { name: 'Μαρία', from: 'Χάρης', tone: 'close' }
const hash = (link: string) => new URL(link).hash

test('a card survives its link, which gives no name away', () => {
  const link = cardLink(maria, 'el', 'https://rigged.kaonis.com/2027')
  expect(link).toMatch(/^https:\/\/rigged\.kaonis\.com\/kalixronia#=[\w-]+$/)
  expect(cardFrom(hash(link))).toEqual(maria)
  expect(cardLink(maria, 'en', 'http://127.0.0.1:8794/kalixronia.html')).toContain('/2027.html#=')
})

test('broken and odd links end in a greeting without a name', () => {
  for (const h of ['', '#', '#send', '#=', '#=abc', '#=bnVsbA', '#=WzFd']) expect(cardFrom(h)).toBe(null)
  expect(cardFrom(hash(cardLink({ ...maria, name: '你好' }, 'el', 'https://a.b/2027')))!.name).toBe('')
  expect(stepsOf(null, 'en')).toEqual(['2027', 'HAPPY NEW YEAR'])
})

test('somebody close gets a heart, and the longest name still has room for it', () => {
  expect(stepsOf(maria, 'el')).toEqual(['2027', 'ΚΑΛΗ ΧΡΟΝΙΑ', 'ΜΑΡΙΑ ♥'])
  expect(stepsOf({ ...maria, tone: 'work' }, 'el').at(-1)).toBe('ΜΑΡΙΑ')
  expect(stepsOf({ ...maria, name: 'Maximiliane-Rose' }, 'en').at(-1)).toBe('MAXIMILIANE-ROSE ♥')
})

test('the text to send reads well with and without a name', () => {
  for (const lang of ['en', 'el'] as const)
    for (const tone of ['close', 'work'] as const) {
      expect(textFor({ ...maria, tone }, lang, 'LINK')).toMatch(/Μαρία[^]*\nLINK$/)
      expect(textFor({ ...maria, tone, name: ' ' }, lang, 'LINK')).not.toMatch(/ [!,.]|undefined|—/)
    }
})

test('hearts and stars can be typed as emoji and sent', () => {
  for (const text of ['Zoe ❤️', 'Zoe 💙', 'Zoe ♥', 'Zoe ♥️']) expect(readName(text)).toEqual({ ok: true, name: 'ZOE ♥' })
  expect(readName('⭐ Leo 🌟')).toEqual({ ok: true, name: '★ LEO ★' })
  const words = [{ name: 'ZOE ♥', paint: 'rainbow' as const }]
  expect(wordsFrom(linkFor(words, 'glass'))).toEqual({ ok: true, words, material: 'glass', lang: 'en' })
})

test('a heart stays red in a rainbow, and takes the colour that was picked otherwise', () => {
  const spots: [number, number][] = [[0, 0], [10, 0], [50, 0]]
  expect(sidesFor('rainbow', spots, [null, null, 1])).toEqual([0, 5, 1])
  expect(sidesFor(3, spots, [null, null, 1])).toEqual([3, 3, 3])
})

test('slow motion comes only after the hit, never stops time, and is over soon', () => {
  for (const drama of [0, 0.4, 1]) {
    let extra = 0
    for (let f = 0; f < 300; f++) {
      expect(pace(f, drama)).toBeGreaterThan(0.2)
      if (f <= HIT || f > HIT + 32) expect(pace(f, drama)).toBe(1)
      extra += (1 / pace(f, drama) - 1) / 60
      if (f <= HIT || f > HIT + 78 || !drama) expect(dip(f, drama)).toBe(0)
    }
    expect(extra).toBeLessThan([0.001, 0.5, 1.5][[0, 0.4, 1].indexOf(drama)])
  }
})
