// Plays whole visits at the real address and catches every message to the counter before it leaves the computer:
// node checks/visits.mjs <chromium|webkit|firefox>, after npm run build. SAVE=<file> keeps the messages.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import * as pw from 'playwright'
const which = process.argv[2] ?? 'chromium', HOME = 'https://rigged.kaonis.com', all = []
const browser = await pw[which].launch(which === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})
const say = (what, ok, more = '') => {
  if (!ok) process.exitCode = 1
  console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : more)
}
const headers = Object.fromEntries(readFileSync('public/_headers', 'utf8').split('\n/assets')[0].split('\n').filter((l) => /^  \S/.test(l)).map((l) => [l.slice(2, l.indexOf(':', 2)).toLowerCase(), l.slice(l.indexOf(':', 2) + 1).trim()]))
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', wasm: 'application/wasm', woff2: 'font/woff2' }
async function visit(path, { init, clock, block, w = 1280, h = 800, ...more } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, ...more }), told = [], raw = [], errors = []
  await context.route('**/*', async (r) => {
    const q = r.request(), url = new URL(q.url())
    if (q.url() === 'https://stats.kaonis.com/e') {
      raw.push(q.postData()); all.push(q.postData()); const b = JSON.parse(q.postData()); told.push(b.n === 'arrive' ? b : `${b.n} ${b.l}${b.x ? ' x' : ''}`)
      return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': HOME } })
    }
    if (url.origin !== HOME) return errors.push(`asked for ${q.url()}`), r.abort()
    if (block?.test(url.pathname)) return r.abort()
    const file = 'dist' + (url.pathname === '/' ? '/index.html' : /\.\w+$/.test(url.pathname) ? url.pathname : url.pathname + '.html')
    return existsSync(file) ? r.fulfill({ headers: { ...headers, 'content-type': TYPES[file.split('.').pop()] ?? 'application/octet-stream' }, body: readFileSync(file) }) : r.fulfill({ status: 404 })
  })
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  if (init) await context.addInitScript(init)
  const page = await context.newPage()
  // WebKit also says this about the stylesheet that a screenshot adds.
  page.on('console', (m) => /Content.Security/i.test(m.text()) && !/apply a stylesheet/.test(m.text()) && errors.push(m.text()))
  if (clock) await page.clock.install()
  await page.goto(HOME + path); await page.waitForSelector('canvas')
  return { context, page, told, raw, errors, has: async (what, n = 1) => { for (let i = 0; i < 150; i++) { if (told.filter((t) => t === what).length >= n) return true; await page.waitForTimeout(100) } return false } }
}
const pack = (text) => '#=' + Buffer.from(text).toString('base64url')
const card = '/kalixronia' + pack(JSON.stringify([1, 'Μαρία', 'Harry']))

