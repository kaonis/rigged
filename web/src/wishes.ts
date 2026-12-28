/** The New Year greeting in two languages: what the blocks say, what the page says, and the text to send along. */
import type { Lang } from './lang.ts'
import { pack, unpack } from './message.ts'
import { readName } from './name.ts'

/** `close` is for family and friends: with a heart, and in Greek with "εσύ". `work` is for business contacts. */
export type Card = { name: string; from: string; tone: 'close' | 'work' }

export const PAGES: Record<Lang, string> = { en: '2027', el: 'kalixronia' }
export const BALL = { en: 'crystal', el: 'pomegranate' } as const
/** With the heart and a space, the name still fits. */
export const LONGEST_NAME = 16
const tidy = (text: string, most: number) => [...text.replace(/\s+/g, ' ').trim()].slice(0, most).join('')

/** The greeting in this language, without a card. */
export function pageIn(lang: Lang, here: string): string {
  const page = new URL(here)
  // Plain web servers need the .html, Cloudflare doesn't.
  return new URL(PAGES[lang] + (page.pathname.endsWith('.html') ? '.html' : ''), page).href
}

/** The names are after the #, so they never reach a server. */
export function cardLink(card: Card, lang: Lang, here: string): string {
  return pageIn(lang, here) + '#=' + pack(JSON.stringify([card.tone === 'work' ? 1 : 0, tidy(card.name, LONGEST_NAME), tidy(card.from, 40)]))
}

