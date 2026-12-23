// WHAT AN RSVP REALLY BECAME (LIVE-4716). Pressing Go asks for a seat; the row may come back as a
// waitlist place (the event was full) or as a request (the host says yes to each guest). Every quick
// Go button reads its label and its message from here, so none of them says "Going" for either.

export type EventAnswer = 'going' | 'waitlist' | 'asked' | 'maybe' | 'not_going'

/** The viewer's own `event_rsvps` row as an answer. An unapproved request is stored as status 'going'. */
export function answerFromRow(row: { status: string; approval_status?: string | null } | null | undefined): EventAnswer | null {
  if (!row) return null
  if (row.status === 'going' || row.status === 'waitlist') {
    if (row.approval_status === 'pending') return 'asked'
    return row.status
  }
  return row.status === 'maybe' || row.status === 'not_going' ? row.status : null
}

/** They said yes, whatever came of it: pressing again steps back out. */
export function saidYes(a: EventAnswer | null | undefined): a is 'going' | 'waitlist' | 'asked' {
  return a === 'going' || a === 'waitlist' || a === 'asked'
}

export const YES_LABEL = { going: 'Going', waitlist: 'On waitlist', asked: 'Asked to join' } as const

/** The full sentence for a yes that did not become a seat; null when it did. */
export function notSeatedLine(a: EventAnswer): string | null {
  if (a === 'waitlist') return 'This one is full. You’re on the waitlist, and we’ll tell you if a spot opens.'
  if (a === 'asked') return 'You asked to join. The host says yes to each guest.'
  return null
}
