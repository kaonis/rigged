import { expect, test } from 'vitest'
import { COMPANIES, companyIn, orderLink } from '../src/companies.ts'
import { readName } from '../src/name.ts'
import { rowsOf } from '../src/letters.ts'
import { SIDES } from '../src/paint.ts'
import { LONGEST_NAME } from '../src/wishes.ts'

test('a company is found by its word in the address, and anything else is the ordinary greeting', () => {
  expect(companyIn('?for=brikolino')).toMatchObject({ key: 'brikolino', name: 'Brikolino', example: true })
  expect(companyIn('?for=Brikolino&by=switch')!.key).toBe('brikolino')
  for (const search of ['', '?for=', '?for=nobody', '?for=constructor', '?for=__proto__', '?four=brikolino']) expect(companyIn(search)).toBe(null)
})

test('the blocks can spell every company, with a colour for each side', () => {
  for (const [key, { name, blocks, colours }] of Object.entries(COMPANIES)) {
    expect(key).toMatch(/^[a-z0-9-]+$/)
    expect(readName(blocks).ok && blocks.length <= LONGEST_NAME).toBe(true)
    expect(blocks.replaceAll(' ', '').toLowerCase()).toBe(name.replaceAll(' ', '').toLowerCase())
    expect(colours).toHaveLength(SIDES.length)
    for (const c of colours) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  }
})

test('the example breaks where its name says', () => {
  for (const most of [2, 3]) expect(rowsOf('BRIKO LINO', most)).toEqual(['BRIKO', 'LINO'])
})

test('the line for companies starts an email with a subject that survives', () => {
  for (const [lang, subject] of [['en', 'A card in our company’s colours'], ['el', 'Κάρτα στα χρώματα της εταιρείας μας']] as const) {
    const link = orderLink(lang)
    expect(link).toMatch(/^mailto:harry@kaonis\.com\?subject=[\w%.-]+$/)
    expect(decodeURIComponent(link.split('subject=')[1])).toBe(subject)
  }
})
