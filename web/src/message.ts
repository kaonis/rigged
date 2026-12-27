/** One or more words, each in its own colour, and how they travel in a link. */
import { MATERIALS, type Material } from './material.ts'
import { readName, textFromHash } from './name.ts'
import { SIDES, type Paint } from './paint.ts'

export type Word = { name: string; paint: Paint }
/** Words in one message. */
export const MOST = 8

/** HAPPY~glass/BIRTHDAY~yellow/MARIA~pink. The material is with the first word and counts for all. None of the names can contain a / or a ~. */
function plain(words: Word[], material: Material): string {
  const parts = words.map((w) => (w.paint === 'rainbow' ? w.name : `${w.name}~${SIDES[w.paint].name.toLowerCase()}`))
  if (material !== 'wood') parts[0] += `~${material}`
  return parts.join('/')
}

/** Text as base64 that can stand in a link. */
export const pack = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
/** Throws if it is not complete. */
export const unpack = (code: string) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))

/**
 * The part after # is never sent to a server. One name can be read in the link. Several are written in base64,
 * so that the link doesn't give the message away before the first smash. It hides them from a glance, no more.
 */
export function linkFor(words: Word[], material: Material): string {
  if (words.length === 1) return '#' + encodeURIComponent(plain(words, material))
  return '#=' + pack(plain(words, material))
}

export type Read = { ok: true; words: Word[]; material: Material } | { ok: false; why: string }

/** `null` if the link has no words in it. */
export function wordsFrom(hash: string): Read | null {
  let text = textFromHash(hash)
  if (text === null) return null
  if (text.startsWith('=')) {
    try {
      text = unpack(text.slice(1))
    } catch {
      return { ok: false, why: 'Part of this link is missing. Ask for it again, or type a name.' }
    }
  }
  const words: Word[] = []
  let material: Material = 'wood'
  for (const part of text.split('/').filter((p) => p.trim()).slice(0, MOST)) {
    const [name, ...marks] = part.split('~')
    const read = readName(name)
    if (!read.ok) return read
    const side = SIDES.findIndex((s) => marks.includes(s.name.toLowerCase()))
    material = MATERIALS.find((m) => m !== 'wood' && marks.includes(m)) ?? material
    words.push({ name: read.name, paint: side < 0 ? 'rainbow' : side })
  }
  return words.length ? { ok: true, words, material } : null
}

/** A message while it is being written: a line for each smash. */
export type Draft = { lines: Word[]; material: Material }
export const EMPTY: Word = { name: '', paint: 'rainbow' }

/** Empty lines don't count. `odd` has the numbers of the lines that can't be spelled. */
export function wordsOf({ lines }: Draft): { words: Word[]; odd: number[] } {
  const words: Word[] = []
  const odd: number[] = []
  lines.forEach(({ name, paint }, i) => {
    if (!name.trim()) return
    const read = readName(name)
    if (read.ok) words.push({ name: read.name, paint })
    else odd.push(i)
  })
  return { words, odd }
}

/** Puts a heart after a line, or takes it away. */
export function hearted(name: string): string {
  const bare = name.replace(/\s*(♥|❤️?)\s*$/u, '')
  return bare === name ? `${name.trim()} ♥`.trim() : bare
}
