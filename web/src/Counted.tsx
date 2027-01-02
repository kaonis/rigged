/** Says what is counted, and lets the visitor turn it off. */
import { useEffect, useState } from 'react'
import { asksNot, counted, counts, setCounted } from './count.ts'
import type { Lang } from './lang.ts'

const SAY = {
  en: {
    title: 'What is counted',
    what: () => 'We count visits, sources, country, device type, page language, active time, actions and errors. Only totals. No cookies, and nothing that says who you are. What you type is never sent.',
    asked: () => 'Your browser asks sites not to count you, so this one doesn’t.',
    stop: 'Don’t count my visits',
    go: 'Count my visits',
    stopped: () => 'Your visits aren’t counted.',
  },
  el: {
    title: 'Τι μετράει η σελίδα',
    what: (polite: boolean) =>
      `Μετράμε συνολικά επισκέψεις, πηγές, χώρα, είδος συσκευής, γλώσσα σελίδας, χρόνο δραστηριότητας, ενέργειες και σφάλματα. Χωρίς cookies και χωρίς τίποτα που να δείχνει ποιος ${polite ? 'είστε. Ό,τι γράφετε' : 'είσαι. Ό,τι γράφεις'} δεν στέλνεται πουθενά.`,
    asked: (polite: boolean) => `Ο browser ${polite ? 'σας' : 'σου'} ζητάει να μη μετριέται η επίσκεψη, οπότε δεν μετριέται.`,
    stop: 'Να μη μετράει η επίσκεψή μου',
    go: 'Να μετράει η επίσκεψή μου',
    stopped: (polite: boolean) => `Η επίσκεψή ${polite ? 'σας' : 'σου'} δεν μετριέται.`,
  },
}

export function Counted({ lang, polite = false }: { lang: Lang; polite?: boolean }) {
  const [on, setOn] = useState(counted)
  useEffect(() => {
    const sync = () => setOn(counted())
    addEventListener('storage', sync)
    return () => removeEventListener('storage', sync)
  }, [])
  if (!counts()) return null
  const say = SAY[lang]
  return (
    <section className="counted">
      <h3>{say.title}</h3>
      <p>{say.what(polite)}</p>
      <p role="status">{asksNot() ? say.asked(polite) : on ? '' : say.stopped(polite)}</p>
      {!asksNot() && (
        <button type="button" className="quiet" onClick={() => (setCounted(!on), setOn(counted()))}>
          {on ? say.stop : say.go}
        </button>
      )}
    </section>
  )
}