/** `null` if there is no card in the link, or a broken one: the page then shows the greeting without a name. */
export function cardFrom(hash: string): Card | null {
  try {
    const [work, name, from] = JSON.parse(unpack(hash.replace(/^#=/, '')))
    if (typeof name !== 'string' || typeof from !== 'string') return null
    return { name: readName(name).ok ? tidy(name, LONGEST_NAME) : '', from: tidy(from, 40), tone: work ? 'work' : 'close' }
  } catch {
    return null
  }
}

/** What each smash turns the blocks into. */
export function stepsOf(card: Card | null, lang: Lang): string[] {
  const steps = ['2027', lang === 'el' ? 'ΚΑΛΗ ΧΡΟΝΙΑ' : 'HAPPY NEW YEAR']
  const read = card?.name ? readName(card.name + (card.tone === 'close' ? ' ♥' : '')) : null
  return read?.ok ? [...steps, read.name] : steps
}

export const SAY = {
  en: {
    title: 'Happy New Year 2027',
    from: (who: string) => `From ${who}.`,
    open: () => 'Goodbye, 2026. Tap anywhere to smash it.',
    smash: () => ['Smash 2026', 'Smash again', 'One last smash'],
    more: () => ['Hello, 2027. There’s more.', 'One more, and it’s for you.'],
    end: (work: boolean) => (work ? 'I hope everything falls into place for you in 2027.' : 'Hope 2027 falls into place just like that.'),
    ours: { last: 'One more, from us.', end: 'We hope everything falls into place for you in 2027.' },
    example: (name: string) => `Example card. ${name} is an invented company.`,
    order: 'Want one in your company’s colours?',
    again: 'Play again',
    send: () => 'Send one to someone',
    sound: 'Sound',
    loading: 'Getting the blocks ready…',
    broken: () => 'The blocks didn’t load. Check your connection, then reload the page.',
    blind: () => 'This browser couldn’t start 3D graphics. Try another browser.',
    make: () => 'Send a greeting',
    close: 'Close',
    language: 'Language',
    who: 'Their name',
    whoHint: () => 'Up to 16 letters.',
    odd: 'The blocks can spell Latin and Greek letters, numbers and _ . - \'',
    me: 'From',
    tone: 'This is for',
    tones: { close: 'Someone close', work: 'A business contact' },
    text: 'Message to send',
    copy: 'Copy message',
    copied: 'Copied',
    uncopied: () => 'Copying isn’t allowed here. Select the text instead.',
    share: 'Share',
    look: () => 'See it first',
    private: 'The names are only in the link. They aren’t sent to any server.',
  },
  el: {
    title: 'Καλή χρονιά 2027',
    from: (who: string) => `Από: ${who}.`,
    open: (work: boolean) => (work ? 'Αντίο, 2026. Πατήστε όπου θέλετε για να το σπάσετε.' : 'Αντίο, 2026. Πάτα όπου θέλεις για να το σπάσεις.'),
    smash: (work: boolean) => [work ? 'Σπάστε το 2026' : 'Σπάσε το 2026', 'Κι άλλο!', 'Ένα τελευταίο'],
    more: (work: boolean) => ['Καλώς το 2027! Έχει κι άλλο.', work ? 'Ένα ακόμα, για εσάς.' : 'Ένα ακόμα, για σένα.'],
    end: (work: boolean) => `Έτσι να ${work ? 'σας' : 'σου'} πάνε όλα το 2027!`,
    ours: { last: 'Ένα ακόμα, από εμάς.', end: 'Έτσι να σας πάνε όλα το 2027!' },
    example: (name: string) => `Κάρτα-παράδειγμα. Η ${name} είναι φανταστική εταιρεία.`,
    order: 'Θέλετε μία στα χρώματα της εταιρείας σας;',
    again: 'Ξανά',
    send: (work: boolean) => (work ? 'Στείλτε κι εσείς μια ευχή' : 'Στείλε κι εσύ μια ευχή'),
    sound: 'Ήχος',
    loading: 'Ετοιμάζονται τα τουβλάκια…',
    broken: (work: boolean) => `Τα τουβλάκια δεν φόρτωσαν. ${work ? 'Ελέγξτε τη σύνδεση και ξαναφορτώστε' : 'Έλεγξε τη σύνδεση και ξαναφόρτωσε'} τη σελίδα.`,
    blind: (work: boolean) => `Αυτός ο browser δεν μπόρεσε να δείξει 3D γραφικά. ${work ? 'Δοκιμάστε' : 'Δοκίμασε'} έναν άλλον.`,
    make: (work: boolean) => (work ? 'Στείλτε μια ευχή' : 'Στείλε μια ευχή'),
    close: 'Κλείσιμο',
    language: 'Γλώσσα',
    who: 'Όνομα',
    whoHint: (work: boolean) => `Όπως θα το ${work ? 'φωνάζατε' : 'φώναζες'}: Μαρία, Γιώργο, Δημήτρη. Μέχρι 16 γράμματα.`,
    odd: 'Τα τουβλάκια γράφουν ελληνικά, λατινικά, αριθμούς και _ . - \'',
    me: 'Από',
    tone: 'Είναι για',
    tones: { close: 'Δικό μου άνθρωπο', work: 'Επαγγελματική επαφή' },
    text: 'Μήνυμα για αποστολή',
    copy: 'Αντιγραφή μηνύματος',
    copied: 'Αντιγράφηκε',
    uncopied: (work: boolean) => `Εδώ δεν επιτρέπεται η αντιγραφή. ${work ? 'Επιλέξτε' : 'Επίλεξε'} το κείμενο.`,
    share: 'Κοινοποίηση',
    look: (work: boolean) => (work ? 'Δείτε το πρώτα' : 'Δες το πρώτα'),
    private: 'Τα ονόματα υπάρχουν μόνο μέσα στο link. Δεν φτάνουν σε κανέναν server.',
  },
}

/** The text that goes with the link. */
export function textFor({ name, tone }: Card, lang: Lang, link: string): string {
  const who = tidy(name, LONGEST_NAME)
  if (lang === 'el') {
    if (tone === 'close') return `Καλή χρονιά${who && `, ${who}`}! ❤️ Σου έφτιαξα κάτι να σπάσεις για γούρι. Βάλε ήχο:\n${link}`
    return `Καλή χρονιά${who && `, ${who}`}, με υγεία! Αντί για κάρτα, σας στέλνω το 2026 να το σπάσετε για γούρι. Καλύτερα με ήχο:\n${link}`
  }
  if (tone === 'close') return `Happy New Year${who && `, ${who}`}! ❤️ I made this for you. It’s more fun with the sound on:\n${link}`
  return `Happy New Year${who && `, ${who}`}! I made you a card you’re supposed to break. Best with the sound on:\n${link}`
}
