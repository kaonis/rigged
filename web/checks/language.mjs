// Greek and English: the switch, the browser's wish, the link's own language, and that nothing stays behind in the other one.
import * as pw from 'playwright'
const [engine = 'chromium', width = 1280, height = 800] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/', shots = `../target/shots/language-${engine}-${width}`
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', engine, width, what, ok ? '' : more)
const open = async (hash, locale) => { const c = await browser.newContext({ viewport: { width: +width, height: +height }, locale }), p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => console.log('PAGE ERROR', e)); await p.goto(url + hash); await p.waitForSelector('canvas'); await p.waitForTimeout(400); return p }
const shot = (p, name) => p.screenshot({ path: `${shots}-${name}.png` }), hash = (p) => decodeURIComponent(new URL(p.url()).hash), lang = (p) => p.getAttribute('html', 'lang')
/** English words that Greeks use as they are, and names. */
const FINE = /^(EN|link|browser|server|Dark|mode|3D|physics|engine|slow|motion|live|Rust|WebAssembly|background|workers|React|TypeScript|three|js|Rapier|ms|Mac|JavaScript|Harry|Kaonis|English|MARIA|Rigged)$/
const left = (p) => p.evaluate((fine) => {
  const texts = [document.title, ...[...document.querySelectorAll('[aria-label]')].map((e) => e.ariaLabel), ...[...document.querySelectorAll('[placeholder]')].map((e) => e.placeholder), document.body.innerText]
  return texts.join(' ').match(/[A-Za-z0-9]*[A-Za-z][A-Za-z0-9]*/g).filter((w) => !new RegExp(fine).test(w))
}, FINE.source)
const inRow = (p) => p.evaluate(() => { const l = document.querySelector('.left').getBoundingClientRect(), r = document.querySelector('.right').getBoundingClientRect(); return l.left >= 0 && l.right <= r.left - 2 && r.right <= innerWidth && [...document.querySelectorAll('.left, .right button')].every((e) => e.scrollWidth <= e.clientWidth + 1) })

async function greek() {
  const p = await open('', 'el-GR'); say('a Greek browser gets Greek', (await lang(p)) === 'el'); await shot(p, 'el-start'); say('the top row fits in Greek', await inRow(p)); let l = await left(p); say('nothing is left in English', !l.length, l.join(' '))
  await p.fill('input', '李'); await p.click('form .smash'); say('refuses in Greek', (await p.textContent('.desk [role=status]')).includes('δεν ξέρουν'))
  await p.fill('input', 'Maria'); await p.click('form .smash'); await p.waitForSelector('text=χωρίς κόλπα'); say('the link says Greek', hash(p) === '#MARIA~el', hash(p)); await shot(p, 'el-landed'); say('two rows of buttons at most', (await p.locator('.after').evaluate((e) => new Set([...e.children].map((b) => b.offsetTop)).size)) <= 2); l = await left(p); say('nor after a throw', !l.length, l.join(' '))
  await p.click('.left'); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(200); await shot(p, 'el-how'); l = await left(p); say('nor in how it works', !l.length, l.join(' ')); await p.evaluate(() => document.querySelector('dialog[open]').scrollTo(0, 1e5)); await shot(p, 'el-how-end'); await p.click('dialog header button')
  await p.click('text=Νέο μήνυμα'); await p.waitForSelector('.make'); await shot(p, 'el-form'); l = await left(p); say('nor in the form', !l.length, l.join(' '))
  const link = () => p.getAttribute('.send a', 'href').then((h) => decodeURIComponent(new URL(h).hash)); say('an English name opens in English', (await link()) === '#MARIA', await link()); await p.click('.choice >> text=Ελληνικά'); say('unless Greek is picked', (await link()) === '#MARIA~el', await link()); await p.close()
}
async function english() {
  const p = await open('', 'en-GB'); say('any other browser gets English', (await lang(p)) === 'en'); say('the top row fits in English', await inRow(p)); await shot(p, 'en-start')
  await p.click('[aria-label=Ελληνικά]'); await p.waitForTimeout(400); say('the switch turns the page Greek', (await lang(p)) === 'el' && (await p.textContent('form .smash')) === 'Σπάσ’ το!'); await shot(p, 'switched')
  await p.reload(); await p.waitForSelector('canvas'); say('and it is remembered', (await lang(p)) === 'el')
  await p.goto('about:blank'); await p.goto(url + '#ZOE'); await p.waitForSelector('text=no cheating'); say('a link keeps its own language', (await lang(p)) === 'en')
  await p.click('[aria-label=Ελληνικά]'); await p.waitForSelector('text=χωρίς κόλπα'); say('switching keeps the throw and changes the link', hash(p) === '#ZOE~el', hash(p)); await p.close()
}
await Promise.all([greek(), english()]); await browser.close()
