import { beforeEach, expect, it, vi } from 'vitest'

// A free claim covered by a capped member benefit holds its use BEFORE the place is written, and writes no
// place when the limit is spent.
vi.mock('next/headers', () => ({ headers: async () => new Map() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => 'm1' }))
vi.mock('@/lib/core/load-capabilities', () => ({ getEventCapabilities: async () => new Set() }))
vi.mock('@/lib/events/ticketing', () => ({ TICKETING_ENABLED: true }))
vi.mock('@/app/(main)/events/guest-rsvp-actions', () => ({ submitGuestRsvp: vi.fn() }))
const m = vi.hoisted(() => ({ result: {} as Record<string, unknown>, held: { ok: true } as Record<string, unknown>, log: [] as string[] }))
vi.mock('@/lib/billing/tickets', () => ({ createTicketCheckout: async () => m.result, refundTicket: vi.fn(), recordTicketFromSessionId: vi.fn() }))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: async () => void m.log.push('rsvp') }))
vi.mock('@/lib/spaces/benefit-uses', () => ({ holdUseForClaim: async (_u: unknown, e: string) => (m.log.push(`hold ${e}`), m.held) }))

import { startTicket } from './ticket-actions'

beforeEach(() => {
  m.log = []
  m.held = { ok: true }
  m.result = { free: true, benefitUse: { benefitId: 'b1' } }
})

it('holds the use, then writes the place', async () => {
  expect(await startTicket('e1')).toMatchObject({ data: { free: true } })
  expect(m.log).toEqual(['hold e1', 'rsvp'])
})
it('writes no place when the limit is spent', async () => {
  m.held = { ok: false, error: 'Used up.' }
  expect(await startTicket('e1')).toEqual({ error: 'Used up.' })
  expect(m.log).toEqual(['hold e1'])
})
it('an ordinary free ticket holds nothing', async () => {
  m.result = { free: true }
  await startTicket('e1')
  expect(m.log).toEqual(['rsvp'])
})
