/** Greek or English: what the link says, then what somebody chose, then what the browser asks for. */
export type Lang = 'en' | 'el'
export const LANGS: Record<Lang, string> = { el: 'Ελληνικά', en: 'English' }

const KEY = 'rigged-lang'

export function preferred(): Lang {
  try {
    const chosen = localStorage.getItem(KEY)
    if (chosen === 'el' || chosen === 'en') return chosen
  } catch {
    // No storage in some private windows. Then the browser decides.
  }
  return navigator.language.toLowerCase().startsWith('el') ? 'el' : 'en'
}

export function remember(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // Then it lasts until the page is closed.
  }
}
