import '@fontsource-variable/commissioner/wght.css'
import './style.css'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { companyIn } from './companies.ts'
import { arrive } from './count.ts'
import { Greeting } from './Greeting.tsx'
import { loadFont } from './letters.ts'
import { repaint } from './paint.ts'
import { paintPage } from './theme.ts'

/** The New Year pages are always at night. */
const greeting = 'greeting' in document.documentElement.dataset
paintPage(greeting || undefined)

// Safari runs plain http pages without fast machine code since iOS 27, and a throw then takes seconds to plan.
if (location.protocol === 'http:' && location.hostname.endsWith('kaonis.com')) {
  location.protocol = 'https:'
  await new Promise(() => {}) // this page is on its way out, so it shouldn't start
}

const lang = document.documentElement.lang === 'el' ? 'el' : 'en'
arrive(greeting ? lang : null)

// The letters on the table are drawn with this font, so it has to be here first.
await Promise.allSettled([loadFont('A'), loadFont('Ω')])
const company = greeting ? companyIn(location.search) : null
if (company) repaint(company.colours)
createRoot(document.getElementById('root')!).render(greeting ? <Greeting lang={lang} company={company} /> : <App />)
