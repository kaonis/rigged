/** Turns a name into places for blocks: draw it, thin the strokes to centre lines, spread blocks along them. */
import type { Spot } from './engine/rust.ts'

export type Size = { w: number; z: number }
/** `own` is the side a block should show if it belongs to a heart or a star. */
export type Letters = { spots: Spot[]; size: Size; own?: (number | null)[] }

/** Pixels per block, distance between blocks along a stroke, and the closest two blocks may lie. */
const PX = 8
const GAP = 1.6
const CLOSEST = 1.47
const FONT = '300 100px "Commissioner Variable"'

/** Signs the font doesn't have: the outline, 100 wide and high, and its colour (a side of a block). */
const SIGNS: Record<string, { path: string; side: number }> = {
  '♥': { path: 'M50 96 C38 82 5 62 5 33 C5 15 17 5 29 5 C40 5 47 13 50 23 C53 13 60 5 71 5 C83 5 95 15 95 33 C95 62 62 82 50 96Z', side: 1 },
  '★': { path: 'M50 3 L62 38 L99 38 L69 60 L80 96 L50 74 L20 96 L31 60 L1 38 L38 38Z', side: 3 },
}
const SIGN = 88

/** Letters outside the basic alphabets are in files of their own, fetched only when a name needs them. */
export const loadFont = (text: string) => document.fonts.load(FONT, text)

/** Splits a name into rows: at spaces if possible, inside a word only if it is long. */
export function rowsOf(name: string, most: number): string[] {
  const all = [...name]
  if (all.length <= 6) return [name]
  const costOfCut = (i: number) => {
    if (all[i] === ' ' || all[i - 1] === ' ') return 0
    if (all.length <= 8) return 9
    if (/[_.\-]/.test(all[i - 1])) return 0.9
    let from = i
    let to = i
    while (from > 0 && all[from - 1] !== ' ') from--
    while (to < all.length && all[to] !== ' ') to++
    return to - from > 8 ? 2 : 4
  }
  let best = { cost: Infinity, rows: [name] }
  const consider = (cuts: number[]) => {
    const edges = [0, ...cuts, all.length]
    const rows = edges.slice(1).map((to, i) => all.slice(edges[i], to).join('').trim())
    if (rows.every(Boolean)) {
      const cost = Math.max(...rows.map((r) => [...r].length)) + 0.1 * cuts.length + cuts.reduce((sum, i) => sum + costOfCut(i), 0)
      if (cost < best.cost) best = { cost, rows }
    }
    if (cuts.length + 1 < most) for (let i = (cuts.at(-1) ?? 0) + 1; i < all.length; i++) consider([...cuts, i])
  }
  consider([])
  return best.rows
}

/** A drawn name whose blocks still have to be placed. */
export type Sketch = { picture: Ink; size: Size; signs: Sign[] }
/** Where a heart or a star is, in blocks from the middle. */
type Sign = { from: number; to: number; top: number; bottom: number; side: number }

/** The ring needs the table dimensions before the font or the blocks are ready. */
export function layout(name: string, aspect: number) {
  const rows = rowsOf(name, aspect < 0.8 ? 3 : 2)
  const many = rows.length > 1
  const width = Math.max(48, Math.min(96, Math.max(...rows.map((r) => [...r].length)) * 9))
  const [rowHeight, between] = [many ? 15 : 17, 5]
  const height = rowHeight * rows.length + between * (rows.length - 1)
  return { rows, rowHeight, between, height, size: { w: width, z: Math.max(24, height) } }
}

/** The quick part, which needs the page's font. `aspect` is width / height of the picture. Tall screens get up to three rows. */
export function sketch(name: string, aspect: number): Sketch {
  const { rows, rowHeight, between, height, size } = layout(name, aspect)
  const { signs, ...picture } = draw(rows, size.w, rowHeight, between, Math.round(size.w * PX) + 24, Math.round((height + 4) * PX))
  return { picture, signs, size }
}

