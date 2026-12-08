// THE FREE-TEXT VENUE LINE, READ INTO PostalAddress PARTS (SCAN-1563).
//
// SCAN-867 let a visible-address event with empty venue parts publish its free-text line
// (events.location) as the Place. It put the WHOLE line in `streetAddress`, so production published
// "Encinitas Viewpoint Park" (a name, no street at all) and "Project Social, 24040 Camino Del Avion
// Ste J, Dana Point, CA 92629" (a venue, a street, a town, a state and a ZIP in one field) as street
// addresses. This splits the line conservatively:
//
//   - no street number anywhere: the line is the venue NAME, and there is no street;
//   - a segment that starts with a number is the street; the digit-free segments before it are the
//     venue name; after it come the town, then "ST 12345" (region and ZIP), then an optional "USA".
//
// Anything it cannot place stays where the old reading put it rather than being guessed at. A
// country is only read when the line says it, or when the line names California with a US ZIP.
//
// PURE: no Supabase, no React, no Next. Tested in venue-line.test.ts.

export type VenueLineParts = {
  name: string | null
  street: string | null
  locality: string | null
  region: string | null
  postalCode: string | null
  country: string | null
}

const STREET_START = /^\d+[A-Za-z]?(?:-\d+)?\s+\S/
const ZIP = '(\\d{5}(?:-\\d{4})?)'
const STATE_ZIP = new RegExp(`^([A-Za-z]{2}|California)(?:\\s+${ZIP})?$`)
const TOWN_STATE_ZIP = new RegExp(`^(.*\\D)\\s+([A-Z]{2}|California)\\s+${ZIP}$`)
const ZIP_ONLY = new RegExp(`^${ZIP}$`)
const COUNTRY_US = /^(usa|us|u\.s\.a?\.?|united states(?: of america)?)$/i
const hasDigit = (s: string) => /\d/.test(s)

const region = (r: string) => (r.toLowerCase() === 'california' ? 'CA' : r.toUpperCase())

export function parseVenueLine(line: string | null | undefined): VenueLineParts | null {
  const text = typeof line === 'string' ? line.trim() : ''
  if (!text) return null
  const empty: VenueLineParts = { name: null, street: null, locality: null, region: null, postalCode: null, country: null }
  const segments = text.split(',').map((s) => s.trim()).filter(Boolean)
  const streetAt = segments.findIndex((s) => STREET_START.test(s))
  // No street number: whatever the host typed names the place. It is never a streetAddress.
  if (streetAt < 0) return { ...empty, name: text }

  const lead = segments.slice(0, streetAt)
  const name = lead.length && !lead.some(hasDigit) ? lead.join(', ') : null
  const streetParts = [segments[streetAt]]
  const rest = segments.slice(streetAt + 1)
  const out: VenueLineParts = { ...empty, name }

  if (rest.length && COUNTRY_US.test(rest[rest.length - 1])) {
    out.country = 'US'
    rest.pop()
  }
  const last = rest[rest.length - 1]
  let m: RegExpMatchArray | null
  if (last && (m = last.match(STATE_ZIP))) {
    out.region = region(m[1])
    out.postalCode = m[2] ?? null
    rest.pop()
  } else if (last && (m = last.match(TOWN_STATE_ZIP))) {
    out.locality = m[1].trim()
    out.region = region(m[2])
    out.postalCode = m[3]
    rest.pop()
  } else if (last && (m = last.match(ZIP_ONLY))) {
    out.postalCode = m[1]
    rest.pop()
  }
  if (!out.locality && rest.length && !hasDigit(rest[rest.length - 1])) out.locality = rest.pop()!
  // Whatever is left between the street and the town ("Suite 200") belongs to the street.
  streetParts.push(...rest)
  out.street = streetParts.join(', ')
  if (!out.country && out.region === 'CA' && out.postalCode) out.country = 'US'
  return out
}
