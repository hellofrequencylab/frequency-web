// WHEN A SEND STOPS AT A LIMIT, SAY WHO WAS LEFT OUT (LIVE-4644). A Space may email 500 people a day and
// its plan's number a month. A longer list used to stop there and report only the people it reached, so an
// owner with 800 guests read "Sent to 500 people" and nothing about the rest. PURE: client and server.

/** One sentence for the people a send never tried, or an empty string when it tried everyone. */
export function notReachedNote(count: number | undefined): string {
  if (!count || count <= 0) return ''
  return ` ${count.toLocaleString('en-US')} more ${count === 1 ? 'was' : 'were'} not emailed, because this space reached its sending limit. Reach them another way, or email them when the limit resets.`
}
