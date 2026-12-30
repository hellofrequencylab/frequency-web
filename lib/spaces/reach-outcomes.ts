// Aggregate only. An action can follow one channel at most. No raw identifiers leave this fold.
type Scan = { qr_code_id?: string; profile_id: string | null; scanned_at: string; medium: string; qr_codes?: { slug: string; title: string } | null }
type Reservation = { id?: string; member_profile_id: string | null; created_at: string; status: string }
type Stamp = { profile_id: string; created_at: string; kind: string; visit_day: string }
type BookingTouchRow = { source: string; context: unknown }
type Channel = 'qr' | 'nfc'
type Touch = { at: number; channel: Channel; slug: string }
type CodeOutcome = { slug: string; title: string; scans: number; bookings: number | null }
const channels: Channel[] = ['qr', 'nfc']

export function reachOutcomes(scans: Scan[], bookings: Reservation[] | null, stamps: Stamp[] | null, receipts: BookingTouchRow[] = []): {
  codes?: CodeOutcome[]
  channel: Channel; scans: number; anonymous: number; signedIn: number | null
  bookings: number | null; visits: number | null; returned: number | null
}[] {
  const codes = { qr: new Map<string, CodeOutcome>(), nfc: new Map<string, CodeOutcome>() }
  const byPerson = new Map<string, Touch[]>()
  const counts = { qr: 0, nfc: 0 }
  const anonymous = { qr: 0, nfc: 0 }
  const readers = { qr: new Set<string>(), nfc: new Set<string>() }
  for (const scan of scans) {
    if (scan.medium !== 'nfc' && scan.medium !== 'qr') continue
    const channel = scan.medium
    counts[channel]++
    const slug = scan.qr_codes?.slug ?? ''
    if (slug) {
      const group = codes[channel]
      const code = group.get(slug) ?? { slug, title: scan.qr_codes?.title ?? '', scans: 0, bookings: bookings ? 0 : null }
      code.scans++
      group.set(slug, code)
    }
    const member = scan.profile_id
    if (!member) {
      anonymous[channel]++
      continue
    }
    readers[channel].add(member)
    const list = byPerson.get(member) ?? []
    const at = Date.parse(scan.scanned_at)
    if (!Number.isFinite(at)) continue
    list.push({ at, channel, slug })
    byPerson.set(member, list)
  }
  for (const list of byPerson.values()) list.sort((a, b) => a.at - b.at || a.channel.localeCompare(b.channel) || (a.slug > b.slug ? 1 : a.slug < b.slug ? -1 : 0))
  function lastTouch(member: string | null, date: string): Touch | null {
    if (!member) return null
    const when = Date.parse(date)
    const list = byPerson.get(member)
    if (!list || !Number.isFinite(when)) return null
    // Find the full tie in logarithmic time, including long runs of repeated scans.
    function bound(at: number, inclusive: boolean) {
      let lo = 0
      let hi = list!.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        const value = list![mid].at
        if (value < at || (inclusive && value === at)) lo = mid + 1
        else hi = mid
      }
      return lo
    }
    const last = list[bound(when, true) - 1]
    if (!last) return null
    const first = list[bound(last.at, false)]
    if (first.channel !== last.channel) return null
    // Same channel but two simultaneous codes: count the channel and leave the code unknown.
    return first.slug === last.slug ? last : { ...last, slug: '' }
  }
  // A signed booking receipt applies to guests only. A signed-in account uses its
  // own scans. Require the Space's scan record too. The resolver writes it
  // asynchronously, so the ledger timestamp may trail the scan by a few seconds.
  const guest = guestBookingTouches(scans, receipts)
  const reservations = { qr: 0, nfc: 0 }
  for (const row of bookings ?? []) {
    if (row.status !== 'confirmed') continue
    const member = lastTouch(row.member_profile_id, row.created_at)
    const receipt = !row.member_profile_id && row.id ? guest.get(row.id) : undefined
    const age = receipt ? Date.parse(row.created_at) - receipt.at : NaN
    const guestTouch = age >= 0 && age <= 86_400_000 ? receipt : undefined
    const touch = member ?? guestTouch
    if (!touch) continue
    reservations[touch.channel]++
    const code = codes[touch.channel].get(touch.slug)
    if (code && code.bookings !== null) code.bookings++
  }
  const visits = { qr: 0, nfc: 0 }
  const returns = { qr: new Set<string>(), nfc: new Set<string>() }
  const visited = new Map<string, Set<string>>()
  for (const row of [...(stamps ?? [])].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    if (row.kind !== 'visit' || !row.profile_id) continue
    const channel = lastTouch(row.profile_id, row.created_at)?.channel
    if (!channel) continue
    const days = visited.get(row.profile_id) ?? new Set<string>()
    if (days.has(row.visit_day)) continue
    days.add(row.visit_day)
    visited.set(row.profile_id, days)
    visits[channel]++
    // Attribute a return once, to the channel preceding the second distinct visit day.
    if (days.size === 2) returns[channel].add(row.profile_id)
  }
  return channels.map((channel) => ({
    channel,
    ...(codes[channel].size ? { codes: [...codes[channel].values()].sort((a, b) =>
      (b.bookings ?? 0) - (a.bookings ?? 0) || b.scans - a.scans || a.slug.localeCompare(b.slug),
    ) } : {}),
    scans: counts[channel],
    anonymous: anonymous[channel],
    signedIn: readers[channel].size,
    bookings: bookings ? reservations[channel] : null,
    visits: stamps ? visits[channel] : null,
    returned: stamps ? returns[channel].size : null,
  }))
}

