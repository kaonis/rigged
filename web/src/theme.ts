/** Light or dark: what the device asks for, until somebody chooses. */
import { useSyncExternalStore } from 'react'

const KEY = 'rigged-theme'
const device = matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()
let chosen: string | null = null
try {
  chosen = localStorage.getItem(KEY)
} catch {
  // Some private windows have no storage. The choice then lasts until the page is closed.
}

export const isDark = () => (chosen === 'dark' || chosen === 'light' ? chosen === 'dark' : device.matches)

export function paintPage(dark = isDark()) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#10153f' : '#1d3caf')
}

function changed() {
  // A page that nobody listens on has a fixed look.
  if (!listeners.size) return
  paintPage()
  for (const l of listeners) l()
}

export function chooseDark(dark: boolean) {
  chosen = dark ? 'dark' : 'light'
  try {
    // Back to what the device says: from then on it follows the device again.
    if (dark === device.matches) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, chosen)
  } catch {
    // See above.
  }
  if (dark === device.matches) chosen = null
  changed()
}

device.addEventListener('change', changed)
export const useDark = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), isDark)
