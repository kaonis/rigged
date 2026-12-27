/** All the words of a finished message, or as many of the last ones as there is room for. */
import { useLayoutEffect, useRef } from 'react'

export function Whole({ words }: { words: string[] }) {
  const line = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const box = line.current!
    const parts = [...box.children] as HTMLElement[]
    const fit = () => {
      for (const part of parts) part.hidden = false
      box.className = 'whole'
      // The style sheet says how many lines there may be.
      for (const part of parts.slice(0, -1)) {
        if (box.scrollHeight <= box.clientHeight + 1) break
        part.hidden = true
        box.className = 'whole cut'
      }
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  })

  return (
    <span className="whole" ref={line}>
      {words.map((word, i) => (
        <span key={i}>
          {/* A line may break after the slash, never inside HAPPY BIRTHDAY. */}
          <span>{i < words.length - 1 ? `${word} /` : word}</span>
          {i < words.length - 1 && ' '}
        </span>
      ))}
    </span>
  )
}
