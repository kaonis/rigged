// Run against the local build. Missing a release or changing cards must not start playback.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const base = process.env.RIGGED ?? 'http://127.0.0.1:8794/'
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: 960, height: 720 }, reducedMotion: 'reduce' })
const hits = () => page.evaluate(() => performance.getEntriesByName('hit').length)
const status = page.locator('.desk [role=status]')

async function outsideRelease() {
  await page.goto(base + '#MARIA')
  const slider = page.getByRole('slider')
  const controls = page.getByRole('button', { name: /no cheating/i })
  await controls.waitFor()
  const box = await page.getByRole('textbox').boundingBox()
  const x = box.x + box.width / 2
  const y = 240
  const hint = await status.innerText()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, box.y + box.height / 2)
  await page.mouse.up()
  await page.mouse.move(x, y)
  await page.mouse.move(x + 150, y, { steps: 4 })
  assert.equal(await status.innerText(), hint)
  assert.equal(await slider.getAttribute('tabindex'), '0')
  assert.ok(await controls.isVisible())
  assert.equal(await hits(), 1)
  await page.mouse.click(x, y)
  await status.filter({ hasText: 'ring' }).waitFor()
}

async function sharedNames() {
  const name = page.getByRole('textbox')
  const before = page.url()
  await name.fill('ǰ')
  await page.locator('.desk .smash').click()
  await status.filter({ hasText: 'ǰ' }).waitFor()
  assert.equal(page.url(), before)
  await name.clear()
  await name.fill('Μάιος')
  assert.equal(await name.inputValue(), 'Μάιος')
  await page.locator('.desk .smash').click()
  assert.equal(decodeURIComponent(new URL(page.url()).hash), '#ΜΑΪΟΣ~en')
  await page.reload()
  await page.getByRole('button', { name: /no cheating/i }).waitFor()
  assert.equal(decodeURIComponent(new URL(page.url()).hash), '#ΜΑΪΟΣ~en')
}

async function delayedGreeting() {
  let resume
  const gate = new Promise((resolve) => (resume = resolve))
  await page.route('**/hops.pack', async (route) => {
    await gate
    await route.continue()
  })
  await page.goto(base + '2027.html')
  const smash = page.getByRole('button', { name: 'Smash 2026' })
  await smash.click()
  await status.filter({ hasText: 'Getting the blocks ready' }).waitFor()
  const card = Buffer.from(JSON.stringify([1, 'MARIA', 'Alex'])).toString('base64url')
  await page.evaluate((code) => (location.hash = '=' + code), card)
  await status.filter({ hasText: 'From Alex' }).waitFor()
  const loaded = page.waitForResponse('**/hops.pack')
  resume()
  await (await loaded).finished()
  await page.waitForFunction(() => window.physicsReady)
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await smash.getAttribute('aria-disabled'), 'false')
  assert.equal(await hits(), 0)
  assert.equal(await page.evaluate(() => window.plans), 0)
  await smash.click()
  await status.filter({ hasText: 'Hello, 2027' }).waitFor()
  assert.equal(await hits(), 1)
  assert.equal(await page.evaluate(() => window.plans), 1)
}

try {
  // One physics worker. Observe its handshake so that the idle check never races a slow startup.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 3 })
    window.plans = 0
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        this.addEventListener('message', ({ data }) => {
          if (data.is === 'ready') window.physicsReady = true
        })
      }
      postMessage(order, ...args) {
        if (order.is === 'plan') window.plans++
        super.postMessage(order, ...args)
      }
    }
  })
  await outsideRelease()
  await sharedNames()
  await delayedGreeting()
  console.log('Outside release, shared links and delayed greeting passed')
} finally {
  await browser.close()
}
