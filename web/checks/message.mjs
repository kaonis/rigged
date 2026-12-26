// Writes a message of several words, opens its link, and smashes through it.
import * as pw from 'playwright'
const [engine = 'chromium', width = 1280, height = 800] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/', shots = `../target/shots/message-${engine}-${width}`
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', engine, width, what, more)
const open = async (hash = '') => { const p = await browser.newPage({ viewport: { width: +width, height: +height } }); p.on('pageerror', (e) => console.log('PAGE ERROR', e)); await p.goto(url + hash); await p.waitForSelector('canvas'); return p }
const note = (p) => p.textContent('[role=status]'), landed = (p) => p.waitForSelector('text=no cheating', { timeout: 20000 }), gone = (p) => p.waitForSelector('text=no cheating', { state: 'detached', timeout: 5000 })
const smash = (p) => p.click('form .smash'), type = async (p, t) => { await p.fill('input', t); await smash(p) }

const link = '#=SEFQUFkvQklSVEhEQVkvzpzOkc6hzpnOkX55ZWxsb3c' // HAPPY/BIRTHDAY/ΜΑΡΙΑ~yellow

async function send() {
  const p = await open(); await type(p, 'Happy'); await landed(p)
  await p.click('text=Add a word'); say('asks for the next word', (await p.getAttribute('input', 'placeholder')) === 'Next word' && (await note(p)) === 'HAPPY / …', await note(p))
  await type(p, 'Birthdya'); await gone(p); await landed(p)
  await p.click('text=Undo last word'); await gone(p); await landed(p); say('undo goes back a word', (await note(p)) === 'HAPPY / …', await note(p))
  await type(p, 'Birthday'); await p.waitForTimeout(300); await type(p, 'Μαρία'); await p.waitForTimeout(1500); await landed(p); say('words typed during a throw are kept', (await note(p)) === 'HAPPY / BIRTHDAY / ΜΑΡΙΑ / …', await note(p))
  await p.click('[aria-label=Yellow]'); await gone(p); await landed(p); await p.screenshot({ path: shots + '-written.png' })
  const hash = new URL(p.url()).hash; say('the link hides the words', hash === link, hash); await p.close()
}

async function receive() {
  const q = await open(link); await q.waitForTimeout(1200); say('says what is waiting, not what it says', (await note(q)).includes('3 words') && !(await q.isVisible('input')), await note(q)); await q.screenshot({ path: shots + '-opened.png' })
  for (const left of [2, 1]) { for (const ms of [40, 40, 1500, 0]) { await q.click('form .smash', { force: true }); await q.waitForTimeout(ms) } await q.waitForSelector(`text=${left} more to go.`, { timeout: 20000 }); if (left === 2) await q.screenshot({ path: shots + '-first.png' }) }
  say('impatient presses skip nothing', true); await smash(q); await landed(q); say('ends with the whole message', (await note(q)) === 'HAPPY / BIRTHDAY / ΜΑΡΙΑ' && (await q.getAttribute('[aria-label=Yellow]', 'aria-pressed')) === 'true', await note(q))
  await q.screenshot({ path: shots + '-done.png' }); say('the link is still the same', new URL(q.url()).hash === link)
  await q.click('text=Play again'); await q.waitForTimeout(200); say('plays again', (await note(q)).includes('3 words')); await smash(q); await q.waitForSelector('text=2 more to go.', { timeout: 20000 })
  await q.click('text=Type my own'); await type(q, 'Zoe'); await q.waitForTimeout(300); say('leaving it starts afresh', new URL(q.url()).hash === '#ZOE~yellow' || new URL(q.url()).hash === '#ZOE', new URL(q.url()).hash)
}

await Promise.all([send(), receive()])
await browser.close()
