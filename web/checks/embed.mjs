// Checks the small build for other pages: node checks/embed.mjs <chromium|webkit|firefox>, after npm run build:embed.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import * as pw from 'playwright'
import { preview } from 'vite'

const which = process.argv[2] ?? 'chromium'
const server = await preview({ configFile: 'vite.embed.config.ts', logLevel: 'error', preview: { port: 0, host: '127.0.0.1' } })
const url = server.resolvedUrls.local[0]
const browser = await pw[which].launch(which === 'chromium' ? { args: ['--use-angle=metal', '--enable-gpu'] } : {})

/** A page that is ready, and a list of what it fetched. */
async function open({ w = 1000, h = 330, before } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await context.newPage()
  const asked = [], errors = []
  page.on('request', (r) => asked.push(new URL(r.url()).pathname.split('/').at(-1)))
  page.on('pageerror', (e) => errors.push(String(e)))
  await before?.(page)
  await page.goto(url)
  return { context, page, asked, errors, count: (re) => asked.filter((f) => re.test(f)).length }
}
const ENGINE = /hops\.pack|rigged\.wasm|\.woff2/
/** Where the blocks are drawn, straight from what goes to the graphics card. Only those in the picture: the others are let go. */
const drawn = (page) => page.evaluate(() => {
  const mesh = rigged.debug.blocks, m = mesh.instanceMatrix.array
  const v = rigged.debug.view({ w: 54, z: 35 }), row = (r, x, z) => v[r] * x + v[r + 4] * 0.5 + v[r + 8] * z + v[r + 12]
  const sees = ([x, , z]) => Math.max(Math.abs(row(0, x, z)), Math.abs(row(1, x, z))) < row(3, x, z)
  return Array.from({ length: mesh.count }, (_, i) => [m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]]).filter(sees)
})
const name = (page) => page.evaluate(() => rigged.debug.game.landed)
const go = (page, what, ...a) => page.evaluate(([what, a]) => rigged[what](...a), [what, a])
/** The next picture after this call has begun. */
const started = (page, what) => page.evaluate((what) => { rigged[what](); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) }, what)

