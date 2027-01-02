import { describe, expect, it, vi } from 'vitest'
import { arrival, by, deviceOf, insideOf, openedWith, Tally, watchStays, withoutLabels, type Opened } from '../src/count.ts'
import { linkFor } from '../src/message.ts'
import { readName } from '../src/name.ts'
import { cardLink } from '../src/wishes.ts'

const HOST = 'rigged.kaonis.com'
const words = (...names: string[]) => names.map((n) => ({ name: (readName(n) as { name: string }).name, paint: 'rainbow' as const }))
const card = (tone: 'close' | 'work') => new URL(cardLink({ name: 'Μαρία', from: 'Harry', tone }, 'el', `https://${HOST}/`)).hash

describe('how somebody arrived', () => {
  it('says what kind of link was opened', () => {
    expect(openedWith(linkFor(words('Μαρία'), 'wood'), null)).toEqual({ opened: 'name', lang: 'el' })
    expect(openedWith(linkFor(words('Happy', 'Maria'), 'glass'), null)).toEqual({ opened: 'message', lang: 'en' })
    expect(openedWith('', null).opened).toBe('plain')
    expect(openedWith('#=zzz', null).opened).toBe('broken')
    expect(openedWith('', 'el')).toEqual({ opened: 'greeting', lang: 'el' })
    expect(openedWith('#send', 'en').opened).toBe('form')
    expect(openedWith(card('work'), 'el').opened).toBe('card-work')
    expect(openedWith(card('close'), 'en')).toEqual({ opened: 'card-close', lang: 'en' })
    expect(openedWith(card('close').slice(0, 9), 'el').opened).toBe('broken')
  })
  it('never carries what is in the link, the address before or the number of an ad tap', () => {
    const a = arrival('?utm_source=instagram&utm_medium=bio&fbclid=SECRET', 'card-close', 'https://l.instagram.com/?u=secret-path', HOST)
    expect(a).toEqual({ s: 'instagram', m: 'bio', r: 'l.instagram.com', x: 1 })
  })
  it('knows a link somebody sent from the plain pages', () => {
    for (const opened of ['name', 'message', 'card-close', 'card-work', 'broken'] as Opened[]) expect(arrival('', opened, '', HOST)).toEqual({ x: 1 })
    for (const opened of ['plain', 'greeting', 'form'] as Opened[]) expect(arrival('', opened, `https://${HOST}/2027`, HOST)).toEqual({})
  })
  it('marks its own links and cleans the address', () => {
    expect(by(`https://${HOST}/2027#=abc`, 'look')).toBe(`https://${HOST}/2027?by=look#=abc`)
    expect(withoutLabels('?by=look')).toBe('')
    expect(withoutLabels('?utm_source=a&x=1&fbclid=c&by=switch')).toBe('?x=1')
  })
  it('knows the kind of device and the app around the page', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
    expect(deviceOf(iphone, 5)).toBe('phone')
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5)).toBe('tablet')
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0)).toBe('computer')
    expect(insideOf(`${iphone} Version/27.0 Mobile/15E148 Safari/604.1`)).toBe('browser')
    expect(insideOf(`${iphone} Mobile/15E148 [FBAN/FBIOS;FBAV/500]`)).toBe('facebook')
    expect(insideOf(`${iphone} Mobile/15E148`)).toBe('other-app')
  })
})

describe('what a visit adds up to', () => {
  const visit = (opened: Opened, play: (t: Tally) => void) => {
    const told: string[] = []
    play(new Tally((n, l) => told.push(`${n} ${l}`), opened))
    return told
  }
  it('counts smashes in steps', () => {
    expect(visit('plain', (t) => { for (let i = 0; i < 12; i++) t.smashed(), t.landed() })).toEqual(['step smashed', 'step landed', 'smashes 2', 'smashes 3', 'smashes 5', 'smashes 10'])
  })
  it('does not call a link that throws its name by itself a smash', () => expect(visit('name', (t) => t.landed())).toEqual(['step finished', 'reveal automatic']))
  it('tracks a completed reveal followed by creation without carrying text', () => {
    const told = visit('card-close', (t) => {
      t.step('wrote')
      t.made('card-copied', 'PRIVATE', true)
      t.smashed()
      t.step('finished')
      t.step('finished')
      t.made('card-shared', 'PRIVATE', true)
      t.step('wrote')
      t.made('name-copied', 'PRIVATE')
      t.made('card-shared', 'PRIVATE', true)
      t.made('card-shared', 'OTHER', true)
      t.made('card-copied', 'PRIVATE', true)
    })
    expect(told.filter(n => n.startsWith('reveal') || n.startsWith('journey'))).toEqual([
      'reveal manual', 'journey editor', 'journey sent', 'journey shared', 'journey copied',
    ])
    expect(told.join()).not.toMatch(/PRIVATE|OTHER/)
  })
  it('does not count the main copy button as sending from an editor', () => {
    const told = visit('name', (t) => { t.landed(); t.step('wrote'); t.made('name-copied', 'PRIVATE') })
    expect(told.filter(n => n.startsWith('journey'))).toEqual(['journey editor'])
  })
  it('counts each thing used once', () => expect(visit('plain', (t) => (t.use('time'), t.use('time'), t.use('glass')))).toEqual(['use time', 'use glass']))
  it('counts every different card, but not the same one twice, and never says what is in it', () => {
    const told = visit('form', (t) => (t.made('card-copied', 'Μαρία'), t.made('card-copied', 'Μαρία'), t.made('card-copied', 'Γιώργο')))
    expect(told).toEqual(['step shared', 'made card-copied', 'made card-copied'])
  })
})

describe('foreground engagement', () => {
  it('excludes hidden and idle time and sends each threshold only once', () => {
    vi.useFakeTimers()
    const page = Object.assign(new EventTarget(), { hidden: true })
    vi.stubGlobal('document', page)
    const labels: string[] = []
    const stop = watchStays(label => labels.push(label))
    try {
      const advance = (ms: number) => vi.advanceTimersByTime(ms)
      const show = (visible: boolean) => {
        page.hidden = !visible
        page.dispatchEvent(new Event('visibilitychange'))
      }
      advance(120_000)
      show(true)
      advance(4_200)
      show(false)
      advance(80_000)
      show(true)
      advance(5_799)
      expect(labels).toEqual([])
      advance(1)
      expect(labels).toEqual(['10s'])
      advance(120_000)
      expect(labels).toEqual(['10s', '30s'])
      page.dispatchEvent(new Event('keydown'))
      advance(25_800)
      expect(labels).toEqual(['10s', '30s', '1m'])
      for (let i = 0; i < 4; i++) {
        page.dispatchEvent(new Event('pointerdown'))
        advance(30_000)
      }
      expect(labels).toEqual(['10s', '30s', '1m', '3m'])
      stop()
      for (let i = 0; i < 16; i++) {
        page.dispatchEvent(new Event('wheel'))
        advance(30_000)
      }
      expect(labels).toHaveLength(4)
    } finally {
      stop()
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  })
})
