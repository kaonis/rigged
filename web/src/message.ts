/** One or more words, each in its own colour, and how they travel in a link. */
import { readName, textFromHash } from './name.ts'
import { SIDES, type Paint } from './paint.ts'

export type Word = { name: string; paint: Paint }
/** Words in one message. */
export const MOST = 8

/** HAPPY/BIRTHDAY~yellow/MARIA~pink. None of the names can contain a / or a ~. */
const plain = (words: Word[]) => words.map((w) => (w.paint === 'rainbow' ? w.name : `${w.name}~${SIDES[w.paint].name.toLowerCase()}`)).join('/')

/**
 * The part after # is never sent to a server. One name can be read in the link. Several are written in base64,
 * so that the link doesn't give the message away before the first smash. It hides them from a glance, no more.
 */
export function linkFor(words: Word[]): string {
  if (words.length === 1) return '#' + encodeURIComponent(plain(words))
  const bytes = new TextEncoder().encode(plain(words))
  return '#=' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export type Read = { ok: true; words: Word[] } | { ok: false; why: string }

/** `null` if the link has no words in it. */
export function wordsFrom(hash: string): Read | null {
  let text = textFromHash(hash)
  if (text === null) return null
  if (text.startsWith('=')) {
    try {
      const bytes = Uint8Array.from(atob(text.slice(1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      return { ok: false, why: 'Part of this link is missing. Ask for it again, or type a name.' }
    }
  }
  const words: Word[] = []
  for (const part of text.split('/').filter((p) => p.trim()).slice(0, MOST)) {
    const [name, colour] = part.split('~')
    const read = readName(name)
    if (!read.ok) return read
    const side = SIDES.findIndex((s) => s.name.toLowerCase() === colour)
    words.push({ name: read.name, paint: side < 0 ? 'rainbow' : side })
  }
  return words.length ? { ok: true, words } : null
}

/** The message in one short line. A long one keeps its end. */
export function lineOf(words: Word[], room = 36): string {
  const names = words.map((w) => w.name)
  let line = names.pop() ?? ''
  while (names.length) {
    const longer = `${names.at(-1)} / ${line}`
    if (longer.length > room) return `… / ${line}`
    line = longer
    names.pop()
  }
  return line
}
