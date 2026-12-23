/** A Circle's About as it reads right beside the Circle's name.
 *
 *  The create wizard keeps every word a Host typed, and its first answer is often the name itself, so an
 *  About can open with a line that only repeats the name. The stored words stay theirs; a card or the
 *  opening post skips that one line. An About that is nothing but the name reads as no About. PURE. */
export function aboutBesideName(name: string, about: string | null | undefined): string | null {
  const text = about?.trim()
  if (!text) return null
  const [first, ...rest] = text.split('\n')
  const same = (s: string) => s.trim().replace(/[.!]+$/, '').toLowerCase()
  if (same(first) !== same(name)) return text
  return rest.join('\n').trim() || null
}
