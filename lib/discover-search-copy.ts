/** Add a public city to a search title without repeating it when the host already used it. */
export function localSearchTitle(name: string, city?: string | null): string {
  const place = city?.trim()
  if (!place) return name
  const words = (value: string) => value.toLocaleLowerCase('en-US').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const location = words(place)
  if (!location || ` ${words(name)} `.includes(` ${location} `)) return name
  return `${name} in ${place}`
}

export function searchDescription(value: string | null, fallback: string): string {
  const text = value?.replace(/\s+/g, ' ').trim() || fallback
  if (text.length <= 155) return text
  const clipped = text.slice(0, 152).trimEnd()
  const lastSpace = clipped.lastIndexOf(' ')
  return `${lastSpace >= 120 ? clipped.slice(0, lastSpace) : clipped}…`
}

/** An event's search snippet (SCAN-1567). A host's description is often one short line ("Yoga with
 *  kittens."), and every date of a series shared it word for word, so 241 sitemap pages carried a
 *  duplicate description and none said when or where. A dated page now opens with its day and town;
 *  a series anchor (its stored start is the first meeting, not the next) opens with the town alone.
 *  Unclipped: the page passes it through searchDescription, which keeps it to one 155-char line. */
export function eventSearchDescription(input: {
  description: string | null
  fallback: string
  day?: string | null
  city?: string | null
}): string {
  const body = input.description?.replace(/\s+/g, ' ').trim() || input.fallback
  const day = input.day?.trim()
  const city = input.city?.trim()
  const where = city && !` ${body.toLocaleLowerCase('en-US')} `.includes(city.toLocaleLowerCase('en-US')) ? city : ''
  const lead = day ? `${day}${where ? ` in ${where}` : ''}. ` : where ? `In ${where}. ` : ''
  return `${lead}${body}`
}