async function game() {
  const v = await visit('/?utm_source=instagram&utm_medium=bio&fbclid=SECRET'), { page: p, told } = v
  say('game: arrives with its source', told[0]?.w === 'plain' && told[0].s === 'instagram' && told[0].m === 'bio' && !told[0].x, JSON.stringify(told[0]))
  say('game: the address is clean again', p.url() === HOME + '/', p.url())
  say('game: loaded', await v.has('step loaded'), told)
  await p.fill('input', '李'); await p.press('input', 'Enter'); say('game: letters it can’t spell', await v.has('trouble letters'), told)
  await p.fill('input', 'Eleni'); await p.press('input', 'Enter'); say('game: smashed and landed', await v.has('step smashed') && await v.has('step landed'), told)
  say('game: language and device on milestones and troubles only after opening', told[0].active === 1 && v.raw.map(JSON.parse).every(e =>
    ['arrive', 'step', 'trouble'].includes(e.n) ? e.d === told[0].d && e.lang === 'en' : !('d' in e || 'lang' in e)))
  await p.click('.materials button[aria-pressed=false]'); await p.click('text=no cheating'); say('game: glass and the honest throw', await v.has('use glass') && await v.has('use honest'), told)
  await p.click('.corner.left'); await p.waitForSelector('.how[open] .counted'); await p.locator('.counted').scrollIntoViewIfNeeded(); await p.screenshot({ path: `../target/shots/counted-${which}.png` })
  const before = told.length; await p.click('.counted button'); await p.click('.how[open] header button'); await p.click('button[aria-label="Dark mode"]'); await p.waitForTimeout(400)
  say('game: turned off, nothing more is sent', told.length === before && told.includes('use how'), told.slice(before))
  await p.goto(HOME + '/?again'); await p.waitForTimeout(1500); say('game: still off the next time', told.length === before, told.slice(before))
  say('game: nothing typed was sent', !/eleni|李|secret|#/i.test(v.raw.join()), v.raw); say('game: no address refused', !v.errors.length, v.errors); await v.context.close()
}
async function cards() {
  const v = await visit(card, { w: 390, h: 760 }), { page: p, told } = v
  say('card: a business card, in Greek, from somebody', told[0]?.w === 'card-work' && told[0].l === 'el' && told[0].x === 1, JSON.stringify(told[0]))
  await v.has('step loaded x'); for (let i = 0; i < 3; i++) { await p.click('.row .smash'); if (i < 2) await p.waitForFunction((t) => document.querySelector('[role=status]').textContent !== t && document.querySelector('[role=status]').textContent, await p.textContent('[role=status]')); await p.waitForTimeout(i < 2 ? 4500 : 0) }
  say('card: seen to the end', await v.has('step finished x') && await v.has('reveal manual x') && told.includes('smashes 3 x'), told)
  await p.waitForSelector('.row .quiet'); await p.waitForTimeout(900); await p.click('.row .smash'); await p.waitForSelector('.make[open]'); await p.locator('.counted').scrollIntoViewIfNeeded(); await p.screenshot({ path: `../target/shots/counted-card-${which}.png` })
  say('card: writes one too', await v.has('step wrote x') && await v.has('journey editor x'), told)
  say('card: Greek interface and active time', v.raw.map(JSON.parse).filter(e => e.n === 'step' || e.n === 'arrive').every(e => e.lang === 'el' && e.d === told[0].d) &&
    v.raw.map(JSON.parse).some(e => e.n === 'stay' && e.active === 1))
  const [look] = await Promise.all([v.context.waitForEvent('page'), p.click('.make .send a')]); await look.waitForSelector('canvas'); await look.waitForTimeout(1500)
  say('card: looking at their own isn’t an arrival', told.filter((t) => t.n === 'arrive').length === 1 && !look.url().includes('by='), look.url()); await look.close()
  await p.click('.make header button'); await p.click('.right a'); await p.waitForURL('**/2027*'); await p.waitForSelector('canvas'); await p.waitForTimeout(1500)
  say('card: nor is the other language', told.filter((t) => t.n === 'arrive').length === 1 && !p.url().includes('by=') && told.includes('use language x'), p.url())
  const n = told.length; await p.reload(); await p.waitForSelector('canvas'); await p.waitForTimeout(1500); say('card: loading it again counts nothing', told.length === n, told.slice(n))
  say('card: no name was sent', !/Μαρία|\\u039c|harry|#/i.test(v.raw.join()), v.raw); say('card: no address refused', !v.errors.length, v.errors); await v.context.close()
}
async function crossTab() {
  const { page, context, told, has } = await visit('/', { clock: true })
  await has('step loaded')
  const other = await context.newPage()
  await other.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<title>Preference</title>' }))
  await other.goto(HOME + '/tab')
  await page.evaluate(() => addEventListener('storage', e => { if (e.key === 'rigged-uncounted') window.choiceChanged = true }))
  await other.evaluate(() => localStorage.setItem('rigged-uncounted', '1'))
  await page.waitForFunction(() => window.choiceChanged)
  await other.close()
  const before = told.length
  await page.evaluate(() => dispatchEvent(new ErrorEvent('error', { message: 'test failure' })))
  await page.clock.fastForward(31_000)
  await page.waitForTimeout(300)
  say('opt-out in another tab stops timed counts and failure reports', before > 0 && told.length === before, told.slice(before))
  await context.close()
}

async function rest() {
  const name = await visit('/#MARIA'); say('name: seen, but not smashed by them', await name.has('step finished x') && await name.has('reveal automatic x') && !name.told.includes('step smashed x') && name.told[0].w === 'name', name.told); await name.context.close()
  const message = await visit('/' + pack('HAPPY/MARIA')); say('message: arrives as one', message.told[0]?.w === 'message', message.told); await message.context.close()
  const down = await visit('/', { block: /rigged\.wasm/ }); say('no engine is trouble', await down.has('trouble load') && !down.told.includes('step loaded'), down.told); await down.context.close()
  for (const [who, init] of [['Blocked storage', () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked') } })], ['Do Not Track', () => Object.defineProperty(Navigator.prototype, 'doNotTrack', { get: () => '1' })], ['Global Privacy Control', () => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true })], ['a robot', () => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => true })]]) {
    const v = await visit('/', { init }); await v.page.waitForTimeout(1200); say(`${who} is not counted`, !v.told.length, v.told); await v.context.close()
  }
}
await Promise.all([game(), cards(), rest(), crossTab()])
if (process.env.SAVE) writeFileSync(process.env.SAVE, JSON.stringify(all))
await browser.close()
