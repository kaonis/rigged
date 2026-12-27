import { useEffect, useRef } from 'react'
import { Counted } from './Counted.tsx'
import type { Kind } from './engine/rust.ts'
import type { Lang } from './lang.ts'
import { TALK } from './talk.ts'

export type Counts = Record<Kind, number>

type Props = {
  lang: Lang
  open: boolean
  onclose: () => void
  /** What the blocks did in the rigged throw on the table, if there is one. */
  counts: Counts | null
  /** Shows the same throw without cheating. */
  onhonest: () => void
}

const blocks = (n: number) => `${n} ${n === 1 ? 'block' : 'blocks'}`

export function How({ lang, open, onclose, counts, onhonest }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open && !dialog.current!.open) dialog.current!.showModal()
    if (!open) dialog.current!.close()
  }, [open])

  return (
    <dialog ref={dialog} className="how" aria-labelledby="how" onClose={onclose} onClick={(e) => e.target === e.currentTarget && onclose()}>
      <article>
        <header>
          <h2 id="how">{TALK[lang].how}</h2>
          <button type="button" onClick={onclose}>
            {TALK[lang].close}
          </button>
        </header>
        {lang === 'el' ? <Greek counts={counts} onhonest={onhonest} /> : <English counts={counts} onhonest={onhonest} />}
      </article>
    </dialog>
  )
}

function English({ counts, onhonest }: Pick<Props, 'counts' | 'onhonest'>) {
  return (
    <>
      <p className="lead">The ending is rigged. The physics isn’t.</p>

      <h3>Real throws</h3>
      <p>
        A physics engine threw cubes across an empty table and recorded them: 3,000 short hops, 500 long ones and 400 pairs that crash in mid-air. None was aimed at a letter. Throws that
        ended badly, for example with a cube left leaning, were dropped.
      </p>

      <h3>The trick</h3>
      <p>
        When you press Smash, the page takes about half a second to pick a recording for every block, so that together they land as your name. It may turn a recording, mirror it and choose
        when and where it starts. It never bends one or steers a block, and slow motion slows everything at once. Blocks only touch if they were recorded touching.
      </p>
      <p>
        The colour is rigged too. All blocks are painted alike, with a different colour on each side. The page only picks recordings that roll a block onto the side you asked for. Without
        cheating, about one in six gets it right. Wood and glass share the same recordings. Only the look and the sound change.
      </p>

      <h3>What you may have missed</h3>
      <p>Some blocks fly in from outside the picture and others leave it. The ball doesn’t push them. It sets them off, and they stay clear of it.</p>
      <p>Drag across the table after a throw to turn back time and look closer. Hearts and stars work too: type ❤️ or ⭐.</p>
      {counts && (
        <p>
          In the throw on your table, {blocks(counts.hop)} hopped over from the last name, {counts.in} flew in alone, {counts.crash} crashed into each other on the way in, and {counts.out}{' '}
          left.
        </p>
      )}

      <h3>See for yourself</h3>
      <p>The same ball falls on the same blocks again, but now every block gets a random kick and can hit any other, in live physics.</p>
      {counts && (
        <button type="button" className="smash" onClick={onhonest}>
          {TALK.en.honest}
        </button>
      )}

      <h3>1,000 test throws in a row</h3>
      <dl>
        <dt>Places in the letters that got a block</dt>
        <dd>99.7%</dd>
        <dt>Blocks that strayed from their recording</dt>
        <dd>0</dd>
        <dt>Deepest that one block sank into another</dt>
        <dd>3.9%</dd>
      </dl>

      <h3>Built with</h3>
      <p>
        The choosing and the physics are written in Rust and run as WebAssembly in background workers. The page is React and TypeScript, drawn with three.js, with Rapier as the physics
        engine. One plan takes 74{'\u00a0'}ms on my Mac, so the page makes several and keeps the best. My first version, in JavaScript, took 118{'\u00a0'}ms and checked less.
      </p>
      <p>
        The name you type isn’t sent anywhere. It’s only in the link, after the #. A message of several words is written in code there, so the link doesn’t spoil it. Anyone with the link can still
        open it.
      </p>
      <Counted lang="en" />
      <p>
        Made by <a href="https://harry.kaonis.com">Harry Kaonis</a>. <a href="https://github.com/kaonis/rigged">Read the code</a> or the <a href="licences.txt">licences</a>.
      </p>
    </>
  )
}

