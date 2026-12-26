// Works out the page's own letters for many names, at computer and phone shape, for the 1,000-throw test.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
const names = 'HELLO MARIA DEMETRI GEORGE STEPHANIE ALEXANDRA KONSTANTINOS NIKOS_GR99 ZOE BO JOSÉ ΔΗΜΗΤΡΗΣ ΕΛΕΝΗ ΓΙΩΡΓΟΣ ΨΥΧΗ WWWWWWWW 88888888 ÅSE-MARIE'.split(' ').concat('ANNA MARIA LOUISA', 'JOHN DOE', 'ΑΓΓΕΛΙΚΗ ΝΙΚΟΛΑΟΥ', "O'BRIEN", 'KONSTANTINOUPOLITI')
const server = await createServer({ server: { port: 8796, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto('http://127.0.0.1:8796/')
const all = await page.evaluate(async (names) => {
  const { lettersFor, loadFont } = await import('/src/letters.ts')
  const out = {}
  for (const n of names) {
    await loadFont(n)
    for (const aspect of [1.6, 0.46]) {
      const t = performance.now(), { spots, size } = lettersFor(n, aspect)
      out[n + (aspect < 1 ? ' tall' : '')] = { spots, size, aspect, ms: performance.now() - t }
    }
  }
  return out
}, names)
let near = 9, ms = 0, most = 0
for (const v of Object.values(all)) {
  ms = Math.max(ms, v.ms), most = Math.max(most, v.spots.length), delete v.ms
  v.spots.forEach((a, i) => v.spots.slice(0, i).forEach((b) => (near = Math.min(near, Math.hypot(a[0] - b[0], a[1] - b[1])))))
}
console.log(`${Object.keys(all).length} layouts, closest blocks ${near.toFixed(2)}, most blocks ${most}, slowest ${ms.toFixed(0)} ms`)
writeFileSync('../crates/trial/layouts.json', JSON.stringify(all, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)))
await browser.close(), await server.close()
