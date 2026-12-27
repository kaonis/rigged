// Writes a New Year card, opens its link, and smashes through it. Both languages, for someone close and for work.
import * as pw from 'playwright'
const [engine = 'chromium', width = 1280, height = 800] = process.argv.slice(2)
const url = process.env.RIGGED ?? 'http://127.0.0.1:8794/', end = process.env.PRETTY ? '' : '.html', shots = `../target/shots/greeting-${engine}-${width}`
const browser = await pw[engine].launch(engine === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => console.log(ok ? 'ok  ' : 'FAIL', engine, width, what, more)
const note = (p) => p.textContent('[role=status] >> nth=0').then((t) => t.trim())
async function open(address, more = {}) {
  const context = await browser.newContext({ viewport: { width: +width, height: +height }, ...more }), p = await context.newPage(); p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => console.log('PAGE ERROR', e)); p.on('console', (m) => m.type() === 'error' && console.log('CONSOLE', m.text()))
  await p.goto(address); await p.waitForSelector('canvas'); return p
}
const fits = (p, what) => p.evaluate((what) => [...document.querySelectorAll(what)].every((e) => e.scrollWidth <= e.clientWidth + 1 && (e.localName !== 'button' || e.scrollHeight <= e.clientHeight + 1) && e.getBoundingClientRect().right <= innerWidth + 0.5), what)

async function card(lang, { path, name, from, work, says }) {
  const p = await open(`${url}${path}${end}#send`)
  await p.waitForSelector('dialog[open]'); await p.fill('.make input >> nth=0', name); await p.fill('.make input >> nth=1', from); if (work) await p.click('.choice >> nth=1 >> button >> nth=1')
  const text = await p.inputValue('textarea'), link = text.split('\n').at(-1); await p.screenshot({ path: `${shots}-${lang}-make.png` })
  say(`${lang}: the text has the name and a link`, text.includes(name) && link.startsWith(url + path) && text.includes('❤️') === !work, text.split('\n')[0]); say(`${lang}: the card maker fits`, await fits(p, '.make, .make button, .make a')); await p.close()
  const q = await open(link); await q.waitForTimeout(500); say(`${lang}: says who it is from, but not what it says`, (await note(q)).includes(from) && !(await q.textContent('body')).includes(name), await note(q)); await q.screenshot({ path: `${shots}-${lang}-0.png` })
  const other = lang === 'el' ? 'en' : 'el', o = await open(link); await o.click('.right a'); await o.waitForURL(`**/${lang === 'el' ? '2027' : 'kalixronia'}*`); await o.waitForSelector('canvas'); await o.waitForTimeout(500)
  say(`${lang}: the switch opens the same card in the other language`, (await o.getAttribute('html', 'lang')) === other && (await note(o)).includes(from) && new URL(o.url()).hash === new URL(link).hash, await note(o)); await o.close()
  for (let i = 1; i <= 3; i++) {
    // The first on the table, the others with the button, and always impatiently.
    for (let k = 0; k < 3; k++) i === 1 ? await q.mouse.click(width / 2, height * 0.3) : await q.click('.row .smash', { force: true })
    await q.waitForSelector(`text=${says[i - 1]}`)
    if (i === 3) await q.click('.row .smash')
    await q.waitForTimeout(900); await q.screenshot({ path: `${shots}-${lang}-${i}.png` })
  }
  say(`${lang}: ends well, after three smashes`, (await note(q)) === says[2], await note(q)); say(`${lang}: a tap too many opens nothing`, !(await q.isVisible('dialog'))); say(`${lang}: is signed`, (await q.textContent('.signed')) === from && (await q.locator('.signed a').count()) === (from === 'Harry Kaonis' ? 1 : 0)); say(`${lang}: the buttons fit`, await fits(q, '.row button'))
  await q.click('.row .smash'); await q.waitForSelector('dialog[open]'); await q.waitForTimeout(300); const form = await q.innerText('dialog[open]'); await q.screenshot({ path: `${shots}-${lang}-4.png` }); say(`${lang}: the form stays as polite as the card`, !/Στείλε|Δες|φώναζες/.test(form) || !work); await q.click('dialog header button')
  await q.click('.quiet'); await q.waitForTimeout(400); say(`${lang}: plays again`, (await note(q)).includes(from)); await q.close()
}
async function bare() {
  const p = await open(`${url}2027${end}#=broken`, { reducedMotion: 'reduce' }); await p.waitForTimeout(500); say('a broken link shows the greeting without a name', (await note(p)) === 'Goodbye, 2026. Tap anywhere to smash it.', await note(p))
  for (const says of ['Hello, 2027', 'I hope everything']) { await p.click('.row .smash'); await p.waitForSelector(`text=${says}`) }
  say('works with less motion, and ends after two', (await note(p)) === 'I hope everything falls into place for you in 2027.'); await p.close()
}
const mine = process.env.ONLY
const all = {
  en: () => card('en', { path: '2027', name: 'Demetri', from: 'Harry', says: ['Hello, 2027', 'One more, and', 'Hope 2027 falls into place just like that.'] }),
  el: () => card('el', { path: 'kalixronia', name: 'Κωνσταντίνε', from: 'Harry Kaonis', work: true, says: ['Καλώς το 2027', 'Ένα ακόμα', 'Έτσι να σας πάνε όλα το 2027!'] }),
  bare,
}
await Promise.all(Object.entries(all).filter(([k]) => !mine || k === mine).map(([, f]) => f())); await browser.close()
