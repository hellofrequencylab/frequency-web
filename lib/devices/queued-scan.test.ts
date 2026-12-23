import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ card: null as Record<string, unknown> | null, counted: [] as string[], error: null as Error | null }))
vi.mock('./store', () => ({ findActiveCard: async () => m.card }))
vi.mock('@/lib/spaces/checkin', () => ({ readCheckinNode: async () => ({ id: 'node' }) }))
vi.mock('@/lib/engagement/capture', () => ({ captureWindowKey: (n: string, p: string, _r: string, d: string) => `${n}:${p}:${d}` }))
vi.mock('@/lib/member-day', () => ({ resolveMemberDay: async (_p: string, _z: null, at: Date) => at.toISOString().slice(0, 10) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ eq: (_k: string, key: string) => ({ limit: async () => ({ data: m.error ? null : m.counted.filter((c) => c === key), error: m.error }) }) }) }) }),
}))
import { queuedScanAlreadyCounted } from './queued-scan'

const NOW = new Date('2026-12-21T00:10:00Z')
const at = (iso: string) => Date.parse(iso) / 1000
const ask = (iso: string) => queuedScanAlreadyCounted({ id: 'd', spaceId: 's', label: 'Front' }, 'card', at(iso), NOW)
beforeEach(() => { m.card = { id: 'c', profileId: 'mia', spaceId: 's' }; m.counted = ['node:node:mia:2026-12-20']; m.error = null })

it('a resend after midnight of a visit that already counted adds no second stamp', async () => {
  expect(await ask('2026-12-20T23:50:00Z')).toBe(true)
})
it('a queued scan that never landed is still credited', async () => {
  m.counted = []
  expect(await ask('2026-12-20T23:50:00Z')).toBe(false)
})
it('today, the future and a very old clock change nothing', async () => {
  for (const t of ['2026-12-21T00:05:00Z', '2026-12-22T00:00:00Z', '2025-10-09T00:00:00Z']) expect(await ask(t)).toBe(false)
})
it("another Space's card is left to the ordinary refusal, and an unread ledger is not a guess", async () => {
  m.card = { id: 'c', profileId: 'mia', spaceId: 'other' }
  expect(await ask('2026-12-20T23:50:00Z')).toBe(false)
  m.card = { id: 'c', profileId: 'mia', spaceId: 's' }; m.error = new Error('down')
  await expect(ask('2026-12-20T23:50:00Z')).rejects.toThrow('down')
})
