import type { HostedRange, ServiceHosts } from './booking-hosts'

export type RoomChoice = { id: string; name: string }
export type Candidate = { startsAt: string; slotMinutes: number; host?: string | null }
type CalendarRpc = { rpc(name: 'booking_resource_slots', args: Record<string, unknown>):
  Promise<{ data: unknown; error: unknown }> }

// Use one bounded query per batch. Never join free times from one practitioner
// with the room assigned to a different practitioner. Only compatible rooms return, keyed by slot.
export async function availableResources<T extends Candidate>(
  client: unknown, space: string, service: string, candidates: T[],
  busy: HostedRange[], previous?: string | null,
): Promise<(T & { rooms: RoomChoice[] })[]> {
  const db = client as CalendarRpc
  const result: (T & { rooms: RoomChoice[] })[] = []
  const ranges = busy.map(b => ({ a: new Date(b.startMs).toISOString(), b: new Date(b.endMs).toISOString(), host: b.hostId }))
  for (let offset = 0; offset < candidates.length; offset += 256) {
    const chunk = candidates.slice(offset, offset + 256)
    const { data, error } = await db.rpc('booking_resource_slots', {
      p_space: space, p_service: service, p_reschedule: previous ?? null, p_busy: ranges,
      p_slots: chunk.map((s, idx) => ({
        idx, host: s.host ?? null, a: s.startsAt,
        b: new Date(Date.parse(s.startsAt) + s.slotMinutes * 60000).toISOString(),
      })),
    })
    if (error || !Array.isArray(data) || data.some(i => !i || !Number.isInteger(i.idx) || i.idx < 0 || i.idx >= chunk.length || typeof i.name !== 'string' || typeof i.id !== 'string')) {
      throw new Error('Booking calendar unavailable')
    }
    for (const [idx, slot] of chunk.entries()) {
      const rooms = data.filter(i => i.idx === idx).map(({ id, name }) => ({ id, name }))
      if (rooms.length) result.push({ ...slot, rooms })
    }
  }
  return result
}

export function validResourceHost(hosts: ServiceHosts | null, host?: string | null): hosts is ServiceHosts {
  return !!hosts?.hostIds.length && (!host || (hosts.mode === 'turns' && hosts.hostIds.includes(host)))
}
