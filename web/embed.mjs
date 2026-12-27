// npm run build:embed: a folder that another page can show in a frame. See src/embed/main.ts.
import { copyFileSync, renameSync } from 'node:fs'
import { build } from 'vite'

await build({ configFile: 'vite.embed.config.ts', logLevel: 'warn' })
renameSync('dist-embed/embed.html', 'dist-embed/index.html')
for (const file of ['hops.pack', 'rigged.wasm', 'licences.txt']) copyFileSync(`public/${file}`, `dist-embed/${file}`)
for (const file of ['opening.throw', 'fall.throw']) copyFileSync(`saved/${file}`, `dist-embed/${file}`)
