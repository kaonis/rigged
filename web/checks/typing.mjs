// Types and deletes a long name in Safari's engine without fast code, as iPhones run plain http pages since iOS 27.
import { webkit } from 'playwright'
const b = await webkit.launch({ env: { ...process.env, JSC_useJIT: '0', __XPC_JSC_useJIT: '0' } })
const p = await b.newPage({ viewport: { width: 402, height: 714 }, isMobile: true, hasTouch: true })
await p.goto(process.env.RIGGED ?? 'http://127.0.0.1:8794/')
await p.waitForTimeout(3000)
await p.tap('input')
await p.evaluate(() => { window.gaps = []; let last = performance.now(); setInterval(() => { const n = performance.now(); if (n - last > 60) gaps.push(Math.round(n - last)); last = n }, 5) })
for (const ch of 'ΚΩΝΣΤΑΝΤΙΝΟΣ') { await p.keyboard.type(ch); await p.waitForTimeout(170) }
for (let i = 0; i < 12; i++) { await p.keyboard.press('Backspace'); await p.waitForTimeout(170) }
await p.waitForTimeout(500)
const gaps = await p.evaluate(() => window.gaps)
console.log(gaps.length ? 'FAIL' : 'ok  ', `typing on a slow phone: stuck ${gaps.length} times, worst ${Math.max(0, ...gaps)} ms`)
await b.close()
