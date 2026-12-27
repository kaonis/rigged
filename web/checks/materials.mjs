// Switches between wood and glass, also during a throw, and checks that links keep the material.
import * as pw from 'playwright'
const [engine = 'chromium', width = 1280, height = 800] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/', shots = `../target/shots/materials-${engine}-${width}`
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', engine, width, what, more)
const open = async (hash = '') => { const p = await browser.newPage({ viewport: { width: +width, height: +height } }); p.on('pageerror', (e) => console.log('PAGE ERROR', e)); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text())); await p.goto(url + hash); await p.waitForSelector('canvas'); return p }
const hash = (p) => new URL(p.url()).hash, landed = (p) => p.waitForSelector('text=no cheating', { timeout: 20000 })
const worn = (p, m) => p.getAttribute(`.materials >> text=${m}`, 'aria-pressed').then((v) => v === 'true')

async function swap() {
  const p = await open()
  say('starts in wood', await worn(p, 'Wood'))
  const apart = await p.evaluate(() => { const [a, b] = ['.left', '.right'].map((s) => document.querySelector(s).getBoundingClientRect()); return a.right < b.left && b.right <= innerWidth })
  say('the buttons at the top do not touch', apart); await p.waitForTimeout(800)
  const slowest = await p.evaluate(async () => {
    let last = performance.now(), worst = 0, on = true
    const loop = (t) => { worst = Math.max(worst, t - last); last = t; if (on) requestAnimationFrame(loop) }
    requestAnimationFrame(loop)
    ;[...document.querySelectorAll('.materials button')].find((b) => b.textContent === 'Glass').click()
    await new Promise((r) => setTimeout(r, 700)); on = false
    return Math.round(worst)
  })
  say('changes to glass', (await worn(p, 'Glass')) && hash(p) === '', `slowest frame ${slowest} ms`); await p.screenshot({ path: shots + '-hello.png' })
  await p.fill('input', 'Maria'); await p.press('input', 'Enter'); await p.waitForTimeout(1500); await p.click('text=Wood'); await p.waitForTimeout(150); await p.click('.materials >> text=Glass'); await landed(p)
  say('changes during a throw, and the link keeps it', hash(p) === '#MARIA~glass', hash(p)); await p.waitForTimeout(200); await p.screenshot({ path: shots + '-maria.png' })
  await p.click('text=Wood'); say('back to wood', hash(p) === '#MARIA'); await p.close()
}
async function link() {
  const p = await open('#=SEFQUFl-Z2xhc3MvTUFSSUF-cGluaw') // HAPPY~glass/MARIA~pink
  await p.waitForTimeout(500); say('a message opens in glass', await worn(p, 'Glass')); await p.click('form .smash'); await p.waitForSelector('text=1 more to go.', { timeout: 20000 })
  await p.screenshot({ path: shots + '-message.png' }); say('it stays glass', (await worn(p, 'Glass')) && hash(p) === '#=SEFQUFl-Z2xhc3MvTUFSSUF-cGluaw'); await p.close()
}
await Promise.all([swap(), link()])
await browser.close()
