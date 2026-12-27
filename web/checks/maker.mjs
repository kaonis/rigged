// The page says who made it, in both languages, without getting in the way.
import * as pw from 'playwright'
const [engine = 'chromium', width = 1280, height = 800] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/'
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => { if (!ok) process.exitCode = 1; console.log(ok ? 'ok  ' : 'FAIL', engine, width, what, ok ? '' : more) }
await Promise.all([['en-GB', 'Made by Harry Kaonis'], ['el-GR', 'Από: Harry Kaonis']].map(async ([locale, words]) => {
  const c = await browser.newContext({ viewport: { width: +width, height: +height }, locale }), p = await c.newPage(), by = p.locator('.by')
  p.on('pageerror', (e) => say('page error', false, e))
  await p.goto(url); await p.waitForSelector('canvas'); await p.waitForTimeout(400)
  const sees = async (when) => {
    if (!(await by.count())) return say(`${locale}, ${when}: is there`, false)
    say(`${locale}, ${when}: ${words}`, (await by.innerText()) === words, await by.innerText())
    // The link is on top where it is tapped, whole, and no button is under it.
    const { on, whole, over } = await by.evaluate((e) => {
      const r = e.getBoundingClientRect(), a = e.querySelector('a').getBoundingClientRect()
      return {
        on: document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2) === e.querySelector('a'),
        whole: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
        over: [...document.querySelectorAll('.desk button, .desk input')].filter((b) => { const q = b.getBoundingClientRect(); return q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top }).length,
      }
    })
    say(`${locale}, ${when}: can be tapped, fits, covers no button`, on && whole && !over, JSON.stringify({ on, whole, over }))
  }
  await sees('at the start')
  say(`${locale}: goes to the portfolio`, (await by.locator('a').count()) && (await by.locator('a').getAttribute('href')) === 'https://harry.kaonis.com/')
  await p.screenshot({ path: `../target/shots/maker-${engine}-${width}-${locale}.png` })
  await p.fill('input', 'Maria'); await p.click('form .smash'); await p.waitForFunction(() => document.querySelectorAll('.after button').length === 3, undefined, { timeout: 20000 })
  await sees('after a throw')
  await p.screenshot({ path: `../target/shots/maker-${engine}-${width}-${locale}-landed.png` })
  await c.close()
}))
await browser.close()
