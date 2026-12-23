import type * as React from 'react'

/**
 * The kit head's serif accent (design_handoff/frequency/templates/members: "Events <span class="serif">near
 * you.</span>", "Your <span class="serif">Circles.</span>"). A plain string title gets one: the trailing run
 * of capitalised words when it follows a lowercase word ("Events in <serif>North County San Diego</serif>"),
 * otherwise the last word ("Spaces you <serif>run</serif>"). One-word titles stay plain, like the design's
 * "Settings". The words and their order never change, so the h1's text (and every test that reads it) is the
 * same string. A title passed as JSX is the caller's own lockup and is drawn as given.
 */
export function accentTitle(title: React.ReactNode): React.ReactNode {
  if (typeof title !== 'string') return title
  const words = title.trim().split(/\s+/)
  if (words.length < 2) return title
  const capital = (w: string) => /^[A-Z]/.test(w)
  let start = words.length - 1
  while (start > 0 && capital(words[start - 1])) start--
  const cut = start > 0 && capital(words[start]) && !capital(words[start - 1]) ? start : words.length - 1
  return (
    <>
      {words.slice(0, cut).join(' ')} <span className="serif">{words.slice(cut).join(' ')}</span>
    </>
  )
}
