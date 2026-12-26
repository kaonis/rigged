import { expect, test } from 'vitest'
import { readName, textFromHash } from '../src/name.ts'
import { rowsOf } from '../src/letters.ts'

const name = (t: string) => {
  const r = readName(t)
  return r.ok ? r.name : null
}

test('names become capitals, by the rules of their language', () => {
  expect(name('José')).toBe('JOSÉ')
  expect(name('Δημήτρης')).toBe('ΔΗΜΗΤΡΗΣ')
  expect(name('  maria   elena ')).toBe('MARIA ELENA')
  expect(name('O’Brien')).toBe("O'BRIEN")
  expect(name('nikos_gr.99-x')).toBe('NIKOS_GR.99-X')
})

test('Greek capitals are the same in every browser', () => {
  // Node follows the Greek rules in toLocaleUpperCase, Firefox doesn't.
  for (const n of ['Μαρία', 'Μάιος', 'Καΐρης', 'Νεράιδα', 'Χαΐνης', 'Εύη', 'Ταΰγετος', 'Ωραιοζήλη', 'Άννα', 'Ίρις', 'Αϊσέ', 'Γιώργος', 'Zoé', 'ΜΑΡΊΑ'])
    expect(name(n)).toBe(n.toLocaleUpperCase('el').normalize('NFC'))
})

test('what cannot be spelled gets a reason that names it', () => {
  for (const odd of ['李', '👩‍👩‍👧', 'Ж', '<']) {
    const r = readName('ab' + odd)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.why).toContain(odd)
  }
  expect(readName('   ').ok).toBe(false)
})

test('long names are cut to 18, also when capitals make them longer', () => {
  expect(name('abcdefghijklmnopqrs')).toBe('ABCDEFGHIJKLMNOPQR')
  expect(name('ß'.repeat(18))).toBe('S'.repeat(18))
})

test('a broken link does not crash', () => {
  expect(textFromHash('')).toBeNull()
  expect(readName(textFromHash('#%E0%A4%A')!).ok).toBe(false)
})

test('rows break at spaces, and inside a word only if it is long', () => {
  expect(rowsOf('DEMETRI', 2)).toEqual(['DEMETRI'])
  expect(rowsOf('LI NA', 3)).toEqual(['LI NA'])
  expect(rowsOf('MARIA ELENA', 2)).toEqual(['MARIA', 'ELENA'])
  expect(rowsOf('ALEXANDRA', 2)).toHaveLength(2)
  expect(rowsOf('NIKOS_GR99', 2)).toEqual(['NIKOS_', 'GR99'])
  expect(rowsOf('ANNA MARIA LOUISA', 3)).toEqual(['ANNA', 'MARIA', 'LOUISA'])
  expect(rowsOf('KONSTANTINOUPOLITI', 3)).toHaveLength(3)
  for (const n of ['A              B', '-_-_-_-_-_-_-_-_-_']) expect(rowsOf(n, 3).every(Boolean)).toBe(true)
})
