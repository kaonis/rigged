// Uses the built page the way people do, including the awkward ways.
import * as pw from 'playwright'
const url = (process.env.RIGGED ?? 'http://127.0.0.1:8794/'), browser = await pw.chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
const open = async (hash = '', before) => { const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }); p.on('pageerror', (e) => console.log('PAGE ERROR', e)); await before?.(p); await p.goto(url + hash); await p.waitForSelector('canvas'); return p }
const note = (p) => p.textContent('[role=status]'), landed = (p, t = 20000) => p.waitForSelector('text=no cheating', { timeout: t })
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', what, more)
await Promise.all([
  (async () => { const p = await open('#%CE%9C%CE%91%CE%A1%CE%99%CE%91'); await p.waitForSelector('text=χωρίς κόλπα', { timeout: 20000 }); say('a link throws its name, and a Greek one speaks Greek', true, decodeURIComponent(p.url().split('#')[1])); await p.close() })(),
  (async () => { const p = await open('#%E0%A4%A'); await p.waitForTimeout(500); say('a broken link explains itself', (await note(p)).includes("can't spell"), await note(p)); await p.close() })(),
  (async () => { const p = await open('', (p) => p.route('**/rigged.wasm', (r) => r.abort())); await p.waitForTimeout(800); say('no physics file', (await note(p)).includes('didn’t load') && await p.isDisabled('.smash'), await note(p)); await p.close() })(),
])
const p = await open(); await p.waitForTimeout(1000)
await p.mouse.click(1000, 120); await p.waitForTimeout(100); say('tapping aims', (await note(p)).includes('ring'), await note(p)); await p.screenshot({ path: '../target/shots/use-aim.png' })
await p.fill('input', 'Eleni'); await p.press('input', 'Enter'); await p.waitForTimeout(700); await p.screenshot({ path: '../target/shots/use-ball.png' })
for (const n of ['Tom', 'Zoe']) { await p.fill('input', n); await p.press('input', 'Enter') }
await p.waitForTimeout(100); say('typing during a throw', (await note(p)) === 'ZOE is next.', await note(p))
await p.setViewportSize({ width: 800, height: 900 }); await p.waitForTimeout(6000); await landed(p); await p.waitForTimeout(2500)
await p.waitForFunction(() => document.querySelectorAll('.after button').length === 3); say('the last name typed is on the table', p.url().endsWith('#ZOE')); await p.screenshot({ path: '../target/shots/use-zoe.png' })
await p.fill('input', '李'); await p.press('input', 'Enter'); await p.waitForTimeout(100); say('letters it does not know', (await note(p)).includes('李'), await note(p))
await p.click('text=no cheating'); await p.waitForTimeout(1500); await p.setViewportSize({ width: 1280, height: 700 }); await p.waitForSelector('text=Same throw, rigged'); await p.fill('input', 'Anna'); await p.press('input', 'Enter'); await p.waitForTimeout(3000); await landed(p); await p.waitForTimeout(100); await p.screenshot({ path: '../target/shots/use-anna.png' }); say('a new name after the honest mess', p.url().endsWith('#ANNA'))
await browser.close()