/** The slow part: up to a quarter of a second on a phone. It can run in a worker. */
export function finish({ picture, size, signs }: Sketch): Letters {
  const spots = spread(picture, thin(picture))
  if (!signs.length) return { spots, size }
  return { spots, size, own: spots.map(([x, z]) => signs.find((s) => x > s.from && x < s.to && z > s.top && z < s.bottom)?.side ?? null) }
}

export const lettersFor = (name: string, aspect: number) => finish(sketch(name, aspect))

/** A black and white picture: `ink` is 1 where a stroke is. */
export type Ink = { ink: Uint8Array<ArrayBuffer>; w: number; h: number }

function draw(rows: string[], width: number, rowHeight: number, between: number, w: number, h: number): Ink & { signs: Sign[] } {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.fillRect(0, 0, w, h)
  c.fillStyle = c.strokeStyle = '#fff'
  c.lineJoin = 'round'
  c.font = FONT
  const space = 16
  const lines = rows.map((row) => {
    const letters = [...row].map((text) => ({ text, size: SIGNS[text] ? { width: SIGN, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 } : c.measureText(text) }))
    return { letters, width: letters.reduce((sum, l) => sum + l.size.width + space, -space) }
  })
  const sizes = lines.flatMap((l) => l.letters.map((x) => x.size))
  const up = Math.max(...sizes.map((s) => s.actualBoundingBoxAscent), 60)
  const down = Math.max(0, ...sizes.map((s) => s.actualBoundingBoxDescent))
  const tall = (rowHeight * PX) / (up + down)
  const sx = Math.min(((width - 1) * PX) / Math.max(...lines.map((l) => l.width)), tall * 1.12)
  const sy = Math.min(tall, sx * 1.7)
  const step = (up + down) * sy + between * PX
  const top = h / 2 - (step * rows.length - between * PX) / 2
  const signs: Sign[] = []
  lines.forEach((line, i) => {
    const [left, base] = [w / 2 - (line.width * sx) / 2, top + i * step + up * sy]
    c.setTransform(sx, 0, 0, sy, left, base)
    c.lineWidth = 3 / sx
    let x = 0
    for (const l of line.letters) {
      const sign = SIGNS[l.text]
      if (sign) {
        // As wide as it is high, in the middle of the row.
        const wide = Math.min(SIGN * sx, up * sy)
        const [a, b] = [left + (x + SIGN / 2) * sx - wide / 2, base - (up * sy) / 2 - wide / 2]
        c.save()
        c.setTransform(wide / 100, 0, 0, wide / 100, a, b)
        c.lineWidth = 700 / wide
        c.stroke(new Path2D(sign.path))
        c.restore()
        const [far, blocks] = [PX, (v: number, all: number) => (v - all / 2) / PX]
        signs.push({ from: blocks(a - far, w), to: blocks(a + wide + far, w), top: blocks(b - far, h), bottom: blocks(b + wide + far, h), side: sign.side })
      } else {
        c.fillText(l.text, x, 0)
        c.strokeText(l.text, x, 0)
      }
      x += l.size.width + space
    }
  })
  const { data } = c.getImageData(0, 0, w, h)
  return { ink: Uint8Array.from({ length: w * h }, (_, i) => (data[i * 4] > 110 ? 1 : 0)), w, h, signs }
}

