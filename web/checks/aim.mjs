// Run against npm run dev. Use the real renderer and intercept the request at the planner boundary.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 800 } })
  await page.route('**/src/main.tsx*', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto(process.env.RIGGED ?? 'http://127.0.0.1:5173/')
  const { results, timings } = await page.evaluate(async () => {
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 3 })
    document.body.innerHTML = '<div id="table" style="position:absolute;inset:0"></div><div id="desk" style="height:140px"></div>'
    await import('/node_modules/@fontsource-variable/commissioner/wght.css')
    const { Stage } = await import('/src/stage/stage.ts')
    const { loadFont } = await import('/src/letters.ts')
    await loadFont('ABC')
    const stage = new Stage(document.querySelector('#table'), document.querySelector('#desk'), { first: 'A' })
    const { game, scene } = stage
    const frame = () => new Promise(requestAnimationFrame)
    await new Promise((resolve, reject) => {
      stage.onstatus = (s) => {
        if (s.broken) reject(new Error('Physics unavailable'))
        else if (!s.loading) resolve()
      }
    })
    const timings = []
    for (const name of ['CHRISTOPHER THOMAS', 'HAPPY NEW YEAR']) {
      stage.restart(name)
      const list = game.picture().blocks.list
      const { x, z } = list[Math.floor(list.length / 2)]
      const start = performance.now()
      game.aimAt({ x, z })
      const point = game.target
      const fresh = performance.now() - start
      const again = performance.now()
      for (let i = 0; i < 10000; i++) if (point !== game.target) throw Error('Repeated aim solve')
      const cached10000 = performance.now() - again
      const draws = performance.now()
      for (let i = 0; i < 12; i++) {
        const target = game.target
        if (point !== target) throw Error('Repeated aim solve')
        scene.draw(game.picture(), target)
      }
      timings.push({ name, blocks: list.length, fresh, cached10000, draw12: performance.now() - draws })
      await frame()
    }

    const results = []
    for (const [before, next, x, z] of [
      ['HAPPY NEW YEAR', 'A', 34, 0],
      ['A', 'HAPPY NEW YEAR', 34, 0],
      ['A', 'HAPPY NEW YEAR', -50, 28],
      ['HAPPY NEW YEAR', 'A', -50, -28],
    ]) {
      stage.restart(before)
      game.aimAt({ x, z })
      await frame()
      const original = game.target
      await stage.prepare(next)
      const request = new Promise((resolve) => {
        game.help.plan = ({ hit }) => {
          const { visible, position } = scene.ring
          resolve({ original, ring: { x: position.x, z: position.z }, visible, hit })
          return new Promise(() => {})
        }
      })
      stage.throwName(next)
      results.push(await request)
    }
    stage.stop()
    return { results, timings }
  })
  console.table(timings)
  for (const entry of results) {
    assert.equal(entry.visible, true)
    assert.deepEqual(entry.ring, entry.hit)
    assert.notDeepEqual(entry.original, entry.hit)
  }
  console.log('All four layout changes matched the rendered ring')
} finally {
  await browser.close()
}
