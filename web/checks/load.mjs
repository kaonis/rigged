// How long until a visitor can smash, on a 30 Mbit/s line with an empty cache, and how much is downloaded.
import * as pw from 'playwright'
import { gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
const b = await pw.chromium.launch({ args: ['--use-angle=metal'] }), p = await b.newPage(), c = await p.context().newCDPSession(p), files = new Set()
await c.send('Network.enable'), await c.send('Network.emulateNetworkConditions', { offline: false, latency: 30, downloadThroughput: 30e6 / 8, uploadThroughput: 10e6 / 8 })
p.on('response', (r) => files.add(new URL(r.url()).pathname))
const t = Date.now(); await p.goto((process.env.RIGGED ?? 'http://127.0.0.1:8794/') + '#BO'); await p.waitForFunction(() => performance.getEntriesByName('hit').length, null, { timeout: 20000 })
const hit = Date.now() - t; let raw = 0
for (const f of files) { if (!f.startsWith('/') || f.length > 90) continue; const d = readFileSync('dist' + (f === '/' ? '/index.html' : f)); raw += /\.(woff2|pack)$/.test(f) ? d.length : gzipSync(d).length }
console.log(`${files.size} files, ${(raw / 1e6).toFixed(2)} MB compressed; ready to smash about ${((hit - 800) / 1000).toFixed(1)} s after opening`)
await b.close()