/** Zhang and Suen's thinning (1984): peels the strokes until only centre lines are left. Returns what is left. */
export function thin({ ink, w, h }: Ink): number[] {
  for (let i = 0; i < w; i++) ink[i] = ink[(h - 1) * w + i] = 0
  for (let i = 0; i < h; i++) ink[i * w] = ink[i * w + w - 1] = 0
  const around = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1]
  const p = new Uint8Array(8)
  let left: number[] = []
  ink.forEach((on, i) => on && left.push(i))
  for (let changed = true; changed; ) {
    changed = false
    for (const second of [false, true]) {
      const gone = left.filter((i) => {
        let count = 0
        let turns = 0
        for (let k = 0; k < 8; k++) count += p[k] = ink[i + around[k]]
        if (count < 2 || count > 6) return false
        for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) & 7]) turns++
        if (turns !== 1) return false
        const [n, , e, , s, , west] = p
        return second ? !(n && e && west) && !(n && s && west) : !(n && e && s) && !(e && s && west)
      })
      if (!gone.length) continue
      changed = true
      for (const i of gone) ink[i] = 0
      left = left.filter((i) => ink[i])
    }
  }
  return left
}

type Dot = { x: number; y: number; fixed: boolean }

/** Line ends, junctions and corners get a block first. The rest is spread evenly between them. */
export function spread({ ink, w, h }: Ink, line: number[]): Spot[] {
  const point = (i: number): [number, number] => [i % w, Math.floor(i / w)]
  const next = (i: number) => {
    const found = [-w, 1, w, -1].filter((o) => ink[i + o])
    for (const [o, a, b] of [[-w + 1, -w, 1], [w + 1, w, 1], [w - 1, w, -1], [-w - 1, -w, -1]]) {
      if (ink[i + o] && !ink[i + a] && !ink[i + b]) found.push(o)
    }
    return found.map((o) => i + o)
  }
  const length = (p: [number, number][]) => p.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0)

  // Follow the lines from end to end and from junction to junction, then the closed loops.
  const nodes = new Set(line.filter((i) => next(i).length !== 2))
  const seen = new Set<number>()
  const used = new Set<string>()
  const link = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`)
  const walk = (a: number, b: number) => {
    const path = [a, b]
    seen.add(b)
    for (let before = a, at = b; !nodes.has(at); ) {
      const n = next(at).find((j) => j !== before && (!seen.has(j) || nodes.has(j)))
      if (n === undefined) break
      before = at
      at = n
      path.push(at)
      seen.add(at)
    }
    return path
  }
  const paths: number[][] = []
  for (const a of nodes) {
    for (const b of next(a)) {
      if (used.has(link(a, b)) || (seen.has(b) && !nodes.has(b))) continue
      const path = walk(a, b)
      used.add(link(a, b)).add(link(path.at(-2)!, path.at(-1)!))
      paths.push(path)
    }
  }
  for (const a of line) {
    if (seen.has(a) || nodes.has(a)) continue
    seen.add(a)
    const n = next(a)
    if (n.length) paths.push([...walk(a, n[0]), a])
  }

  const ends: [number, number][] = []
  const between: [number, number][] = []
  const arms: [number, number][] = []
  for (const raw of paths) {
    const [first, last] = [next(raw[0]).length, next(raw.at(-1)!).length]
    const exact = raw.map(point)
    if ((first === 1) !== (last === 1) && length(exact) < 1.1 * PX) continue // a whisker left by the thinning
    const p = exact.map((q, i): [number, number] => {
      if (i === 0 || i === exact.length - 1) return q
      const near = exact.slice(Math.max(0, i - 2), i + 3)
      return [near.reduce((s, n) => s + n[0], 0) / near.length, near.reduce((s, n) => s + n[1], 0) / near.length]
    })
    const reach = Math.round(1.5 * PX)
    const bend = p.map((b, i) => {
      if (i < reach || i >= p.length - reach) return 0
      const [a, c] = [p[i - reach], p[i + reach]]
      const d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]))
      return d > Math.PI ? 2 * Math.PI - d : d
    })
    const cuts = [0]
    for (let i = reach; i < p.length - reach; i++) {
      const sharpest = bend[i] > 0.85 && bend.slice(i - reach, i + reach + 1).every((t) => t <= bend[i])
      if (sharpest && i - cuts.at(-1)! > reach) cuts.push(i)
    }
    cuts.push(p.length - 1)
    for (let s = 1; s < cuts.length; s++) {
      const piece = p.slice(cuts[s - 1], cuts[s] + 1)
      const [a, b] = [piece[0], piece.at(-1)!]
      const [looseStart, looseEnd] = [s === 1 && first === 1, s === cuts.length - 1 && last === 1]
      if (looseStart !== looseEnd) arms.push(looseStart ? a : b)
      ends.push(a, b)
      const total = length(piece)
      const n = Math.max(1, Math.round(total / (GAP * PX)))
      for (let i = 1, k = 1, done = 0; i < piece.length; i++) {
        done += Math.hypot(piece[i][0] - piece[i - 1][0], piece[i][1] - piece[i - 1][1])
        for (; k < n && done >= (total * k) / n; k++) between.push(piece[i])
      }
    }
  }

  const least = (CLOSEST * PX) ** 2
  const away = (a: { x: number; y: number }, x: number, y: number) => (a.x - x) ** 2 + (a.y - y) ** 2
  const dots: Dot[] = []
  const free = (x: number, y: number, but: Dot[] = []) => dots.every((d) => but.includes(d) || away(d, x, y) >= least)
  for (const [x, y] of ends) if (free(x, y)) dots.push({ x, y, fixed: true })
  for (const [x, y] of between) if (free(x, y)) dots.push({ x, y, fixed: false })

  // Fill what is still bare, and let the loose blocks settle in the middle of their stretch.
  const pixels = line.map(point)
  const fill = () => {
    const bare = pixels.map(([x, y]) => dots.reduce((m, d) => Math.min(m, away(d, x, y)), Infinity))
    for (;;) {
      const worst = bare.reduce((b, v, i) => (v > bare[b] ? i : b), 0)
      if (!(bare[worst] >= least)) return
      const [x, y] = pixels[worst]
      dots.push({ x, y, fixed: false })
      pixels.forEach(([a, b], i) => (bare[i] = Math.min(bare[i], (a - x) ** 2 + (b - y) ** 2)))
    }
  }
  if (pixels.length) fill()
  for (let round = 0; round < 10; round++) {
    const sums = dots.map(() => [0, 0, 0])
    for (const [x, y] of pixels) {
      const s = sums[dots.reduce((b, d, i) => (away(d, x, y) < away(dots[b], x, y) ? i : b), 0)]
      s[0] += x
      s[1] += y
      s[2]++
    }
    dots.forEach((d, i) => {
      const [x, y, n] = sums[i]
      if (d.fixed || !n) return
      const off = (q: [number, number]) => (q[0] - x / n) ** 2 + (q[1] - y / n) ** 2
      const to = pixels.reduce((b, q) => (off(q) < off(b) ? q : b))
      if (free(to[0], to[1], [d])) [d.x, d.y] = to
    })
    if (round % 2) fill()
  }

  // A loose arm whose last block hangs too far from the rest: stretch it and add the missing block, or pull it in.
  for (const [x, y] of arms) {
    const tip = dots.find((d) => d.x === x && d.y === y)
    if (!tip || dots.length < 2) continue
    const root = dots.filter((d) => d !== tip).reduce((a, b) => (away(b, x, y) < away(a, x, y) ? b : a))
    const d = Math.sqrt(away(root, x, y))
    if (d < 1.8 * PX || d > 3 * PX) continue
    const at = (k: number): [number, number] => [root.x + ((x - root.x) / d) * k * PX, root.y + ((y - root.y) / d) * k * PX]
    const [far, half, close] = [at(3.02), at(1.51), at(1.55)]
    if (d > 2.15 * PX && free(...far, [tip]) && free(...half, [tip, root])) {
      ;[tip.x, tip.y] = far
      dots.push({ x: half[0], y: half[1], fixed: true })
    } else if (free(...close, [tip, root])) {
      ;[tip.x, tip.y] = close
    }
  }
  return dots.map((d) => [(d.x - w / 2) / PX, (d.y - h / 2) / PX])
}
