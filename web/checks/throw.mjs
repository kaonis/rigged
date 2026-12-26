// Drives the built page in real browsers: node checks/throw.mjs <browser> <width> <height> <name...>
import * as pw from 'playwright'
const [which, w, h, ...names] = process.argv.slice(2), phone = +w < 700
const browser = await pw[which].launch(which === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, ...(phone && which !== 'firefox' ? { isMobile: true, hasTouch: true } : {}) })
const errors = []
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('lazy initialization') && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
await page.goto((process.env.RIGGED ?? 'http://127.0.0.1:8794/'))
await page.waitForSelector('canvas')
await page.waitForTimeout(1200)
await page.evaluate(() => { window.ft = []; let l = performance.now(); (function f(n) { ft.push(n - l); l = n; requestAnimationFrame(f) })(l) })
const shot = (n) => page.screenshot({ path: `../target/shots/${which}-${w}-${n}.png` })
for (const name of names) {
  await page.evaluate(() => { ft.length = 0 })
  await page.click('input')
  await page.fill('input', name)
  await page.waitForTimeout(500)
  await page.evaluate(() => { ft.length = 0 })
  await page.click('.smash')
  const t = Date.now()
  await page.waitForTimeout(400)
  
  await page.waitForSelector('.after button', { timeout: 20000 })
  const f = (await page.evaluate(() => ft.slice(3))).sort((a, b) => a - b)
  const hit = await page.evaluate(() => performance.getEntriesByName('hit').at(-1).startTime - performance.getEntriesByName('smash').at(-1).startTime)
  console.log(which, w, `impact after ${hit.toFixed(0)} ms,`, name.padEnd(18), `${((Date.now() - t) / 1000).toFixed(1)} s, frames ${f[f.length >> 1].toFixed(1)} middle, ${f[(f.length * 0.99) | 0].toFixed(1)} slowest 1%, ${f.at(-1).toFixed(0)} worst`)
  await page.waitForTimeout(100)
  await shot(name)
}
if (names.length === 1) {
  await page.click('text=no cheating')
  await page.waitForTimeout(1500)
  await page.waitForSelector('text=Same throw, rigged', { timeout: 20000 })
  await shot('honest')
  await page.click('text=Same throw, rigged')
  await page.waitForTimeout(1500)
  await page.waitForSelector('text=no cheating', { timeout: 20000 })
  await shot('again')
}
console.log(which, w, 'problems:', errors.length ? errors.slice(0, 4) : 'none')
await browser.close()