function guestBookingTouches(scans: Scan[], receipts: BookingTouchRow[]) {
  const touches = new Map<string, Touch | null>()
  if (!receipts.length) return touches
  const witnessed = new Map<string, number[]>()
  const slugs = new Map<string, string>()
  for (const row of scans) {
    if (row.profile_id || !row.qr_code_id || !row.qr_codes?.slug) continue
    const key = row.medium + ':' + row.qr_code_id
    const times = witnessed.get(key) ?? []
    times.push(Date.parse(row.scanned_at))
    witnessed.set(key, times)
    slugs.set(key, row.qr_codes.slug)
  }
  for (const times of witnessed.values()) times.sort((a, b) => a - b)
  for (const { source, context } of receipts) {
    if ((source !== 'qr' && source !== 'nfc') || !context || typeof context !== 'object') continue
    const { bookingId, codeId, at } = context as Record<string, unknown>
    if (typeof bookingId !== 'string' || typeof codeId !== 'string' || typeof at !== 'number' || !Number.isSafeInteger(at)) continue
    const key = source + ':' + codeId
    const times = witnessed.get(key)
    const slug = slugs.get(key)
    if (!times || !slug) continue
    let lo = 0
    let hi = times.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (times[mid] < at - 5_000) lo = mid + 1
      else hi = mid
    }
    if (lo === times.length || times[lo] > at + 60_000) continue
    touches.set(bookingId, touches.has(bookingId) ? null : { at, channel: source, slug })
  }
  return touches
}

/** All three sources use the same inclusive start and exclusive end. Keep
 * unavailable outcomes blank, even if one source returns malformed rows. */
export function reachOutcomesInWindow(
  scans: Scan[],
  bookings: Reservation[] | null,
  stamps: Stamp[] | null,
  from: string,
  until: string,
  receipts: BookingTouchRow[] = [],
) {
  const start = Date.parse(from)
  const end = Date.parse(until)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null
  const within = (value: string) => {
    const time = Date.parse(value)
    return time >= start && time < end
  }
  if (scans.some(row => !Number.isFinite(Date.parse(row.scanned_at)) || !channels.includes(row.medium as Channel))) return null
  const interactions = scans.filter(row => within(row.scanned_at))
  if (!interactions.length) return []
  const validBookings = bookings?.every(row => Number.isFinite(Date.parse(row.created_at)))
  const validVisits = stamps?.every(row => !!row.profile_id && Number.isFinite(Date.parse(row.created_at)) &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.visit_day) && Number.isFinite(Date.parse(row.visit_day)) &&
    new Date(row.visit_day).toISOString().slice(0, 10) === row.visit_day)
  return reachOutcomes(
    interactions,
    bookings && validBookings ? bookings.filter(row => within(row.created_at)) : null,
    stamps && validVisits ? stamps.filter(row => within(row.created_at)) : null,
    receipts.filter(({ context }) => {
      const at = context && typeof context === 'object' && 'at' in context ? context.at : null
      return typeof at === 'number' && at >= start && at < end
    }),
  )
}

/** The dates a report really covers. The end is exclusive, so midnight belongs to the day before.
 * Days are UTC, the same days the page-view counter uses. Null when the period is unreadable. */
export function reachPeriod(from: string, until: string): { label: string; file: string } | null {
  const start = Date.parse(from)
  const end = Date.parse(until)
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null
  const first = new Date(start)
  const last = new Date(end - 1)
  const day = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  return { label: `${day(first)} to ${day(last)}, UTC days`, file: `${iso(first)}-to-${iso(last)}` }
}

type ReachRow = ReturnType<typeof reachOutcomes>[number]

/** When the scan list is too long to match to people, the totals can still be counted exactly.
 * Everything that needs the list stays unknown. Null if any count is missing or impossible. */
export async function reachTotalsOnly(
  count: (channel: Channel, anonymousOnly: boolean) => PromiseLike<number | null>,
): Promise<ReachRow[] | null> {
  try {
    const rows = await Promise.all(channels.map(async (channel) => {
      const [scans, anonymous] = await Promise.all([count(channel, false), count(channel, true)])
      return { channel, scans, anonymous }
    }))
    const valid = (n: number | null): n is number => n !== null && Number.isSafeInteger(n) && n >= 0
    const totals: ReachRow[] = []
    for (const { channel, scans, anonymous } of rows) {
      if (!valid(scans) || !valid(anonymous) || anonymous > scans) return null
      totals.push({ channel, scans, anonymous, signedIn: null, bookings: null, visits: null, returned: null })
    }
    return totals.some(r => r.scans > 0) ? totals : []
  } catch {
    return null
  }
}

/** The periods an owner can pick on Your reach (LIVE-4804). */
export const REACH_WINDOWS = [7, 30, 90] as const
export type ReachWindow = (typeof REACH_WINDOWS)[number]

/** `?days=` as one of the offered periods. Anything else is the usual 30. */
export function reachWindow(raw: string | string[] | undefined): ReachWindow {
  return REACH_WINDOWS.find((days) => String(days) === raw) ?? 30
}

/** Coverage is a share of interactions, never a comparison of distinct people to scans.
 * Anonymous interactions count in the denominator. No scans means no rate. */
export function scanCoverage(rows: Pick<ReachRow, 'scans' | 'anonymous'>[]) {
  let total = 0
  let identified = 0
  for (const { scans, anonymous } of rows) {
    if (!Number.isSafeInteger(scans) || !Number.isSafeInteger(anonymous) || anonymous < 0 || anonymous > scans) return null
    total += scans
    identified += scans - anonymous
  }
  if (!Number.isSafeInteger(total) || !total) return null
  const percent = (100 * identified / total).toLocaleString('en-US', { maximumFractionDigits: 1 })
  return { identified, total, percent }
}
