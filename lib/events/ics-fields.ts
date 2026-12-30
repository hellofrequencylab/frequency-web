// Browser-safe event formatting. Keep feed readers and recurrence orchestration in ics.ts.
/** Format a Date's UTC parts as a LOCAL ICS timestamp: YYYYMMDDTHHMMSS (no Z). Used for the
 *  TZID-form DTSTART/DTEND/EXDATE of a recurring VEVENT, where the Date carries the stored
 *  wall-clock AS its UTC parts (the parts already ARE the event-local time). */
export function icsLocalStamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    'T' +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds())
  )
}

/** Format a JS Date as an ICS UTC timestamp: YYYYMMDDTHHMMSSZ. */
export function icsStamp(d: Date): string {
  return icsLocalStamp(d) + 'Z'
}

/** Escape a text value per RFC 5545 §3.3.11: backslash, semicolon, comma, newline. Any line break
 *  (CRLF, lone LF, OR lone CR) collapses to a literal `\n` so a malicious title/description can never
 *  smuggle a raw line ending that a lenient parser would treat as a new property or VEVENT. */
export function icsEscape(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
}

/** Fold a content line at 75 octets per RFC 5545 §3.1 (continuation lines start with a space).
 *  Our payload is ASCII/punctuation-heavy so a 75-CHAR split approximates the octet rule closely. */
export function foldLine(line: string): string {
  if (line.length <= 75) return line
  const chunks: string[] = []
  let i = 0
  while (i < line.length) {
    chunks.push(line.slice(i, i + 75))
    i += 75
  }
  return chunks.join('\r\n ')
}

/** The fields one VEVENT block needs. Two forms, keyed by `tzid`:
 *  - `tzid` ABSENT (one-off / masked): `start`/`end` are TRUE instants (via icsEventInstants),
 *    stamped as UTC (`DTSTART:...Z`).
 *  - `tzid` SET (recurring anchor): `start`/`end` are the stored wall-clock parts (via
 *    icsLocalWallTimes), stamped as `DTSTART;TZID=<tzid>:...` so the client expands the RRULE in the
 *    event's zone (DST-correct). The calendar MUST then include a VTIMEZONE for the zone —
 *    renderCalendar's `tzids` handles that.
 *  Optional text fields are omitted when absent so a masked feed can drop the venue/description. */
export interface VeventFields {
  uid: string
  start: Date
  end: Date
  summary: string
  url?: string | null
  location?: string | null
  description?: string | null
  rrule?: string | null
  /** Resolved IANA zone for the LOCAL-time recurring form (see above). Pass resolveZone(row.time_zone)
   *  alongside `rrule`; leave unset for the one-off UTC form. */
  tzid?: string | null
  /** Occurrences to SUBTRACT from the RRULE expansion — cancelled or deleted dates the client must not
   *  resurrect. Each becomes one `EXDATE` line after the RRULE, in the SAME form as DTSTART (RFC 5545
   *  §3.8.5.1 requires the forms to match): wall-clock Dates + TZID when `tzid` is set (what
   *  computeFeedExdates returns), true UTC instants otherwise. Only meaningful alongside `rrule`;
   *  ignored (harmless) on a one-off VEVENT. */
  exdates?: Date[] | null
  cancelled?: boolean
  /** A whole day with no clock time, taken from `start`'s UTC date. A phone then draws it along the top of the
   *  day, in any zone, where noon UTC drew it at 4am in California. One-off VEVENTs only. */
  allDay?: boolean
  /** A hold that is not confirmed yet: written STATUS:TENTATIVE so a calendar app draws it dashed or
   *  faint. Cancelled wins when both are set. */
  tentative?: boolean
}

/** Build one VEVENT block (BEGIN..END) as an array of already-folded lines. DTSTAMP is stamped from
 *  `now` (defaulted, injectable for deterministic tests). */
export function buildVevent(ev: VeventFields, now: Date = new Date()): string[] {
  const tzid = ev.tzid || null
  const day = ev.allDay && !ev.rrule ? icsStamp(ev.start).slice(0, 8) : null
  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:${ev.uid}@frequency`,
    `DTSTAMP:${icsStamp(now)}`,
    // TZID form (recurring): the stored wall-clock parts in the event's zone, so the client expands
    // the series locally and DST never shifts the hour. UTC form (one-off): the true instant.
    // Day form: no DTEND, which RFC 5545 reads as that one day.
    day ? `DTSTART;VALUE=DATE:${day}` : tzid ? foldLine(`DTSTART;TZID=${tzid}:${icsLocalStamp(ev.start)}`) : `DTSTART:${icsStamp(ev.start)}`,
    ...(day ? [] : [tzid ? foldLine(`DTEND;TZID=${tzid}:${icsLocalStamp(ev.end)}`) : `DTEND:${icsStamp(ev.end)}`]),
    foldLine(`SUMMARY:${icsEscape(ev.summary)}`),
  ]
  // RRULE carries the recurrence cadence (structured value, no text escaping); a client expands the
  // series from DTSTART, so the single VEVENT becomes the whole run.
  if (ev.rrule) lines.push(`RRULE:${ev.rrule}`)
  // EXDATE subtracts specific occurrences from the RRULE expansion (RFC 5545 §3.8.5.1) — one line per
  // cancelled/missing date, in the SAME form as DTSTART (TZID local or UTC) so it actually matches
  // the instants the client generated. Emit after RRULE so a parser reads them as exceptions to the
  // just-declared recurrence.
  if (ev.exdates && ev.exdates.length) {
    for (const ex of ev.exdates) {
      if (Number.isNaN(ex.getTime())) continue
      lines.push(tzid ? foldLine(`EXDATE;TZID=${tzid}:${icsLocalStamp(ex)}`) : `EXDATE:${icsStamp(ex)}`)
    }
  }
  if (ev.url) lines.push(foldLine(`URL:${icsEscape(ev.url)}`))
  if (ev.location) lines.push(foldLine(`LOCATION:${icsEscape(ev.location)}`))
  if (ev.description) lines.push(foldLine(`DESCRIPTION:${icsEscape(ev.description)}`))
  if (ev.cancelled) lines.push('STATUS:CANCELLED')
  else if (ev.tentative) lines.push('STATUS:TENTATIVE')
  lines.push('END:VEVENT')
  return lines
}
