import type { AiSuggestion } from './ai'
import type { ColumnMapping, MappingChoice } from './types'

/** Only propose a change for a single known column with one unambiguous suggestion.
 * Keep the person's selections intact, including edits made while Vera was working. */
export function columnOffers(mapping: Pick<ColumnMapping, 'header' | 'target' | 'reason'>[], suggestions: AiSuggestion[]) {
  const options = new Map<string, MappingChoice>()
  const seen = new Set<string>()
  for (const { header, target } of suggestions) {
    if (seen.has(header)) options.delete(header)
    else options.set(header, target)
    seen.add(header)
  }
  const offered = new Map<string, MappingChoice>()
  const known = new Set<string>()
  for (const { header, reason, target } of mapping) {
    const next = options.get(header)
    if (known.has(header)) offered.delete(header)
    else if (next && next !== target && reason !== 'manual') offered.set(header, next)
    known.add(header)
  }
  return offered
}
