/** What can be spelled with blocks, and how a name travels in a link. */

export const LONGEST = 18
const FINE = /^[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF\u0386\u0388-\u03CE0-9 _.\-']$/u

export type Name = { ok: true; name: string } | { ok: false; why: string }

export function readName(text: string): Name {
  const tidy = text.normalize('NFC').replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim()
  if (!tidy) return { ok: false, why: 'Type a name first.' }
  const letters = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(tidy)].map((s) => s.segment)
  const odd = letters.find((l) => !FINE.test(l))
  if (odd) return { ok: false, why: `The blocks can't spell “${odd}” yet. Latin and Greek letters, numbers and _ . - ' work.` }
  // Greek rules: capitals lose their accents (Δημήτρης is ΔΗΜΗΤΡΗΣ), Latin ones keep them (José is JOSÉ).
  const capitals = letters.join('').toLocaleUpperCase('el').normalize('NFC')
  return { ok: true, name: [...capitals].slice(0, LONGEST).join('').trim() }
}

/** The part after # is never sent to a server. */
export const hashFor = (name: string) => '#' + encodeURIComponent(name)

export function textFromHash(hash: string): string | null {
  const raw = hash.replace(/^#/, '')
  if (!raw) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw // a broken % code: let readName say what it can't spell
  }
}
