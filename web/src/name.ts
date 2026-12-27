/** What can be spelled with blocks. */

export const LONGEST = 18
const FINE = /^[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u024F\u1E00-\u1EFF\u0386\u0388-\u03CE0-9 _.\-'♥★]$/u

/**
 * Greek capitals lose their accents (Δημήτρης is ΔΗΜΗΤΡΗΣ), Latin ones keep them (José is JOSÉ). Firefox doesn't
 * do this in toLocaleUpperCase('el'), so it's done here. An accent that kept two vowels apart becomes two dots:
 * Μάιος is ΜΑΪΟΣ.
 */
const capitalsOf = (text: string) =>
  text
    .normalize('NFD')
    .replace(/([αεηιουω])\u0301([ιυ])(?![\u0301\u0308])/giu, '$1$2\u0308')
    .replace(/([αεηιουω]\u0308?)\u0301/giu, '$1')
    .normalize('NFC')
    .toUpperCase()

/** People type hearts and stars as emoji. */
const signsOf = (text: string) => text.replace(/[❤♡🩷🧡💛💚💙🩵💜🖤🤍🤎💖💗💓💕💞💘💝]\uFE0F?|♥\uFE0F/gu, '♥').replace(/[⭐☆🌟]\uFE0F?|★\uFE0F/gu, '★')

/** `why` is in English. With `is` and `letter` it can be said in another language. */
export type Refusal = { ok: false; why: string; is: 'empty' | 'letter' | 'capital' | 'cut'; letter?: string }
export type Name = { ok: true; name: string } | Refusal

export function readName(text: string): Name {
  const tidy = signsOf(text).normalize('NFC').replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim()
  if (!tidy) return { ok: false, is: 'empty', why: 'Type a name first.' }
  const letters = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(tidy)].map((s) => s.segment)
  const odd = letters.find((l) => !FINE.test(l))
  if (odd) return { ok: false, is: 'letter', letter: odd, why: `The blocks can't spell “${odd}” yet. Latin and Greek letters, numbers, ♥ ★ and _ . - ' work.` }
  // Some letters become multiple characters in capitals, e.g. ǰ becomes J and a combining caron.
  // The drawing and shared links both need each character to stand on its own.
  const unsupported = letters.find((l) => [...capitalsOf(l)].some((c) => !FINE.test(c)))
  if (unsupported) return { ok: false, is: 'capital', letter: unsupported, why: `The blocks can't spell “${unsupported}” in capitals. Try another letter.` }
  const capitals = capitalsOf(tidy)
  return { ok: true, name: [...capitals].slice(0, LONGEST).join('').trim() }
}

export function textFromHash(hash: string): string | null {
  const raw = hash.replace(/^#/, '')
  if (!raw) return null
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw // a broken % code: let readName say what it can't spell
  }
}
