// Writes public/licences.txt: the licence of everything the page ships. Run it after changing a dependency.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const cargo = (...args) => execFileSync('../cargo.sh', args, { encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'ignore'] })
const used = new Set(cargo('tree', '-p', 'rigged-wasm', '--target', 'wasm32-unknown-unknown', '-e', 'normal', '--prefix', 'none', '-f', '{p}').split('\n').map((l) => l.split(' ').slice(0, 2).join(' ')))
const crates = JSON.parse(cargo('metadata', '--format-version', '1')).packages.filter((p) => p.source && used.has(`${p.name} v${p.version}`))
const npm = ['react', 'react-dom', 'scheduler', 'three', '@fontsource-variable/commissioner'].map((name) => {
  const { version, license } = JSON.parse(readFileSync(`node_modules/${name}/package.json`))
  return { name, version, license, folder: `node_modules/${name}` }
})

/** Same text, same licence: each one is printed once, under the names it belongs to. */
const texts = new Map()
const missing = []
for (const { name, version, license, folder } of [...npm, ...crates.map((p) => ({ ...p, folder: dirname(p.manifest_path) }))]) {
  const files = existsSync(folder) ? readdirSync(folder).filter((f) => /^(licen[sc]e|copying|unlicense|notice)/i.test(f)) : []
  const wanted = files.filter((f) => /mit/i.test(f))
  const text = (wanted.length ? wanted : files).map((f) => readFileSync(join(folder, f), 'utf8').trim()).join('\n\n')
  if (!text) missing.push(`${name} ${version} (${license})`)
  else texts.set(text, [...(texts.get(text) ?? []), `${name} ${version} (${license})`])
}
// Some crates only name their licence. All of those allow Apache 2.0, so they are listed under its text.
const apache = [...texts.keys()].find((t) => /^\s*Apache License/.test(t) && t.includes('END OF TERMS AND CONDITIONS'))
if (!apache || missing.some((m) => !m.includes('Apache-2.0'))) throw new Error(`No licence text for ${missing}`)
texts.set(apache, [...texts.get(apache), ...missing])
const rule = '='.repeat(80)
writeFileSync('public/licences.txt', `Rigged is built with the work of others. These are their licences.\n\n${[...texts].map(([text, names]) => `${rule}\n${names.join('\n')}\n${rule}\n\n${text}\n`).join('\n')}`)
console.log(`${npm.length + crates.length} packages, ${texts.size} texts`)
