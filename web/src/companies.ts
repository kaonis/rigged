/** Greetings in a company's own colours: /2027?for=brikolino. An unknown company gets the ordinary greeting. */
import type { Lang } from './lang.ts'

/** `blocks` is the name with a space where it may go on in a second row. `colours` are in the order of `SIDES`, which is also the rainbow from left to right. */
export type Company = { name: string; blocks: string; colours: string[]; example?: true }

export const COMPANIES: Record<string, Company> = {
  // Invented, to show what a company gets.
  brikolino: { name: 'Brikolino', blocks: 'Briko lino', colours: ['#00a88f', '#19c9ad', '#7fecd2', '#f2fff9', '#ffe27a', '#ffb703'], example: true },
}

export function companyIn(search: string): (Company & { key: string }) | null {
  const key = new URLSearchParams(search).get('for')?.toLowerCase() ?? ''
  return Object.hasOwn(COMPANIES, key) ? { key, ...COMPANIES[key] } : null
}

const SUBJECT = { en: 'A card in our company’s colours', el: 'Κάρτα στα χρώματα της εταιρείας μας' }
/** Starts an email. Nothing is sent from here. */
export const orderLink = (lang: Lang) => `mailto:harry@kaonis.com?subject=${encodeURIComponent(SUBJECT[lang])}`
