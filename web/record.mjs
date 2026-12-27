// Records the two throws that the embed starts with: node record.mjs [tries] [milliseconds for each]. Look at them before you keep them.
import { mkdirSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const [tries = 30, budget = 900] = process.argv.slice(2).map(Number)
const server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', server: { port: 0, host: '127.0.0.1' } })
await server.listen()
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.log(String(e)))
  await page.goto(`${server.resolvedUrls.local[0]}record.html`)
  await page.waitForFunction(() => window.record)
  const { opening, fall, scores, blocks, crashes } = await page.evaluate(([a, b]) => window.record(a, b), [tries, budget])
  console.log('filled, strays, crashes of each try:', scores.join(' | '))
  mkdirSync('saved', { recursive: true })
  for (const [name, text] of Object.entries({ opening, fall })) {
    const file = gzipSync(Buffer.from(text, 'base64'), { level: 9 })
    writeFileSync(`saved/${name}.throw`, file)
    console.log(name, Math.round(file.length / 1024), 'KB')
  }
  console.log('blocks', blocks, 'crashes', crashes)
} finally {
  await browser.close()
  await server.close()
}