function Greek({ counts, onhonest }: Pick<Props, 'counts' | 'onhonest'>) {
  return (
    <>
      <p className="lead">Το τέλος είναι στημένο. Η φυσική όχι.</p>

      <h3>Αληθινές βολές</h3>
      <p>
        Ένα physics engine πέταξε κύβους σε ένα άδειο τραπέζι και τους κατέγραψε: 3.000 μικρά πηδήματα, 500 μεγάλα και 400 ζευγάρια που τρακάρουν στον αέρα. Κανένα δεν σημάδευε κάποιο
        γράμμα. Όσα δεν είχαν καλό τέλος, για παράδειγμα επειδή ένας κύβος έμεινε να γέρνει, κόπηκαν.
      </p>

      <h3>Το κόλπο</h3>
      <p>
        Μόλις πατήσεις το κόκκινο κουμπί, η σελίδα διαλέγει σε μισό δευτερόλεπτο περίπου μια καταγραφή για κάθε τουβλάκι, ώστε όλα μαζί να σχηματίσουν το όνομά σου. Μπορεί να γυρίσει μια
        καταγραφή, να την καθρεφτίσει και να διαλέξει πού και πότε ξεκινάει. Ποτέ δεν την παραμορφώνει και ποτέ δεν κατευθύνει ένα τουβλάκι, και το slow motion επιβραδύνει τα πάντα μαζί. Τα τουβλάκια
        ακουμπάνε μεταξύ τους μόνο αν ακουμπούσαν και στην καταγραφή.
      </p>
      <p>
        Και το χρώμα είναι στημένο. Όλα τα τουβλάκια είναι βαμμένα ίδια, με άλλο χρώμα σε κάθε πλευρά. Η σελίδα διαλέγει μόνο καταγραφές που φέρνουν από πάνω την πλευρά που ζήτησες. Χωρίς
        κόλπα, το πετυχαίνει περίπου ένα στα έξι. Το ξύλο και το γυαλί έχουν τις ίδιες καταγραφές. Αλλάζουν μόνο η εμφάνιση και ο ήχος.
      </p>

      <h3>Τι μπορεί να σου ξέφυγε</h3>
      <p>Μερικά τουβλάκια μπαίνουν στην εικόνα απ’ έξω και άλλα φεύγουν. Η μπάλα δεν τα σπρώχνει. Τους δίνει το σύνθημα, κι εκείνα δεν την ακουμπάνε.</p>
      <p>Μετά από μια βολή, σύρε πάνω στο τραπέζι για να γυρίσεις τον χρόνο πίσω και να δεις καλύτερα. Πιάνουν και οι καρδιές και τα αστέρια: γράψε ❤️ ή ⭐.</p>
      {counts && (
        <p>
          Στη βολή που βλέπεις: {counts.hop} με πήδημα από το προηγούμενο όνομα, {counts.in} απ’ έξω, {counts.crash} με τρακάρισμα στον αέρα, και {counts.out} εκτός εικόνας.
        </p>
      )}

      <h3>Δες τη διαφορά</h3>
      <p>Η ίδια μπάλα πέφτει στα ίδια τουβλάκια, αλλά τώρα το καθένα παίρνει μια τυχαία σπρωξιά και μπορεί να χτυπήσει όποιο άλλο βρει μπροστά του, με live φυσική.</p>
      {counts && (
        <button type="button" className="smash" onClick={onhonest}>
          {TALK.el.honest}
        </button>
      )}

      <h3>1.000 δοκιμαστικές βολές στη σειρά</h3>
      <dl>
        <dt>Θέσεις στα γράμματα που γέμισαν</dt>
        <dd>99,7%</dd>
        <dt>Τουβλάκια που ξέφυγαν από την καταγραφή τους</dt>
        <dd>0</dd>
        <dt>Πόσο μπήκε, το πολύ, ένα τουβλάκι μέσα σε άλλο</dt>
        <dd>3,9%</dd>
      </dl>

      <h3>Από μέσα</h3>
      <p>
        Οι επιλογές και η φυσική είναι γραμμένες σε Rust και τρέχουν ως WebAssembly σε background workers. Η σελίδα είναι σε React και TypeScript, τα γραφικά σε three.js, και το physics engine
        είναι το Rapier. Ένα πλάνο θέλει 74{'\u00a0'}ms στο Mac μου, οπότε η σελίδα φτιάχνει αρκετά και κρατάει το καλύτερο. Η πρώτη μου έκδοση, σε JavaScript, ήθελε 118{'\u00a0'}ms και έλεγχε
        λιγότερα.
      </p>
      <p>
        Το όνομα που γράφεις δεν στέλνεται πουθενά. Υπάρχει μόνο στο link, μετά το #. Τα μηνύματα με πολλές γραμμές γράφονται εκεί κωδικοποιημένα, για να μη χαλάει το link την έκπληξη. Όποιος έχει το
        link μπορεί πάντως να το ανοίξει.
      </p>
      <Counted lang="el" />
      <p>
        Από: <a href="https://harry.kaonis.com">Harry Kaonis</a>. <a href="https://github.com/kaonis/rigged">Ο κώδικας</a> και οι <a href="licences.txt">άδειες</a>.
      </p>
    </>
  )
}
