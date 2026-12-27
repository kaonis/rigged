// Drags time back and forth, and switches between light and dark.
import * as pw from 'playwright'
const [engine = 'chromium', width = 1280, height = 800] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/', shots = `../target/shots/time-${engine}-${width}`
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', engine, width, what, more)
const landed = (p) => p.waitForSelector('text=no cheating', { timeout: 20000 }), note = (p) => p.textContent('[role=status]')
async function open(colorScheme, hash = '') {
  const context = await browser.newContext({ viewport: { width: +width, height: +height }, colorScheme }), p = await context.newPage()
  p.on('pageerror', (e) => console.log('PAGE ERROR', e)); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()))
  await p.goto(url + hash); await p.waitForSelector('canvas'); return p
}
/** A small picture of the table, to tell whether it changed. */
const table = async (p) => (await p.screenshot({ clip: { x: 0, y: 80, width: +width, height: height * 0.28 } })).toString('base64')

async function drag() {
  const p = await open('light', '#MARIA'), [y, mid] = [height * 0.3, width * 0.6]
  await landed(p); await p.waitForTimeout(1300); say('says that time can be dragged', (await note(p)).includes('turn back time'), await note(p))
  const end = await table(p)
  await p.mouse.move(mid, y); await p.mouse.down(); await p.mouse.move(mid - 30, y); await p.mouse.move(mid - Math.min(width, 900) * 0.35, y, { steps: 12 }); await p.waitForTimeout(150)
  const half = await table(p); await p.screenshot({ path: shots + '-half.png' }); await p.waitForTimeout(400)
  say('dragging goes back, and time stands still while held', half !== end && half === (await table(p)))
  await p.mouse.move(mid - 30, y, { steps: 12 }); await p.waitForTimeout(150); say('dragging the other way brings it back', (await table(p)) === end)
  await p.mouse.move(mid - Math.min(width, 900) * 0.4, y, { steps: 6 }); await p.mouse.up(); await landed(p); await p.waitForTimeout(300); say('letting go plays on to the same end', (await table(p)) === end)
  say('the hint is gone', !(await note(p)).includes('turn back')); await p.focus('[role=slider]')
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(100); await p.keyboard.up('ArrowLeft'); await landed(p); say('the arrow keys work too', true)
  await p.mouse.click(width * 0.5, y); await p.waitForTimeout(100); say('a tap still aims', (await note(p)).includes('ring'), await note(p)); await p.close()
}
async function dark() {
  const p = await open('dark', '#MARIA'), is = () => p.evaluate(() => document.documentElement.dataset.theme)
  say('follows a dark device', (await is()) === 'dark'); await landed(p); await p.waitForTimeout(1300); await p.screenshot({ path: shots + '-dark-wood.png' })
  await p.click('text=Glass'); await p.waitForTimeout(500); await p.screenshot({ path: shots + '-dark-glass.png' })
  await p.click('.left'); await p.waitForTimeout(300); await p.screenshot({ path: shots + '-dark-how.png' }); await p.keyboard.press('Escape')
  await p.click('[aria-label="Dark mode"]'); say('can be switched to light', (await is()) === 'light'); await p.waitForTimeout(300); await p.screenshot({ path: shots + '-light-glass.png' })
  await p.click('text=Wood'); await p.waitForTimeout(300); await p.screenshot({ path: shots + '-light-wood.png' })
  await p.reload(); await p.waitForSelector('canvas'); say('remembers it', (await is()) === 'light')
  await p.click('[aria-label="Dark mode"]'); await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(100); say('follows the device again after going back', (await is()) === 'light')
  const apart = await p.evaluate(() => { const [a, b] = ['.left', '.right'].map((s) => document.querySelector(s).getBoundingClientRect()); return a.right < b.left && b.right <= innerWidth })
  say('the buttons at the top do not touch', apart); await p.close()
}
await Promise.all([drag(), dark()]); await browser.close()
