import { describe, expect, it } from 'vitest'
import { bookedByTurns, cleanHostIds, cleanHostMode, freeHosts, hostsByTurn, onlyHost, rangesForHost, type HostedRange, type ServiceHosts } from './booking-hosts'

const HOUR = 3_600_000
const T0 = Date.parse('2027-01-12T18:00:00.000Z')
const turns: ServiceHosts = { mode: 'turns', hostIds: ['ana', 'ben'] }
const range = (startH: number, endH: number, hostId: string | null): HostedRange => ({ startMs: T0 + startH * HOUR, endMs: T0 + endH * HOUR, hostId })

describe('service hosts (BOOK-019)', () => {
  it('reads a stored mode and nothing else', () => {
    expect(cleanHostMode('turns')).toBe('turns')
    expect(cleanHostMode('together')).toBe('together')
    expect(cleanHostMode('whoever')).toBeNull()
    expect(cleanHostMode(null)).toBeNull()
  })

  it('only a by-turns service with hosts lets bookings overlap', () => {
    expect(bookedByTurns(turns)).toBe(true)
    expect(bookedByTurns({ mode: 'together', hostIds: ['ana', 'ben'] })).toBe(false)
    expect(bookedByTurns({ mode: 'turns', hostIds: [] })).toBe(false)
    expect(bookedByTurns(null)).toBe(false)
  })

  it('a host is kept busy by their own bookings and by anything with no host', () => {
    const ranges = [range(0, 1, 'ana'), range(2, 3, 'ben'), range(4, 5, null)]
    expect(rangesForHost(ranges, 'ana')).toHaveLength(2)
    expect(rangesForHost(ranges, 'cat')).toHaveLength(1)
  })

  it('a time stays open until every host is busy', () => {
    expect(freeHosts(turns, T0, T0 + HOUR, [])).toEqual(['ana', 'ben'])
    expect(freeHosts(turns, T0, T0 + HOUR, [range(0, 1, 'ana')])).toEqual(['ben'])
    expect(freeHosts(turns, T0, T0 + HOUR, [range(0, 1, 'ana'), range(0.5, 1.5, 'ben')])).toEqual([])
  })

  it('a booking with no host, or a calendar block, keeps everyone busy', () => {
    expect(freeHosts(turns, T0, T0 + HOUR, [range(0.5, 1, null)])).toEqual([])
  })

  it('a booking that ends as this one starts leaves the host free, unless a buffer says otherwise', () => {
    const before = [range(-1, 0, 'ana')]
    expect(freeHosts(turns, T0, T0 + HOUR, before)).toEqual(['ana', 'ben'])
    expect(freeHosts(turns, T0, T0 + HOUR, before, { afterMinutes: 15 })).toEqual(['ben'])
    expect(freeHosts(turns, T0, T0 + HOUR, [range(1, 2, 'ben')], { beforeMinutes: 15 })).toEqual(['ana'])
  })

  it('by turns: the host with the fewest bookings ahead goes first, ties in the owner’s order', () => {
    expect(hostsByTurn(['ana', 'ben'], turns, [], T0)).toEqual(['ana', 'ben'])
    expect(hostsByTurn(['ana', 'ben'], turns, [range(5, 6, 'ana')], T0)).toEqual(['ben', 'ana'])
    // A booking already over does not count against a host.
    expect(hostsByTurn(['ana', 'ben'], turns, [range(-3, -2, 'ana')], T0)).toEqual(['ana', 'ben'])
    expect(hostsByTurn(['ben'], turns, [range(5, 6, 'ben')], T0)).toEqual(['ben'])
  })

  it('an owner can only set people on the team, once each', () => {
    const team = new Set(['ana', 'ben'])
    expect(cleanHostIds(['ben', 'zed', 'ana', 'ben', 7], team)).toEqual(['ben', 'ana'])
    expect(cleanHostIds('ana', team)).toEqual([])
    expect(cleanHostIds(['ana', 'ben'], team, 1)).toEqual(['ana'])
  })
})

describe('pick a host (LIVE-2849)', () => {
  it('narrows a by-turns service to the host the booker picked', () => {
    expect(onlyHost(turns, 'ben')).toEqual({ mode: 'turns', hostIds: ['ben'] })
  })
  it('changes nothing for no pick, an unknown host, or a service not booked by turns', () => {
    expect(onlyHost(turns, null)).toBe(turns)
    expect(onlyHost(turns, 'zed')).toBe(turns)
    const together: ServiceHosts = { mode: 'together', hostIds: ['ana', 'ben'] }
    expect(onlyHost(together, 'ana')).toBe(together)
    expect(onlyHost(null, 'ana')).toBeNull()
  })
  it('keeps a picked host free of the other host’s bookings but busy on their own', () => {
    const only = onlyHost(turns, 'ana')!
    expect(freeHosts(only, T0, T0 + HOUR, [range(0, 1, 'ben')])).toEqual(['ana'])
    expect(freeHosts(only, T0, T0 + HOUR, [range(0, 1, 'ana')])).toEqual([])
  })
})
