// Writes a message in the form, opens its link, smashes through it, and makes a new one from there.
import * as pw from 'playwright'
const [engine = 'chromium', width = 1280, height = 800] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/', shots = `../target/shots/message-${engine}-${width}`
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', engine, width, what, ok ? '' : more)
const open = async (hash = '') => { const p = await browser.newPage({ viewport: { width: +width, height: +height } }); p.setDefaultTimeout(20000); p.on('pageerror', (e) => console.log('PAGE ERROR', e)); await p.goto(url + hash); await p.waitForSelector('canvas'); return p }
const note = (p) => p.textContent('.desk [role=status]'), shot = (p, name) => p.screenshot({ path: `${shots}-${name}.png` })
const fits = (p, what, low = false) => p.evaluate(([what, low]) => [...document.querySelectorAll(what)].filter((e) => e.offsetParent).every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5 && (low || r.bottom <= innerHeight + 0.5) && (e.localName !== 'button' || e.scrollWidth <= e.clientWidth + 1) }), [what, low])
const made = (p) => p.getAttribute('.make .send a', 'href'), line = (p, i) => p.locator('.lines input').nth(i)

const link = '#=SEFQUFkvQklSVEhEQVkvzpzOkc6hzpnOkX55ZWxsb3c' // HAPPY/BIRTHDAY/ΜΑΡΙΑ~yellow
const greek = '#=' + Buffer.from('ΧΡΟΝΙΑ ΠΟΛΛΑ~glass/ΜΟΜΑ ♥').toString('base64url')

const seen = (p) => p.evaluate(() => { const c = getComputedStyle(document.querySelector('.send a')); return c.color !== c.backgroundColor })

async function write() {
  const p = await open(); await p.waitForTimeout(300); await shot(p, 'start')
  await p.fill('input', 'Μαρία'); await p.click('form .smash'); await p.waitForSelector('text=no cheating'); await p.click('[aria-label=Yellow]'); await p.waitForTimeout(300); await p.waitForSelector('text=no cheating')
  say('the buttons fit', await fits(p, '.desk button:not(.paints *), .left, .right button')); await shot(p, 'landed')
  await p.click('text=Write a message'); say('the name on the table is on the last line', (await line(p, 1).inputValue()) === 'ΜΑΡΙΑ'); await shot(p, 'form'); say('every button can be read', await seen(p))
  say('the first line is ready to type in', await line(p, 0).evaluate((e) => e === document.activeElement))
  await p.keyboard.type('Happy'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('你好'); say('Enter adds a line', (await p.locator('.lines input').count()) === 3)
  say('says what it cannot spell, and gives no link', (await p.isVisible('.make [role=alert]')) && (await made(p)) === null && (await p.isDisabled('.send .smash')))
  await line(p, 2).fill('Μαρία'); await line(p, 1).fill('Birthday')
  const swatch = (i) => p.locator('.swatch').nth(i); while (!(await swatch(1).getAttribute('aria-label')).includes('Rainbow')) await swatch(1).click(); while (!(await swatch(2).getAttribute('aria-label')).includes('Yellow')) await swatch(2).click()
  say('the link hides the words', new URL(await made(p)).hash === link, await made(p))
  await p.locator('.heart').nth(2).click(); say('a heart goes on', (await line(p, 2).inputValue()) === 'Μαρία ♥'); await shot(p, 'written'); await p.locator('.heart').nth(2).click()
  await p.click('.choice >> text=Glass'); say('glass is in the link', new URL(await made(p)).hash !== link); await p.click('.choice >> text=Wood')
  await p.keyboard.press('Escape'); await p.waitForSelector('.make', { state: 'detached' }); await p.click('text=Write a message'); say('nothing is lost by closing it', new URL(await made(p)).hash === link)
  for (let i = 3; i < 8; i++) await p.click('.add'); say('eight lines at most', !(await p.isVisible('.add'))); await p.close()
}

async function receive() {
  const q = await open(link); await q.waitForTimeout(1200); say('says what is waiting, not what it says', (await note(q)).includes('3 parts') && !(await q.isVisible('input')), await note(q)); await shot(q, 'opened')
  for (const left of [2, 1]) for (const ms of [40, 40, 1500, 0]) { await q.click('form .smash', { force: true }); await q.waitForTimeout(ms); if (!ms) await q.waitForSelector(`text=${left} more to go.`) }
  say('impatient presses skip nothing', true); await q.click('form .smash'); await q.waitForSelector('text=Make your own'); await q.click('.row .smash', { force: true })
  say('a tap too many opens nothing', !(await q.isVisible('.make'))); say('ends with the whole message', (await note(q)) === 'HAPPY / BIRTHDAY / ΜΑΡΙΑ', await note(q)); say('the last buttons fit', await fits(q, '.desk button:not(.paints *), .left, .right button'))
  say('the link is still the same', new URL(q.url()).hash === link); await q.waitForTimeout(800); await shot(q, 'done')
  await q.click('text=Make your own'); say('their own starts empty', (await line(q, 0).inputValue()) === '' && (await line(q, 1).inputValue()) === ''); await q.click('.make header button')
  await q.click('text=Play again'); await q.waitForTimeout(200); say('plays again', (await note(q)).includes('3 parts')); await q.click('form .smash'); await q.waitForSelector('text=2 more to go.')
  await q.click('text=Type my own'); await q.fill('input', 'Zoe'); await q.click('form .smash'); await q.waitForTimeout(300); say('leaving it starts afresh', new URL(q.url()).hash === '#ZOE', new URL(q.url()).hash); await q.close()
}

async function inGreek() {
  const q = await open(greek); await q.waitForTimeout(800); say('a Greek message speaks Greek', (await note(q)).includes('2 μέρη') && (await q.textContent('form .smash')) === 'Σπάσ’ το!', await note(q)); await shot(q, 'el-opened')
  await q.click('form .smash'); await q.waitForSelector('text=Έχει άλλο ένα.'); await q.click('form .smash'); await q.waitForSelector('text=Φτιάξε το δικό σου'); await q.waitForTimeout(900); say('the Greek buttons fit', await fits(q, '.desk button:not(.paints *), .left, .right button')); say('the message stays below the name', (await q.locator('.after').evaluate((e) => new Set([...e.children].map((b) => b.offsetTop)).size)) <= 2); await shot(q, 'el-done')
  await q.click('text=Φτιάξε το δικό σου'); say('so does the form, in the same blocks', (await q.textContent('.make h2')) === 'Νέο μήνυμα' && (await q.getAttribute('.choice >> text=Γυαλί', 'aria-pressed')) === 'true'); say('the form fits', await fits(q, '.make button, .make a, .make input', true)); await shot(q, 'el-form')
  await line(q, 0).fill('Καλές γιορτές'); await line(q, 1).fill('Ελένη'); const to = await made(q); await q.click('.make header button'); await q.click('text=Σκέτο όνομα'); say('an ordinary table is one press away', (await q.isVisible('input')) && (await q.getAttribute('input', 'placeholder')) === 'Ένα όνομα' && new URL(q.url()).hash === '#' + encodeURIComponent('ΜΟΜΑ ♥') + '~glass', q.url())
  await q.goto('about:blank'); await q.goto(to); await q.waitForSelector('text=2 μέρη'); say('and theirs opens', true); await q.close()
}

await Promise.all([write(), receive(), inGreek()])
await browser.close()
