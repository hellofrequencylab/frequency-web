// LABELS (owner 2026-12-15: "Fixed fields plus Labels"). A label is a short free word a team puts on a
// project or a to-do; there is no list to manage. This is the one place that decides what a label may
// be, so the project door and the to-do door cannot disagree.

/** How many labels one project or to-do carries. */
export const MAX_LABELS = 8
/** How long one label may be. */
export const MAX_LABEL_LENGTH = 24

/** The labels a write will store: trimmed, one space between words, no repeats (case ignored, first
 *  spelling kept), capped in length and count. Anything that is not a list of words gives none. */
export function cleanLabels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const label = item.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH).trim()
    const key = label.toLowerCase()
    if (!label || seen.has(key)) continue
    seen.add(key)
    out.push(label)
    if (out.length === MAX_LABELS) break
  }
  return out
}