const tests = {
  async 'the opening, the fall and the rise need no engine and no font'() {
    const { page, count, context, errors } = await open()
    await page.evaluate(() => rigged.ready)
    await go(page, 'open')
    assert.equal(await name(page), 'HARRY KAONIS')
    await page.waitForFunction(() => performance.getEntriesByType('resource').some((r) => r.name.endsWith('fall.throw') && r.responseEnd))
    await page.waitForTimeout(100)
    await context.setOffline(true)
    const stood = await drawn(page)
    await started(page, 'fall')
    const now = await drawn(page)
    assert.equal(stood.length, 197)
    const far = stood.map((a) => Math.min(...now.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))))
    assert.ok(Math.max(...far) < 0.001, `a block jumped ${Math.max(...far)}`)
    await page.waitForFunction(() => rigged.debug.game.fallen)
    await go(page, 'rise')
    assert.equal(await name(page), 'HARRY KAONIS')
    assert.equal(count(ENGINE), 0)
    assert.equal(await page.evaluate(() => rigged.has.engine), false)
    assert.deepEqual(errors, [])
  },
  async 'a fall asked for during the opening comes after it, and one taken back at once never happens'() {
    const { page } = await open()
    await page.evaluate(() => rigged.ready)
    await page.evaluate(() => { rigged.open(); return rigged.fall() })
    assert.equal(await page.evaluate(() => rigged.debug.game.fallen), true)
    await go(page, 'rise')
    await page.evaluate(() => { rigged.fall(); return rigged.rise() })
    assert.equal(await name(page), 'HARRY KAONIS')
  },
  async 'a name fetches the engine once, and can fall and rise too'() {
    const { page, count, errors } = await open()
    await page.evaluate(() => rigged.ready)
    await go(page, 'open')
    await go(page, 'throwName', 'MARIA')
    assert.equal(await name(page), 'MARIA')
    assert.equal(count(/hops\.pack/), 1)
    await go(page, 'fall')
    assert.equal(await name(page), null)
    await go(page, 'rise')
    assert.equal(await name(page), 'MARIA')
    await go(page, 'throwName', 'ANNA')
    assert.equal(await name(page), 'ANNA')
    assert.equal(count(/hops\.pack|rigged\.wasm/), 2)
    assert.deepEqual(errors, [])
  },
  async 'only the latest of two quick names is thrown, and a fall after them waits'() {
    const { page } = await open()
    await page.evaluate(() => rigged.ready)
    await go(page, 'open')
    await page.evaluate(() => Promise.all([rigged.throwName('ONE'), rigged.throwName('TWO')]))
    assert.equal(await name(page), 'TWO')
    await page.evaluate(() => { rigged.throwName('SIX'); return rigged.fall() })
    assert.equal(await page.evaluate(() => rigged.debug.game.fallen), true)
    await go(page, 'rise')
    assert.equal(await name(page), 'SIX')
  },
  async 'without the engine the saved name still falls and rises, and a later try can work'() {
    let missing = true
    const { page } = await open({ before: (p) => p.route('**/hops.pack', (r) => (missing ? r.fulfill({ status: 404, body: '' }) : r.continue())) })
    await page.evaluate(() => rigged.ready)
    await go(page, 'open')
    assert.match(await page.evaluate(() => rigged.throwName('MARIA').then(() => 'thrown', (e) => String(e))), /404/)
    assert.equal(await name(page), 'HARRY KAONIS')
    await go(page, 'fall')
    await go(page, 'rise')
    assert.equal(await name(page), 'HARRY KAONIS')
    missing = false
    await go(page, 'throwName', 'MARIA')
    assert.equal(await name(page), 'MARIA')
  },
  async 'no 3D, or a damaged file: ready says no'() {
    const no = (page) => page.evaluate(() => rigged.ready.then(() => 'ready', () => 'no'))
    const flat = await open({ before: (p) => p.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : real.call(this, kind, ...a) } }) })
    assert.equal(await no(flat.page), 'no')
    const bytes = readFileSync('dist-embed/opening.throw')
    for (const body of [bytes.subarray(0, bytes.length >> 1), Buffer.from('hello')]) {
      const { page } = await open({ before: (p) => p.route('**/opening.throw', (r) => r.fulfill({ status: 200, body })) })
      assert.equal(await no(page), 'no')
    }
  },
  async 'there is nothing to read or press, and nothing that could be misread'() {
    const { page } = await open()
    await page.evaluate(() => rigged.ready)
    assert.equal(await page.evaluate(() => document.body.innerText.trim()), '')
    assert.equal(await page.locator('button, input, a, [aria-label]').count(), 0)
    assert.equal(await page.evaluate(() => document.querySelector('meta[name=robots]').content), 'noindex')
    assert.equal(await page.evaluate(() => rigged.check('Zoë').name + '|' + rigged.check('🙂').ok), 'ZOË|false')
    const files = readdirSync('dist-embed', { recursive: true }).filter((f) => /\.(js|css|html)$/.test(f))
    for (const f of files) assert.doesNotMatch(readFileSync(`dist-embed/${f}`, 'utf8'), /cheat/i, f)
  },
  async 'at every width blocks come from outside the picture, and only the letters stay'() {
    const { page } = await open()
    await page.evaluate(() => rigged.ready)
    for (const end of ['open', 'fall']) {
      await go(page, end)
      for (const [w, h] of [[320, 200], [390, 200], [768, 240], [844, 240], [1280, 396], [1900, 500], [2560, 640]]) {
        await page.setViewportSize({ width: w, height: h })
        await page.waitForTimeout(80)
        const wrong = await page.evaluate((opening) => {
          const { round, take } = rigged.debug.game.state, { frames, info } = (take ?? round.rigged).result, F = frames.length / 7 / info.length, wrong = []
          for (const size of opening ? [{ w: 48, z: 24 }, { w: 54, z: 35 }] : [{ w: 54, z: 35 }]) {
            const v = rigged.debug.view(size), row = (r, x, z) => v[r] * x + v[r + 4] * 0.5 + v[r + 8] * z + v[r + 12]
            const at = (i, t) => [frames[(i * F + t) * 7], frames[(i * F + t) * 7 + 2]]
            const sees = ([x, z]) => Math.max(Math.abs(row(0, x, z)), Math.abs(row(1, x, z))) < row(3, x, z)
            let last = 0
            for (let i = 0; i < info.length; i++) {
              if (i >= round.before.length && sees(at(i, 0))) wrong.push(`block ${i} appears`)
              for (let t = 1; t < F; t++) if (Math.hypot(at(i, t)[0] - at(i, t - 1)[0], at(i, t)[1] - at(i, t - 1)[1]) > 4) wrong.push(`block ${i} jumps at ${t}`)
              last += sees(at(i, F - 1))
            }
            if (opening && size.z === 35 && last !== 197) wrong.push(`${last} blocks at the end`)
          }
          return wrong
        }, end === 'open')
        assert.deepEqual(wrong, [], `${end} at ${w}`)
      }
    }
  },
  async 'the page never stops to wait for the graphics card'() {
    if (which !== 'chromium') return // only Chromium tells whether a program is ready
    const before = (page) => page.addInitScript((n) => {
      const G = WebGL2RenderingContext.prototype, { createShader, shaderSource, attachShader, getProgramInfoLog } = G, kinds = new WeakMap(), names = new WeakMap()
      window.waited = []
      G.createShader = function (kind) { const s = createShader.call(this, kind); kinds.set(s, kind); return s }
      // Shaders nobody has seen before, as on a first visit. Otherwise the system still has them.
      G.shaderSource = function (s, text) {
        names.set(s, text.match(/SHADER_(?:TYPE|NAME) \w+/g)?.join(' '))
        const end = text.lastIndexOf('}'), odd = kinds.get(s) === this.FRAGMENT_SHADER ? `if (gl_FragCoord.x < -${n}.5) discard;` : `if (gl_Position.x == ${n}.5) gl_Position.x = 0.0;`
        return shaderSource.call(this, s, text.slice(0, end) + odd + text.slice(end))
      }
      G.attachShader = function (p, s) { names.set(p, names.get(s)); return attachShader.call(this, p, s) }
      G.getProgramInfoLog = function (p) {
        const ready = this.getExtension('KHR_parallel_shader_compile').COMPLETION_STATUS_KHR
        if (!this.getProgramParameter(p, ready)) waited.push(names.get(p))
        return getProgramInfoLog.call(this, p)
      }
    }, 1e4 + Math.floor(Math.random() * 1e6))
    const { page, errors } = await open({ before })
    await page.evaluate(() => rigged.ready)
    await go(page, 'open')
    await go(page, 'fall')
    await page.evaluate(() => rigged.wear('glass', true))
    await page.waitForTimeout(300)
    assert.deepEqual(await page.evaluate(() => waited), [])
    assert.deepEqual(errors, [])
  },
  async 'the two throws are small'() {
    assert.ok(statSync('dist-embed/opening.throw').size <= 190 * 1024)
    assert.ok(statSync('dist-embed/fall.throw').size <= 135 * 1024)
  },
}

let bad = 0
const only = process.argv[3]
for (const [what, run] of Object.entries(tests)) {
  if (only && !what.includes(only)) continue
  try { await run(); console.log(which, '✓', what) } catch (e) { bad++; console.log(which, '✗', what, '\n   ', String(e.message).split('\n').slice(0, 6).join('\n    ')) }
  for (const c of browser.contexts()) await c.close()
}
await browser.close()
await server.close()
process.exit(bad ? 1 : 0)
