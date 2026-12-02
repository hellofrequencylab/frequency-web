// SERVICE HOSTS (BOOK-019). A service can be taken by several team members. Two ways to book it:
//   turns     one host takes each booking, by turns. Two hosts can each be booked at the same time, so a
//             time stays open until every host is busy.
//   together  every host attends each booking, so a time is booked once, exactly like a service with no
//             hosts. The hosts are named on the booking for the team.
//
// WHO IS BUSY. A booking with no host (a service with no hosts, or a together booking) keeps EVERYONE
// busy: it is the Space's own time. A booking given to one host keeps that host busy, and it also keeps
// a no-host service busy, because nobody knows which person that service needs. Calendar blocks (days
// off, mirrored busy time) keep everyone busy. So adding hosts can only ever open a time for a by-turns
// service; it never opens one for anything else.
//
// Pure: no I/O. lib/spaces/booking.ts reads the rows and calls these.

export type HostMode = 'turns' | 'together'

export interface ServiceHosts {
  mode: HostMode
  /** The hosts, in the order the owner listed them. */
  hostIds: string[]
}

export interface HostedRange {
  startMs: number
  endMs: number
  /** The host the booking was given to; null for a booking with no host or a calendar block. */
  hostId: string | null
}

/** A stored mode, or null for anything else. */
export function cleanHostMode(value: unknown): HostMode | null {
  return value === 'turns' || value === 'together' ? value : null
}

/** True when a service is booked by turns across its hosts (the only case where two bookings may overlap). */
export function bookedByTurns(hosts: ServiceHosts | null | undefined): hosts is ServiceHosts {
  return !!hosts && hosts.mode === 'turns' && hosts.hostIds.length > 0
}

/**
 * PICK A HOST (LIVE-2849). A booker of a by-turns service may ask for one host by name. The service is then
 * judged as if that host were its only one, so the times shown and the booking placed are that host's.
 * An id that is not one of the service's hosts, or a service not booked by turns, changes nothing (the
 * booker gets "any available"). Pure.
 */
export function onlyHost(hosts: ServiceHosts | null, hostId: string | null | undefined): ServiceHosts | null {
  if (!hostId || !bookedByTurns(hosts) || !hosts.hostIds.includes(hostId)) return hosts
  return { mode: hosts.mode, hostIds: [hostId] }
}

/** What keeps one host busy: their own bookings, plus everything with no host. */
export function rangesForHost(ranges: readonly HostedRange[], hostId: string): { startMs: number; endMs: number }[] {
  return ranges.filter((r) => r.hostId === null || r.hostId === hostId).map((r) => ({ startMs: r.startMs, endMs: r.endMs }))
}

/** The hosts free for [startMs, endMs), buffers applied the way the slot generator applies them. */
export function freeHosts(
  hosts: ServiceHosts,
  startMs: number,
  endMs: number,
  ranges: readonly HostedRange[],
  buffers: { beforeMinutes?: number; afterMinutes?: number } = {},
): string[] {
  const before = Math.max(0, buffers.beforeMinutes ?? 0) * 60000
  const after = Math.max(0, buffers.afterMinutes ?? 0) * 60000
  return hosts.hostIds.filter(
    (hostId) => !rangesForHost(ranges, hostId).some((r) => startMs < r.endMs + after && endMs > r.startMs - before),
  )
}

/**
 * BY TURNS: the order to try the free hosts in. The host with the fewest live bookings ahead goes first,
 * so the work spreads; a tie goes to whoever the owner listed first. Total.
 */
export function hostsByTurn(free: readonly string[], hosts: ServiceHosts, ranges: readonly HostedRange[], nowMs: number): string[] {
  const load = new Map<string, number>()
  for (const r of ranges) {
    if (r.hostId && r.endMs > nowMs) load.set(r.hostId, (load.get(r.hostId) ?? 0) + 1)
  }
  const order = new Map(hosts.hostIds.map((id, i) => [id, i]))
  return [...free].sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || (order.get(a) ?? 0) - (order.get(b) ?? 0))
}

/** The hosts an owner may set: only people on the team, no repeats, at most `max`, in the order given. */
export function cleanHostIds(raw: unknown, teamIds: ReadonlySet<string>, max = 20): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const id of raw) {
    if (typeof id !== 'string' || !teamIds.has(id) || out.includes(id)) continue
    out.push(id)
    if (out.length >= max) break
  }
  return out
}
