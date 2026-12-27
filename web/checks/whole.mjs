// Smashes through a message and reads the line under it: all of it if there is room, otherwise the end of it.
import * as pw from 'playwright'
const [engine = 'chromium', ...sizes] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/'
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const link = (words) => url + '#=' + Buffer.from(words.join('/')).toString('base64url')
const wish = ['ΧΡΟΝΙΑ ΠΟΛΛΑ', 'ΚΑΛΕΣ ΓΙΟΡΤΕΣ', 'ΔΗΜΗΤΡΗ ♥'], long = Array(8).fill('ΚΩΝΣΤΑΝΤΙΝΕ ΜΑΡΙΑ')

const read = (p) => p.evaluate(() => {
  const line = document.querySelector('[role=status] .whole'), box = line.getBoundingClientRect(), shown = [...line.children].filter((e) => !e.hidden)
  const rows = shown.map((e) => e.firstElementChild.getClientRects())
  return { text: line.innerText.trim(), cut: getComputedStyle(line, '::before').content.includes('…'), split: rows.some((r) => r.length > 1), lines: new Set(rows.map((r) => Math.round(r[0].top))).size,
    inside: rows.every((r) => r[0].top >= box.top - 2 && r[0].bottom <= box.bottom + 2 && r[0].left >= 0 && r[0].right <= innerWidth), shown: shown.length }
})
async function play(size, name, words) {
  const [width, height] = size.split('x').map(Number), p = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', engine, size, name, what, more)
  p.on('pageerror', (e) => console.log('PAGE ERROR', e)); await p.goto(link(words)); await p.waitForSelector('canvas')
  for (let left = words.length - 1; left >= 0; left--) { await p.click('form .smash'); await p.waitForSelector(left ? left === 1 ? 'text=Έχει άλλο ένα.' : `text=Έχει άλλα ${left}.` : '.row .smash', { timeout: 25000 }) }
  const most = height <= 480 ? 1 : 2, r = await read(p)
  say(`at most ${most} lines, nothing split or cut off`, r.lines <= most && !r.split && r.inside, JSON.stringify(r))
  if (words === wish) say('is all there', r.shown === words.length && !r.cut)
  else say('says that the beginning is missing', r.cut === r.shown < words.length && r.shown > 0)
  await p.waitForTimeout(400); await p.screenshot({ path: `../target/shots/whole-${engine}-${size}-${name}.png` })
  if (words === long) { await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(200); const w = await read(p); say('a wider window shows more', w.shown === 8 && !w.cut, String(w.shown)) }
  await p.close()
}
await Promise.all((sizes.length ? sizes : ['1280x800', '390x844']).flatMap((s) => [play(s, 'wish', wish), play(s, 'long', long)]))
await browser.close()
